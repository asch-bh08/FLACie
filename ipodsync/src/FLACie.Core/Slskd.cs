using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace FLACie.Core;

public sealed record SlskdFile(string Username, string Filename, long Size, bool HasFreeUploadSlot, int? BitRate, long UploadSpeed = 0, int QueueLength = 0, int LengthSec = 0, int? BitDepth = null, int? SampleRate = null)
{
    public string Leaf => Filename.Replace('\\', '/').Split('/').Last();
    public string Folder => Filename.Replace('\\', '/') is var f && f.Contains('/') ? f[..f.LastIndexOf('/')] : "";
    public bool Lossless => new[] { "flac", "alac", "wav", "aiff", "ape", "wv" }.Contains(Leaf[(Leaf.LastIndexOf('.') + 1)..].ToLowerInvariant());
    /// <summary>Hi-Res: lossless at more than CD quality (24-bit, or above 48 kHz). When the peer does not say, a lossless file that uses more than about 1700 kbps is taken to be one.</summary>
    public bool HiRes => Lossless && (BitDepth >= 24 || SampleRate > 48_000 || (BitDepth is null && SampleRate is null && LengthSec > 30 && Size * 8.0 / LengthSec / 1000 > 1700));
}

/// <summary>One file's transfer as slskd reports it. <see cref="Done"/>: true succeeded, false failed, null still going.</summary>
public sealed record SlskdTransfer(string Id, long Bytes, bool? Done);

/// <summary>
/// Talks to slskd (a Soulseek daemon with a REST API, auth by its X-API-Key); a port of the Android SlskdClient with the same
/// peer ranking: the typed artist in the path, no unrequested remix/live/cover, a length close to the real song, lossless
/// whenever any peer has it, then a free upload slot, a short queue and a fast uploader.
/// </summary>
public sealed class SlskdClient(HttpClient http, string url, string apiKey)
{
    static readonly SemaphoreSlim SearchGate = new(1, 1);
    static long lastSearchAt;
    /// <summary>Taps waiting to send a search: background searches let them go first.</summary>
    static long tapsWaiting;
    /// <summary>Background searching's pace and rest (see <see cref="SearchPace"/>), shared by every caller.</summary>
    public static readonly SearchPace Pace = new();
    static readonly string[] AudioExt = ["mp3", "flac", "m4a", "aac", "ogg", "opus", "wav", "aiff", "aif", "alac", "wma", "ape", "wv"];
    string Base => url.TrimEnd('/');

    HttpRequestMessage Req(HttpMethod m, string path, JsonNode? body = null)
    {
        var r = new HttpRequestMessage(m, Base + path);
        r.Headers.TryAddWithoutValidation("X-API-Key", apiKey);
        if (body is not null) r.Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json");
        return r;
    }

    async Task<string> Send(HttpMethod m, string path, JsonNode? body = null, CancellationToken ct = default)
    {
        using var req = Req(m, path, body);
        using var res = await http.SendAsync(req, ct);
        if (!res.IsSuccessStatusCode) throw new IOException($"HTTP {(int)res.StatusCode}");
        return await res.Content.ReadAsStringAsync(ct);
    }

    public async Task<(bool Ok, string? Message)> TestAsync(CancellationToken ct = default)
    {
        try { var j = JsonNode.Parse(await Send(HttpMethod.Get, "/api/v0/application", null, ct)); return (true, j?["version"]?["current"]?.GetValue<string>()); }
        catch (Exception e) { return (false, e.Message); }
    }

    /// <summary>Every decent-quality audio file peers offer for the query (lossless or at least 256 kbps). Stops the search once
    /// enough peers answered and a short grace period passed, or at the timeout.</summary>
    /// <summary>Each search's own times (spacing wait, first answer, stop, peers), for the speed log (9 Dec: downloads timed step by step).</summary>
    public static Action<string>? Timing;
    /// <summary>A search with no answer at all by then is given up (a tap only: see <see cref="Patient"/>).</summary>
    public static int NoAnswerMs = 5_000;

