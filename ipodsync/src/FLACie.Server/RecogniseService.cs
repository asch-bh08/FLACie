using System.Diagnostics;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>
/// "What's this song?" against the owner's own library (owner, 6 Dec: "like Shazam: listen to songs playing and identify them, then play that song,
/// the same remix version"). Every library song is fingerprinted once (<see cref="Fingerprint"/>), slowly in the background (one song at a time, a pause
/// between, ffmpeg at low priority: frank also runs Jellyfin), each kept in data/fingerprints/songs so a restart carries on; the packed index
/// (<see cref="FingerprintStore"/>, ~280 MB for 14,400 songs) is rebuilt as songs are added. A clip (any format ffmpeg reads: the phone's and the
/// browser's recordings) is matched against it: the song and where in it, or, when no match is sure, the best guesses.
/// </summary>
public sealed class RecogniseService(JellyfinClient jf, IHttpClientFactory hf, DataPaths paths, ILogger<RecogniseService> log)
{
    readonly string dir = Path.Combine(paths.Root, "fingerprints");
    string SongsDir => Path.Combine(dir, "songs");
    string IndexFile => Path.Combine(dir, "index.fp");
    FingerprintStore? store;
    readonly object gate = new();
    UserSession? latest;
    bool running;
    readonly object loadGate = new();
    /// <summary>Songs fingerprinted, and how many there are, for the status line.</summary>
    public (int Done, int Total, bool Running) Progress { get; private set; }

    /// <summary>Starts (or keeps) fingerprinting the library this signed-in person sees, in the background.</summary>
    public void Prime(UserSession s)
    {
        if (s.Jellyfin is null || s.Library.Songs.Count == 0) return;
        lock (gate) { latest = s; if (running) return; running = true; }
        _ = Task.Run(async () =>
        {
            try { await Work(); }
            catch (Exception e) { log.LogInformation("Fingerprinting stopped: {Kind} {Msg}", e.GetType().Name, e.Message); }
            finally { lock (gate) running = false; }
        });
    }

    static string FileName(string path) => Convert.ToHexString(System.Security.Cryptography.MD5.HashData(System.Text.Encoding.UTF8.GetBytes(path))) + ".fp";

    async Task Work()
    {
        Directory.CreateDirectory(SongsDir);
        lock (loadGate) store ??= FingerprintStore.Load(IndexFile);
        var s = latest!;
        var songs = s.Library.Songs.Where(t => t.Source is TrackSource.Jellyfin or TrackSource.Nas).ToList();
        var done = songs.Count(t => File.Exists(Path.Combine(SongsDir, FileName(t.Path))));
        Progress = (done, songs.Count, true);
        var added = 0;
        foreach (var t in songs)
        {
            var f = Path.Combine(SongsDir, FileName(t.Path));
            if (File.Exists(f)) continue;
            var hashes = await HashesOf(latest ?? s, t);
            using (var w = new BinaryWriter(File.Create(f))) { w.Write(t.Path); var b = FingerprintStore.Pack(hashes ?? []); w.Write(b.Length); w.Write(b); }
            done++; added++; Progress = (done, songs.Count, true);
            if (added % 300 == 0) Rebuild();
            await Task.Delay(250);
        }
        if (added > 0 || store is null) Rebuild();
        Progress = (done, songs.Count, false);
        log.LogInformation("Fingerprinting: {Done} of {Total} songs ready", done, songs.Count);
    }

    /// <summary>The index made again from every song's own file.</summary>
    void Rebuild()
    {
        var all = new List<(string, IReadOnlyList<Fingerprint.Hash>)>();
        foreach (var f in Directory.EnumerateFiles(SongsDir, "*.fp"))
        {
            try { using var r = new BinaryReader(File.OpenRead(f)); var id = r.ReadString(); var b = r.ReadBytes(r.ReadInt32()); if (b.Length > 0) all.Add((id, FingerprintStore.Unpack(b))); }
            catch (Exception e) when (e is IOException or EndOfStreamException) { }
        }
        var built = FingerprintStore.Build(all);
        built.Save(IndexFile);
        store = built;
        GC.Collect();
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
    public sealed record Heard(Track Song, double AtSeconds, int Sure);
    public sealed record Answer(Heard? Found, IReadOnlyList<Heard> Guesses, bool Ready);

    /// <summary>What [clip] is, from this person's library.</summary>
    public async Task<Answer> Recognise(UserSession s, byte[] clip)
    {
        Prime(s);
        // the index saved on disk is read now, not when the background fingerprinting gets to it: the first listen after a restart (every deploy)
        // said "still learning your library" to songs it knew (owner, 7 Dec)
        if (store is null && File.Exists(IndexFile)) { try { lock (loadGate) store ??= FingerprintStore.Load(IndexFile); } catch (IOException) { } }
        if (store is null) return new(null, [], false);
        if (await Pcm(clip, TimeSpan.FromSeconds(20)) is not { Length: > 0 } pcm) return new(null, [], true);
        var top = store.Top(Fingerprint.Of(pcm), 4);
        var heard = top.Select(m => (m, t: s.FindByPath(m.Id))).Where(x => x.t is not null)
            .Select(x => new Heard(x.t!, Math.Max(0, x.m.AtSeconds), Confidence(x.m, top))).ToList();
        if (top.Count > 0 && top[0].Sure && heard.Count > 0 && heard[0].Song.Path == top[0].Id) return new(heard[0], [], true);
        // not sure: the best guesses that have some evidence (owner, 6 Dec: "a best guess for the song found in the library if it's not fully found")
        return new(null, [.. heard.Where(h => h.Sure >= 5).Take(3)], true);
    }

    /// <summary>A rough "how sure" from the hashes that lined up, against the others' (0-100).</summary>
    static int Confidence(FingerprintIndex.Match m, List<FingerprintIndex.Match> all)
    {
        var total = all.Sum(x => Math.Max(0, x.Score - 3)) + 6.0;
        return (int)Math.Clamp(Math.Round(100 * Math.Max(0, m.Score - 3) / total), 0, 99);
    }
}
