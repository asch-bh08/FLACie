using System.Diagnostics;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>
/// "What's this song?" against the owner's own library (owner, 6 Dec: "…"). Every library song is fingerprinted once (<see cref="Fingerprint"/>), slowly in the background (one song at a time, a pause
/// between, ffmpeg at low priority: frank also runs Jellyfin), each kept in data/fingerprints/songs so a restart carries on; the packed index
/// (<see cref="FingerprintStore"/>, ~860 MB on disk for 14,400 songs, read where needed) grows as songs are added. A clip (any format ffmpeg reads: the phone's and the
/// browser's recordings) is matched against it: the song and where in it, or, when no match is sure, the best guesses.
/// </summary>
public sealed class RecogniseService(JellyfinClient jf, IHttpClientFactory hf, DataPaths paths, PlaybackActivity activity, ILogger<RecogniseService> log)
{
    readonly string dir = Path.Combine(paths.Root, "fingerprints");
    // version 3's songs and index (7 Dec); the first version's ("songs", "index.fp") answer until every song has been done again, then go
    string SongsDir => Path.Combine(dir, "songs3");
    string IndexFile => Path.Combine(dir, "index3.fp");
    string OldSongsDir => Path.Combine(dir, "songs");
    string OldIndexFile => Path.Combine(dir, "index.fp");
    FingerprintStore? store, oldStore;
    bool oldLoaded, rebuilding;
    readonly object gate = new();
    UserSession? latest;
    bool running;
    /// <summary>After it stopped because nothing could be read, it is left alone this long. Every song that starts asks for it again (its seek bar's shape
    /// does), so without a rest the same 20 whole songs were read from Jellyfin over and over, for as long as anyone listened.</summary>
    public static readonly TimeSpan RestAfterStop = TimeSpan.FromMinutes(30);
    DateTime restUntil;
    public Func<DateTime> Clock { get; set; } = () => DateTime.UtcNow;
    /// <summary>How a song's hashes are had: null when it couldn't be read, none when it was read and has nothing to go by (silence). Set by the tests.</summary>
    public Func<UserSession, Track, Task<List<Fingerprint.Hash>?>>? ReadHashes { get; set; }
    readonly object loadGate = new();
    /// <summary>Songs fingerprinted, and how many there are, for the status line.</summary>
    public (int Done, int Total, bool Running) Progress { get; private set; }

    /// <summary>Starts (or keeps) fingerprinting the library this signed-in person sees, in the background.</summary>
    public void Prime(UserSession s)
    {
        if (s.Jellyfin is null || s.Library.Songs.Count == 0) return;
        lock (gate)
        {
            latest = s;
            if (running || Clock() < restUntil) return;
            // every song that starts comes by here: a library that was gone through and has not changed is left alone
            if (store is not null && DateTime.UtcNow < lookAgain && Directory.Exists(SongsDir) && looked is not null && looked.TryGetTarget(out var l) && ReferenceEquals(l, s.Library)) return;
            running = true;
        }
        _ = Task.Run(async () =>
        {
            try { await Work(); }
            catch (Exception e) { log.LogInformation("Fingerprinting stopped: {Kind} {Msg}", e.GetType().Name, e.Message); }
            finally { lock (gate) running = false; }
        });
    }

    static string FileName(string path) => Convert.ToHexString(System.Security.Cryptography.MD5.HashData(System.Text.Encoding.UTF8.GetBytes(path))) + ".fp";

    /// <summary>A song's file is done when it has hashes, or it couldn't be read within the last day (27 songs Jellyfin couldn't give once were never
    /// tried again: an empty file is tried again a day on).</summary>
    bool Done(Track t) => Look(t) is not null;

    /// <summary>What a song's file said, kept for a day: with 14,000 songs, asking the disk about each of them again for every song that starts
    /// kept the server busy for nothing (27 Dec: 11 times in one minute). Only <see cref="Work"/> uses it, one at a time.</summary>
    readonly Dictionary<string, (bool Real, DateTime Until)> seen = [];
    WeakReference<Library>? looked;
    DateTime lookAgain;
    /// <summary>How many files the disk was asked about, for the tests.</summary>
    public int FilesLookedAt { get; private set; }

    /// <summary>True: it has hashes. False: it was tried within the last day and has none. Null: still to do.</summary>
    bool? Look(Track t)
    {
        var now = DateTime.UtcNow;
        if (seen.TryGetValue(t.Path, out var k) && now < k.Until) return k.Real;
        FilesLookedAt++;
        var f = new FileInfo(Path.Combine(SongsDir, FileName(t.Path)));
        if (!f.Exists) return null;
        var real = f.Length > 64;
        var until = real ? now.AddDays(1) : f.LastWriteTimeUtc.AddDays(1);
        if (until <= now) return null;
        seen[t.Path] = (real, until);
        return real;
    }