    /// <summary>
    /// True while a search is for nobody waiting (an upgrade to lossless, a Hi-Res fetch for later): it is given its whole time, with no early stop,
    /// so the library ends up lossless (owner, 9 Dec: "…"). Taps keep the quick rules.
    /// Set it around the work with <see cref="Patiently"/>; it flows into every search that work makes.
    /// </summary>
    public static bool Patient => patient.Value;
    static readonly AsyncLocal<bool> patient = new();
    /// <summary>Marks the rest of the calling async method (and what it calls) as a sweep.</summary>
    public static void Patiently() => patient.Value = true;

    /// <summary>When someone last searched Soulseek for a song they are waiting for (a tap, not a sweep), as Environment.TickCount64; 0 never.</summary>
    static long lastTapAt;
    /// <summary>Whether someone searched for a song they are waiting for in the last [within]: Soulseek is busy, so the library pass keeps to its few.</summary>
    public static bool TappedWithin(TimeSpan within) => Interlocked.Read(ref lastTapAt) is var at && at > 0 && Environment.TickCount64 - at < within.TotalMilliseconds;

    public async Task<List<SlskdFile>> SearchAsync(string query, int timeoutMs = 15_000, int enough = 40, CancellationToken ct = default)
    {
        var asked = Environment.TickCount64; long spaced = 0;
        if (!Patient) Interlocked.Exchange(ref lastTapAt, asked);
        var id = Guid.NewGuid().ToString();
        var text = Regex.Replace(Regex.Replace(query, @"[^\p{L}\p{N}' ]", " "), @"\s+", " ").Trim();
        // milliseconds: slskd hands the number straight to Soulseek.NET (its docs say seconds, but 15 ended every search after 15ms)
        var body = new JsonObject { ["id"] = id, ["searchText"] = text, ["searchTimeout"] = Math.Max(5_000, timeoutMs), ["responseLimit"] = 200, ["fileLimit"] = 20_000 };
        // background work waits out a rest after Soulseek refused (see SearchPace); a tap never does
        var bg = Patient;
        if (bg && Pace.RestingUntil(DateTime.UtcNow) is { } rest) throw new IOException($"Soulseek is resting until {rest:HH:mm} UTC after refusing searches");
        // searches are spaced apart, whoever starts them (2 s after a tap, 6 s for background work), so nothing fires a burst at the Soulseek server
        // a tap goes first (owner, 12 Dec, 1a0: "…": a tap waited ~48 s behind a sweep's searches): a
        // background search that gets its turn while a tap is waiting steps aside and tries again
        if (!bg) Interlocked.Increment(ref tapsWaiting);
        try
        {
            while (true)
            {
                await SearchGate.WaitAsync(ct);
                var yielded = false;
                try
                {
                    if (bg && Interlocked.Read(ref tapsWaiting) > 0) yielded = true;
                    else
                    {
                        // the gap is slept in short steps: a background search sleeping it steps aside the moment a tap comes
                        long wait;
                        while ((wait = Interlocked.Read(ref lastSearchAt) + SearchPace.GapMs(bg) - Environment.TickCount64) > 0)
                        {
                            if (bg && Interlocked.Read(ref tapsWaiting) > 0) { yielded = true; break; }
                            var step = (int)Math.Min(wait, bg ? 100 : wait);
                            spaced += step; await Task.Delay(step, ct);
                        }
                        if (!yielded) Interlocked.Exchange(ref lastSearchAt, Environment.TickCount64);
                    }
                }
                finally { SearchGate.Release(); }
                if (!yielded) break;
                await Task.Delay(150, ct);
            }
        }
        finally { if (!bg) Interlocked.Decrement(ref tapsWaiting); }
        // slskd takes one search request at a time (429 for another)
        for (var attempt = 0; attempt < 8; attempt++)
        {
            try { await Send(HttpMethod.Post, "/api/v0/searches", body, ct); Pace.Worked(); break; }
            catch (IOException e)
            {
                if (SearchPace.IsRefusal(e.Message)) Pace.Refused(DateTime.UtcNow);
                if (e.Message != "HTTP 429" || attempt == 7) throw;
                await Task.Delay(400 + attempt * 200, ct);
            }
        }
        // whatever happens from here, the search does not stay behind in slskd (it kept every one that was cut short, when another source had the song first)
        var read = false;
        try
        {
            var start = Environment.TickCount64; long firstSeen = 0; var peers = 0;
            while (Environment.TickCount64 - start < timeoutMs + 2_000)
            {
                // looked at every quarter second, and the race starts soon after the first answers (owner, 8 Dec: "…"; it waited
                // 2.5 s after five answers, 5 s after fewer, before anything downloaded). The race takes several sharers at once anyway.
                await Task.Delay(250, ct);
                JsonNode? s; try { s = JsonNode.Parse(await Send(HttpMethod.Get, $"/api/v0/searches/{id}", null, ct)); } catch (IOException) { continue; } catch (HttpRequestException) { continue; }
                if (s?["isComplete"]?.GetValue<bool>() == true || (s?["state"]?.GetValue<string>() ?? "").Contains("Completed")) break;
                var n = s?["responseCount"]?.GetValue<int>() ?? 0; peers = n;
                if (n > 0 && firstSeen == 0) firstSeen = Environment.TickCount64;
                var since = firstSeen == 0 ? 0 : Environment.TickCount64 - firstSeen;
                // nobody at all by 5 s: nobody is coming (measured 9 Dec: first answers come at 0.5-1 s; a search nobody answered sat out all 15 s)
                var quick = !Patient;
                if (quick && n == 0 && Environment.TickCount64 - start > NoAnswerMs) break;
                if (n >= enough || (quick && ((n >= 5 && since > 1_000) || (n > 0 && since > 2_500))))
                {
                    try { await Send(HttpMethod.Put, $"/api/v0/searches/{id}", null, ct); } catch { }
                    await WaitComplete(id, ct);
                    break;
                }
            }
            var stopped = Environment.TickCount64;
            JsonNode? json;
            try { json = JsonNode.Parse(await Send(HttpMethod.Get, $"/api/v0/searches/{id}?includeResponses=true", null, ct)); } catch (Exception e) when (e is not OperationCanceledException || !ct.IsCancellationRequested) { return []; }
            Timing?.Invoke($"Soulseek search \"{text}\": spacing wait {spaced} ms, sent after {start - asked} ms, first answer {(firstSeen == 0 ? -1 : firstSeen - start)} ms, " +
                           $"stopped {stopped - start} ms, results read {Environment.TickCount64 - stopped} ms, {peers} peers");
            read = true;
            try { await Send(HttpMethod.Delete, $"/api/v0/searches/{id}", null, ct); } catch { }
            return Parse(json?["responses"] as JsonArray ?? []);
        }
        finally { if (!read) _ = DropSearch(id); }
    }

    /// <summary>Stops a search nobody reads any more and takes it off slskd's list. Nobody waits for it.</summary>
    async Task DropSearch(string id)
    {
        using var soon = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        try { await Send(HttpMethod.Put, $"/api/v0/searches/{id}", null, soon.Token); } catch { }
        try { await Send(HttpMethod.Delete, $"/api/v0/searches/{id}", null, soon.Token); } catch { }
    }

    async Task WaitComplete(string id, CancellationToken ct)
    {
        for (var i = 0; i < 20; i++)
        {
            try { var s = JsonNode.Parse(await Send(HttpMethod.Get, $"/api/v0/searches/{id}", null, ct)); if (s?["isComplete"]?.GetValue<bool>() == true || (s?["state"]?.GetValue<string>() ?? "").Contains("Completed")) return; } catch (IOException) { }
            await Task.Delay(250, ct);
        }
    }

    static List<SlskdFile> Parse(JsonArray responses)
    {
        var res = new List<SlskdFile>();
        foreach (var r in responses.OfType<JsonObject>())
        {
            if (r["files"] is not JsonArray files) continue;
            foreach (var f in files.OfType<JsonObject>())
            {
                var name = f["filename"]?.GetValue<string>() ?? "";
                var leaf = name.Replace('\\', '/').Split('/').Last();
                if (!AudioExt.Contains(leaf[(leaf.LastIndexOf('.') + 1)..].ToLowerInvariant())) continue;
                int? bitRate = f["bitRate"] is JsonValue b && b.TryGetValue<int>(out var br) ? br : null;
                if (bitRate is < 256) continue;
                res.Add(new SlskdFile(r["username"]?.GetValue<string>() ?? "", name, f["size"]?.GetValue<long>() ?? 0, r["hasFreeUploadSlot"]?.GetValue<bool>() ?? false, bitRate,
                    r["uploadSpeed"]?.GetValue<long>() ?? 0, r["queueLength"]?.GetValue<int>() ?? 0, f["length"] is JsonValue l && l.TryGetValue<int>(out var len) ? len : 0,
                    f["bitDepth"] is JsonValue bd && bd.TryGetValue<int>(out var depth) && depth > 0 ? depth : null, f["sampleRate"] is JsonValue sr && sr.TryGetValue<int>(out var rate) && rate > 0 ? rate : null));
            }
        }
        return res;
    }