    async Task Work()
    {
        // the folder was lost, or put back from a copy without it: what is remembered of its files is not true any more (28 Dec)
        if (!Directory.Exists(SongsDir)) seen.Clear();
        Directory.CreateDirectory(SongsDir);
        LoadStores();
        var s = latest!;
        var library = s.Library;
        var stopped = false;
        var songs = library.Songs.Where(t => t.Source is TrackSource.Jellyfin or TrackSource.Nas).ToList();
        var done = songs.Count(Done);
        Progress = (done, songs.Count, true);
        var added = 0; var addedReal = 0;
        // songs that couldn't be read one after another: Jellyfin is down or the session's sign-in ran out. Stop (and take back the empty files
        // just written) rather than mark the whole library done with nothing in it, which also deleted the first version's index (review, 8 Dec)
        var failing = new List<string>();
        foreach (var t in songs)
        {
            if (Done(t)) continue;
            var f = Path.Combine(SongsDir, FileName(t.Path));
            await activity.WaitIdleAsync(TimeSpan.FromSeconds(3), CancellationToken.None);   // whole files: never beside a song someone is hearing
            var hashes = await (ReadHashes ?? HashesOf)(latest ?? s, t);
            using (var w = new BinaryWriter(File.Create(f))) { w.Write(t.Path); var b = FingerprintStore.Pack(hashes ?? []); w.Write(b.Length); w.Write(b); }
            if (hashes is null)
            {
                log.LogInformation("Fingerprinting: couldn't read {Title} ({Path})", t.Title, t.Path);
                failing.Add(f);
                if (failing.Count >= 20)
                {
                    foreach (var x in failing) try { File.Delete(x); } catch (IOException) { }
                    stopped = true;
                    lock (gate) restUntil = Clock() + RestAfterStop;
                    log.LogWarning("Fingerprinting: 20 songs in a row couldn't be read; stopped, tried again in {Min} minutes", RestAfterStop.TotalMinutes);
                    break;
                }
            }
            else { failing.Clear(); if (hashes.Count > 0) addedReal++; }   // (a silent song was read: nothing wrong with Jellyfin)
            done++; added++; Progress = (done, songs.Count, true);
            if (addedReal > 0 && added % 500 == 0) Grow();
            await Task.Delay(100);
        }
        // only songs with hashes need adding to the index (an unreadable song tried again changes nothing in it)
        if (addedReal > 0 || store is null) Grow();
        var real = songs.Count(t => Look(t) == true);
        if (!stopped) lock (gate) { looked = new(library); lookAgain = DateTime.UtcNow.AddDays(1); }
        Progress = (done, songs.Count, false);
        // nearly every song has a version 3 fingerprint WITH hashes: the first version's index goes (its ~250 MB in memory and on disk)
        if (real >= songs.Count * 0.98 && (oldStore is not null || Directory.Exists(OldSongsDir)))
        {
            lock (loadGate) { oldStore = null; oldLoaded = true; }
            try { if (Directory.Exists(OldSongsDir)) Directory.Delete(OldSongsDir, true); File.Delete(OldIndexFile); } catch (IOException) { }
            Memory.GiveBack();
            log.LogInformation("Fingerprinting: the first version's index is gone");
        }
        log.LogInformation("Fingerprinting: {Done} of {Total} songs ready", done, songs.Count);
    }

    /// <summary>The indexes saved on disk, read now if they aren't yet: the first listen after a restart (every deploy) said "still learning your
    /// library" to songs it knew (owner, 7 Dec).</summary>
    void LoadStores()
    {
        lock (loadGate)
        {
            if (store is null && !rebuilding && File.Exists(IndexFile)) store = FingerprintStore.Load(IndexFile);
            if (!oldLoaded) { oldLoaded = true; if (File.Exists(OldIndexFile) && (Progress.Total == 0 || Progress.Done < Progress.Total * 0.98)) oldStore = FingerprintStore.Load(OldIndexFile); }
        }
    }