    // ---- ranking ----

    static readonly string[] Variants = ["piano", "acoustic", "orchestral", "unplugged", "stripped", "lullaby", "tribute", "reprise", "extended", "remix", "live", "instrumental", "karaoke", "acapella", "cover", "sped", "slowed", "nightcore", "8d", "reverb", "edit", "demo", "mix"];

    static List<string> Tokens(string s) => Regex.Replace(s.ToLowerInvariant(), @"[^\p{L}\p{N}]+", " ").Split(' ').Where(t => t.Length > 0 && t != "the").ToList();

    static int PeerScore(SlskdFile f) => (f.HasFreeUploadSlot ? 500 : 0) - Math.Min(50, f.QueueLength) * 8 + (int)Math.Min(400, f.UploadSpeed / 50_000);

    /// <summary>The best files for one song, best first, at most one per peer (so falling through to the next tries someone else).</summary>
    public static List<SlskdFile> RankSong(IEnumerable<SlskdFile> files, string artist, string title, int durationSec = 0, bool hiRes = false)
    {
        var titleWords = Tokens(WebCatalog.BaseTitle(title));
        if (titleWords.Count == 0) return [];
        var artistWords = Tokens(Matching.PrimaryArtist(artist));
        var wanted = Tokens($"{artist} {title}").ToHashSet();
        var ok = files.Where(f =>
        {
            var leaf = Tokens(f.Leaf[..(f.Leaf.LastIndexOf('.') is var d && d > 0 ? d : f.Leaf.Length)]).ToHashSet();
            return titleWords.All(leaf.Contains) && !Variants.Any(v => leaf.Contains(v) && !wanted.Contains(v)) &&
                   (durationSec == 0 || f.LengthSec == 0 || Math.Abs(f.LengthSec - durationSec) <= 12) && !DownloadCoordinator.TooShort(f.LengthSec, durationSec) && f.Size > 1_000_000;
        }).ToList();
        // the typed artist somewhere in the path (file or folder) rules out the same title by somebody else
        var byArtist = ok.Where(f => { var p = Tokens(f.Filename).ToHashSet(); return artistWords.All(p.Contains); }).ToList();
        var matched = byArtist.Count > 0 ? byArtist : artistWords.Count == 0 ? ok : [];
        if (hiRes)
        {
            // asked for explicitly: only Hi-Res files, the best quality first (24-bit before 16, higher sample rate first), then the better peer
            return matched.Where(f => f.HiRes).OrderByDescending(f => (f.BitDepth ?? 0) * 1_000_000L + (f.SampleRate ?? 0)).ThenByDescending(PeerScore).DistinctBy(f => f.Username).ToList();
        }
        // lossless and 320 kbps copies in one list: a peer that can send now (a free upload slot, nobody queued) first, then lossless before lossy,
        // then the faster peer. Lossless used to be taken however slow, and a family download sat on "Waiting for a peer..." behind a long queue
        // while a 320 copy was ready elsewhere (owner, 1 Nov). Hi-Res files are never taken here (they are several times the size): they only
        // come from the explicit Hi-Res download.
        return matched.Where(f => (f.Lossless && !f.HiRes) || (!f.Lossless && (f.BitRate ?? 0) >= 320))
            .OrderByDescending(f => f.HasFreeUploadSlot && f.QueueLength == 0).ThenByDescending(f => f.Lossless).ThenByDescending(PeerScore)
            .DistinctBy(f => f.Username).ToList();
    }

    /// <summary>
    /// The upgrade's album search (owner, 10 Dec: "…"): for each song, a lossless file from the album folders found, by the song rules
    /// (<see cref="RankSong"/>: the title's words, no unasked version, the length within 12 s). The folder that covers the most songs goes first, so
    /// most come from one peer in one batch; a song it lacks comes from the next folder. Null for a song no folder has. [bad]: files known to be fakes.
    /// </summary>
    public static SlskdFile?[] LosslessForSongs(IEnumerable<SlskdFile> files, string artist, IReadOnlyList<(string Title, int Sec)> songs, Func<SlskdFile, bool>? bad = null)
    {
        var picks = new SlskdFile?[songs.Count];
        var folders = files.Where(f => f.Lossless && bad?.Invoke(f) != true).GroupBy(f => f.Username + "\0" + f.Folder)
            .Select(g => songs.Select(s => RankSong(g, artist, s.Title, s.Sec).FirstOrDefault(f => f.Lossless)).ToArray())
            .OrderByDescending(p => p.Count(f => f is not null)).ThenByDescending(p => p.FirstOrDefault(f => f is not null) is { } f ? PeerScore(f) : 0).ToList();
        foreach (var folder in folders)
            for (var i = 0; i < picks.Length; i++) picks[i] ??= folder[i];
        return picks;
    }

    /// <summary>An album as whole folders from single peers: each candidate folder with, per tracklist entry, its best file.</summary>
    public static List<SlskdFile?[]> RankAlbumFolders(IEnumerable<SlskdFile> files, string artist, string album, IReadOnlyList<string> titles)
    {
        var artistWords = Tokens(Matching.PrimaryArtist(artist)).ToHashSet();
        var albumWords = Tokens(Regex.Replace(album, @"\s*[(\[][^)\]]*[)\]]", "")).ToHashSet();
        var folders = files.GroupBy(f => f.Username + "\0" + f.Folder).Select(g => g.ToList()).Where(fs =>
        {
            var path = Tokens(fs[0].Filename).ToHashSet();
            return (artistWords.Count > 0 && artistWords.All(path.Contains)) || (albumWords.Count > 0 && albumWords.All(path.Contains));
        }).ToList();
        var need = Math.Max(1, (int)(titles.Count * 0.6));
        var scored = new List<(SlskdFile?[] Picks, int Score)>();
        foreach (var fs in folders)
        {
            // longest titles pick first, so "Love Song" takes its file before "Love" can; then the shortest matching name is the closest
            var used = new HashSet<SlskdFile>();
            var picks = new SlskdFile?[titles.Count];
            foreach (var i in Enumerable.Range(0, titles.Count).OrderByDescending(i => Tokens(WebCatalog.BaseTitle(titles[i])).Count))
            {
                var tw = Tokens(WebCatalog.BaseTitle(titles[i]));
                if (tw.Count == 0) continue;
                var pick = fs.Where(f => !used.Contains(f) && tw.All(Tokens(f.Leaf[..(f.Leaf.LastIndexOf('.') is var d && d > 0 ? d : f.Leaf.Length)]).ToHashSet().Contains))
                    .OrderBy(f => f.Leaf.Length).ThenBy(f => f.Lossless ? 0 : 1).FirstOrDefault();
                if (pick is not null) { picks[i] = pick; used.Add(pick); }
            }
            var found = picks.Count(p => p is not null);
            var lossless = picks.All(p => p is null || p.Lossless);
            if (found >= need) scored.Add((picks, (lossless ? 100_000 : 0) + found * 100 + PeerScore(fs[0])));
        }
        return scored.OrderByDescending(s => s.Score).Select(s => s.Picks).ToList();
    }