    /// <summary>The songs that have a file of their own but are not in the index yet, added to it (all of them, the first time).</summary>
    void Grow()
    {
        IEnumerable<(string, byte[])> New()
        {
            var known = (store?.Ids ?? []).Select(FileName).ToHashSet();
            foreach (var f in new DirectoryInfo(SongsDir).EnumerateFiles("*.fp"))
            {
                if (f.Length <= 64 || known.Contains(f.Name)) continue;
                (string, byte[])? x = null;
                try { using var r = new BinaryReader(f.OpenRead()); var id = r.ReadString(); var b = r.ReadBytes(r.ReadInt32()); if (b.Length > 0) x = (id, b); }
                catch (Exception e) when (e is IOException or EndOfStreamException) { }
                if (x is { } y) yield return y;
            }
        }
        // the index in use keeps answering while the grown one is written beside it (review, 8 Dec)
        lock (loadGate) rebuilding = true;
        try { store = FingerprintStore.Grow(IndexFile, New()); }
        finally { rebuilding = false; Memory.GiveBack(); }
    }

    /// <summary>A whole song's hashes (read from Jellyfin or the NAS, decoded by ffmpeg), or null when it can't be read.</summary>
    async Task<List<Fingerprint.Hash>?> HashesOf(UserSession s, Track t)
    {
        if (await MediaEndpoints.ReadWhole(s, t, jf, hf, CancellationToken.None) is not { } bytes) return null;
        return await Pcm(bytes, TimeSpan.FromMinutes(3)) is { } pcm ? Fingerprint.Of(pcm) : null;
    }

    /// <summary>Any audio ffmpeg reads, as mono floats at <see cref="Fingerprint.Rate"/>; ffmpeg runs at low priority.</summary>
    static async Task<float[]?> Pcm(byte[] audio, TimeSpan limit)
    {
        var tmp = Path.Combine(Path.GetTempPath(), "flacie-fp-" + Guid.NewGuid().ToString("N"));
        try
        {
            await File.WriteAllBytesAsync(tmp, audio);
            var psi = new ProcessStartInfo(AudioLevels.Ffmpeg) { RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false };
            foreach (var a in new[] { "-v", "error", "-nostdin", "-i", tmp, "-vn", "-ac", "1", "-ar", Fingerprint.Rate.ToString(), "-f", "s16le", "pipe:1" }) psi.ArgumentList.Add(a);
            using var p = Process.Start(psi);
            if (p is null) return null;
            try { p.PriorityClass = ProcessPriorityClass.BelowNormal; } catch (Exception) { }
            using var cts = new CancellationTokenSource(limit);
            using var ms = new MemoryStream();
            var err = p.StandardError.ReadToEndAsync(cts.Token);
            try { await p.StandardOutput.BaseStream.CopyToAsync(ms, cts.Token); await p.WaitForExitAsync(cts.Token); }
            catch (OperationCanceledException) { try { p.Kill(true); } catch (Exception) { } return null; }
            _ = await err;
            if (p.ExitCode != 0) return null;
            var b = ms.GetBuffer(); var n = (int)ms.Length / 2;
            var x = new float[n];
            for (var i = 0; i < n; i++) x[i] = BitConverter.ToInt16(b, i * 2) / 32768f;
            return x;
        }
        catch (System.ComponentModel.Win32Exception) { return null; }
        finally { try { File.Delete(tmp); } catch (IOException) { } }
    }

    /// <summary>One answer: the song and where in it the clip was, how sure (0-100), and the best guesses when no match is sure.</summary>
    public sealed record Heard(Track Song, double AtSeconds, int Sure)
    {
        /// <summary>The same, below 0 when the clip began before the song did (the presenter over the start); for live lyrics.</summary>
        public double From { get; init; } = AtSeconds;
    }
    /// <summary>What Shazam's catalogue says a clip is, when the library had no sure answer and the song isn't in it.</summary>
    public sealed record Outside(string Title, string Artist, string Album, string Cover, double AtSeconds, string Url);
    public sealed record Answer(Heard? Found, IReadOnlyList<Heard> Guesses, bool Ready, Outside? Elsewhere = null);