    // ---- downloads ----

    static string Enc(string s) => Uri.EscapeDataString(s);

    /// <summary>Queues files from one peer in a single request; slskd writes each into its downloads directory once complete.</summary>
    public async Task DownloadAsync(IReadOnlyList<SlskdFile> files, CancellationToken ct = default)
    {
        if (files.Count == 0) return;
        var body = new JsonArray(files.Select(f => (JsonNode)new JsonObject { ["filename"] = f.Filename, ["size"] = f.Size }).ToArray());
        await Send(HttpMethod.Post, $"/api/v0/transfers/downloads/{Enc(files[0].Username)}", body, ct);
    }

    /// <summary>Current state of each of a peer's transfers, by remote filename.</summary>
    public async Task<Dictionary<string, SlskdTransfer>> TransfersAsync(string username, CancellationToken ct = default)
    {
        var res = new Dictionary<string, SlskdTransfer>();
        JsonNode? j; try { j = JsonNode.Parse(await Send(HttpMethod.Get, $"/api/v0/transfers/downloads/{Enc(username)}", null, ct)); } catch (Exception) { return res; }
        foreach (var dir in j?["directories"] as JsonArray ?? [])
            foreach (var f in dir?["files"] as JsonArray ?? [])
            {
                var state = f?["state"]?.GetValue<string>() ?? "";
                bool? done = state.Contains("Succeeded", StringComparison.OrdinalIgnoreCase) ? true
                    : new[] { "Errored", "Cancelled", "Rejected", "TimedOut" }.Any(x => state.Contains(x, StringComparison.OrdinalIgnoreCase)) ? false : null;
                res[f?["filename"]?.GetValue<string>() ?? ""] = new SlskdTransfer(f?["id"]?.GetValue<string>() ?? "", f?["bytesTransferred"]?.GetValue<long>() ?? 0, done);
            }
        return res;
    }

    /// <summary>Stops a transfer and clears it from slskd's list (a stalled peer is dropped for the next one).</summary>
    public async Task CancelAsync(string username, string? id, string filename)
    {
        // stopped before it was first looked at: slskd's list says which one it is
        id ??= (await TransfersAsync(username)).GetValueOrDefault(filename) is { Done: null } t ? t.Id : null;
        if (id is not null) await CancelAsync(username, id);
    }
    public async Task CancelAsync(string username, string id) { try { await Send(HttpMethod.Delete, $"/api/v0/transfers/downloads/{Enc(username)}/{Enc(id)}?remove=true"); } catch { } }
}

/// <summary>
/// How long each peer gets while one song downloads from Soulseek (the same rules as the phone's PeerRace). Up to three peers are tried at once
/// until one is sending. With someone else left to try, a silent peer is swapped after 20s. The last peer gets a minute to start sending and 45s
/// if it stalls, then the download moves on to the next source; it used to keep its chance for 8 minutes of "Waiting for a peer...". A peer that
/// is sending keeps going however long the song takes.
/// </summary>
public static class PeerRace
{
    public const int MaxAtOnce = 3;

    public static bool GiveUp(long bytes, long sinceStartMs, long sinceMovedMs, bool othersToTry) =>
        othersToTry ? sinceMovedMs > 20_000 : bytes == 0 ? sinceStartMs > 60_000 : sinceMovedMs > 45_000;

    /// <summary>[max]: three peers for a normal copy; a Hi-Res copy (several times the size) races two, so it does not take every slot slskd has.</summary>
    public static bool StartAnother(int active, bool anySending, int waiting, int max = MaxAtOnce) =>
        waiting > 0 && (active == 0 || (!anySending && active < max));
}