    /// <summary>What [clip] is, from this person's library.</summary>
    public async Task<Answer> Recognise(UserSession s, byte[] clip, int wait = 8)
    {
        Prime(s);
        try { LoadStores(); } catch (IOException) { }
        var (now, old) = (store, oldStore);
        if (now is null && old is null) return new(null, [], false);
        if (await Pcm(clip, TimeSpan.FromSeconds(20)) is not { Length: > 0 } pcm) return new(null, [], true);
        var sw = Stopwatch.StartNew();
        // version 3 first; while the library is being done again, the first version's index too, and whichever is sure (or has more) answers
        var top = now?.Top(Fingerprint.Query(pcm), 4) ?? [];
        if (old is not null && !(top.Count > 0 && top[0].Sure))
        {
            var o = old.Top(FingerprintV1.Query(pcm), 4);
            if (o.Count > 0 && (o[0].Sure || top.Count == 0 || o[0].Score > top[0].Score)) top = o;
        }
        log.LogInformation("Recognise: {Secs:0.0}s clip, {Ms} ms: {Top}", pcm.Length / (double)Fingerprint.Rate, sw.ElapsedMilliseconds,
            string.Join(" | ", top.Select(m => $"{s.FindByPath(m.Id)?.Title ?? "?"} {m.Score}/{m.Next}@{m.AtSeconds:0}{(m.Sure ? " sure" : "")}")));
        var heard = top.Select(m => (m, t: s.FindByPath(m.Id))).Where(x => x.t is not null)
            .Select(x => new Heard(x.t!, Math.Max(0, x.m.AtSeconds), Confidence(x.m, top)) { From = x.m.AtSeconds }).ToList();
        if (top.Count > 0 && top[0].Sure && heard.Count > 0 && heard[0].Song.Path == top[0].Id) return new(heard[0], [], true);
        // not sure from the library: Shazam's catalogue, through the helper on frank (owner, 7 Dec: "…"). A song it names that the library has is the library's answer after all (the copy plays); one it lacks comes back as Elsewhere.
        if (await Shazam(s, clip, wait) is { } sz)
        {
            log.LogInformation("Recognise: Shazam says {Title} by {Artist}", sz.Title, sz.Artist);
            if ((s.Library.Find(sz.Title, sz.Artist) ?? s.Library.FindLoose(sz.Title, sz.Artist)) is { } own) return new(new Heard(own, Math.Max(0, sz.AtSeconds), 95), [], true);
            return new(null, [], true, sz);
        }
        // not sure: the best guesses that have some evidence (owner, 6 Dec: "…")
        return new(null, [.. heard.Where(h => h.Sure >= 5).Take(3)], true);
    }

    /// <summary>
    /// Shazam's answer for a clip from the helper on frank (tools/ytdl /shazam: shazamio, unofficial, like yt-dlp), or null when there's no helper, it
    /// doesn't know the song, or it fails (it stops working when Shazam changes, till the helper is updated: the library's answers still come).
    /// </summary>
    async Task<Outside?> Shazam(UserSession s, byte[] clip, int wait)
    {
        if (string.IsNullOrWhiteSpace(s.Services.FileMoverUrl)) return null;
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Post, s.Services.FileMoverUrl.TrimEnd('/') + "/shazam") { Content = new ByteArrayContent(clip) };
            req.Headers.TryAddWithoutValidation("X-Api-Key", s.Services.FileMoverKey);
            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(wait));
            using var res = await hf.CreateClient("downloads").SendAsync(req, cts.Token);
            if (!res.IsSuccessStatusCode) { log.LogInformation("Recognise: Shazam helper answered {Code}", (int)res.StatusCode); return null; }
            var o = System.Text.Json.Nodes.JsonNode.Parse(await res.Content.ReadAsStringAsync(cts.Token));
            if (o?["found"]?.GetValue<bool>() != true) return null;
            string Str(string k) => o[k]?.ToString() ?? "";
            var title = Str("title"); if (title.Length == 0) return null;
            return new(title, Str("artist"), Str("album"), Str("cover"), double.TryParse(Str("atSec"), System.Globalization.CultureInfo.InvariantCulture, out var at) ? at : 0, Str("url"));
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException or InvalidOperationException)
        { log.LogInformation("Recognise: Shazam helper failed: {Msg}", e.Message); return null; }
    }

    /// <summary>A rough "how sure" from the hashes that lined up, against the others' (0-100).</summary>
    static int Confidence(FingerprintIndex.Match m, List<FingerprintIndex.Match> all)
    {
        var total = all.Sum(x => Math.Max(0, x.Score - 3)) + 6.0;
        return (int)Math.Clamp(Math.Round(100 * Math.Max(0, m.Score - 3) / total), 0, 99);
    }
}

/// <summary>
/// Starts the library's fingerprinting without waiting for a song to be played (it used to start on the first song's waveform request): after a
/// deploy the whole library is fingerprinted again (version 3, 7 Dec) and the owner may be away. Looks every few minutes for a signed-in session.
/// </summary>
public sealed class RecogniseStarter(SessionStore sessions, RecogniseService rec) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        try
        {
            await Task.Delay(TimeSpan.FromMinutes(2), stop);
            while (!stop.IsCancellationRequested)
            {
                if (sessions.Active.FirstOrDefault(s => !s.Loading && s.Jellyfin is not null && s.Library.Songs.Count > 0) is { } s) rec.Prime(s);
                await Task.Delay(TimeSpan.FromMinutes(5), stop);
            }
        }
        catch (OperationCanceledException) { }
    }
}
