using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace FLACie.Core;

public sealed record LyricLine(long TimeMs, string Text);

/// <summary><see cref="Synced"/>: every line has a timestamp (highlight the current line); otherwise plain text.
/// <see cref="Words"/>: for each line the start and end of each of its words in ms (<see cref="LyricsWords"/>), or null where only the line is timed; null
/// for a song without word times. <see cref="Alts"/>: other timings of the same song on LRCLIB, as shifts from these lines in ms (LyricsTiming), offered beside the lyrics.</summary>
public sealed record Lyrics(IReadOnlyList<LyricLine> Lines, bool Synced, string Source, IReadOnlyList<long>? Alts = null, IReadOnlyList<IReadOnlyList<long>?>? Words = null);

/// <summary>
/// Lyrics for any song, first hit wins (same order as the Android app): Jellyfin's own lyrics for a Jellyfin item, then LRCLIB
/// (lrclib.net, the free open lyrics database): an exact artist/title/album/length lookup, then a search on title and lead artist.
/// Results, including "none found", are cached on disk per song (a miss is retried after a week). Only the song's title, artist,
/// album and length are sent to LRCLIB.
/// </summary>
public sealed partial class LyricsService(HttpClient http, JellyfinClient jf, string cacheDir)
{
    const string Lrclib = "https://lrclib.net/api";
    static readonly TimeSpan MissFor = TimeSpan.FromDays(7);
    // the last songs' words, at most [MemMost]: the rest are read from the disk again. A song without any is looked at again after an hour (the disk says when to ask)
    readonly Dictionary<string, (DateTime At, Lyrics? L)> mem = [];
    const int MemMost = 400;
    static readonly TimeSpan MemMiss = TimeSpan.FromHours(1);
    /// <summary>How many songs' words are held in memory (for tests).</summary>
    public int Held { get { lock (mem) return mem.Count; } }

    /// <summary>Retro inside the phone's app: the app's own lyrics (the server's, the ones saved for offline, the person's early / late nudge) are the
    /// answer, "none" too: it has already looked everywhere this service would. Known = false: an app that can't say, so this service looks itself.</summary>
    public Func<Track, CancellationToken, Task<(bool Known, Lyrics? Lyrics)>>? Host { get; init; }

    public async Task<Lyrics?> GetAsync(Track t, JellyfinAccount? account, CancellationToken ct = default)
    {
        if (Host is not null && await Host(t, ct) is { Known: true } h) return h.Lyrics;
        Directory.CreateDirectory(cacheDir);
        var key = VersionKey(t);
        lock (mem) if (mem.TryGetValue(key, out var hit) && (hit.L is not null || DateTime.UtcNow - hit.At < MemMiss)) return hit.L;
        var file = Path.Combine(cacheDir, key + ".lrc");
        Lyrics? result;
        if (File.Exists(file) && File.ReadAllText(file) is var cached)
        {
            var nl = cached.IndexOf('\n'); var head = nl < 0 ? cached : cached[..nl];
            // a miss from before the title-only search (a bare "#none", 30 Nov) is asked again at once; a newer one waits out MissFor
            if (cached.StartsWith("#none")) result = cached.TrimEnd() == "#none" || DateTime.UtcNow - File.GetLastWriteTimeUtc(file) > MissFor ? await Fetch(t, account, file, ct) : null;
            // saved before LRCLIB's exact match came first: Jellyfin's file is looked at again once (the new order marks what it saves with "\t2")
            else if (head.TrimEnd('\r') is "Jellyfin" or "Jellyfin\t2") result = await Fetch(t, account, file, ct) ?? Parse(cached[(nl + 1)..], "Jellyfin");
            // LRCLIB's, saved before the version was looked at (3l3): chosen again once
            else if (head.TrimEnd('\r').Split('\t') is ["LRCLIB", "3", ..] was)
            {
                var ask = new Ask(); var old = Parse(cached[(nl + 1)..], "LRCLIB");
                result = await Fetch(t, account, file, ct, ask, keep: true) ?? (old is null ? null : old with { Alts = LyricsTiming.Read(was.ElementAtOrDefault(2) ?? "") });
            }
            else
            {
                var parts = head.TrimEnd('\r').Split('\t');
                result = Parse(cached[(nl + 1)..], parts[0]);
                // saved before the timing check (6 Dec): the other timings are looked for once, and written into the header
                if (parts.Length >= 3) result = result is null ? null : result with { Alts = LyricsTiming.Read(parts[2]) };
                else if (result is { Synced: true } && result.Source != "Local .lrc") { result = await WithAlts(t, result, new Ask(), ct); Save(file, result, t); }
            }
        }
        else
        {
            var ask = new Ask();
            result = await Fetch(t, account, file, ct, ask);
            // LRCLIB could not be asked (down, or still busy after asking again): nothing is remembered, so the next look asks again (before, a minute of
            // LRCLIB trouble meant "no lyrics" for that song for a week)
            if (result is null && ask.Unanswered) return null;
        }
        lock (mem)
        {
            mem[key] = (DateTime.UtcNow, result);
            if (mem.Count > MemMost) foreach (var old in mem.OrderBy(x => x.Value.At).Take(MemMost / 4).Select(x => x.Key).ToList()) mem.Remove(old);
        }
        return result;
    }

    /// <summary>How LRCLIB is asked again when it hiccups (HttpRetry); a lookup that still could not be made is not remembered as "no lyrics".</summary>
    public RetryPolicy Retry { get; init; } = RetryPolicy.Quick;

    /// <summary>One song's lookup: whether some question to LRCLIB got no real answer (then "none found" is not to be believed).</summary>
    sealed class Ask { public bool Unanswered; public System.Runtime.CompilerServices.StrongBox<Lyrics?>? Exact; public System.Runtime.CompilerServices.StrongBox<JsonNode?>? Search; }

    async Task<Lyrics?> Fetch(Track t, JellyfinAccount? account, string file, CancellationToken ct, Ask? ask = null, bool keep = false)
    {
        ask ??= new Ask();
        // LRCLIB's synced lyrics for this exact length first: Jellyfin's own .lrc files can be off (Lovegame's ran 0.5-1.5 s late with a line 10 s
        // early, owner 5 Nov); Jellyfin's next, then LRCLIB's looser search
        // a length-matched LRCLIB search comes before Jellyfin too: an exact miss is often only the album's name, and Jellyfin's file can be timed for
        // another edition (owner, 1 Dec: "Here" by Alessia Cara 7 s late)
        // the copies of this length are looked at together (3l3): an exact match timed for another version of the song is no match (LyricsPick)
        var exact = await FromLrclibExact(t, ct, ask) is { Synced: true } e && !await TimedForAnother(t, e, ct, ask) ? e : null;
        var near = exact is null ? await FromLrclibNear(t, ct, ask) : null;
        // only words of this length: Jellyfin's timed ones first (3l3)
        var l = exact ?? (near is { Synced: true } ? near : null);
        if (l is null) { var own = await FromJellyfin(t, account, ct); l = own is { Synced: true } ? own : near ?? own ?? await FromLrclib(t, ct, ask); }
        // F18.1: no synced lyrics yet: NetEase's, when it has them for the same recording
        if (l is not { Synced: true } && await FromNetease(t, ct, ask) is { } ne) l = ne;
        // this version under another spelling, or filed as the song itself: found by its length (3l3)
        if (l is not { Synced: true } && t.DurationMs > 0 && LyricsPick.SongTitle(t.Title) is { } song && await FromLrclibNear(t, ct, new Ask(), song) is { Synced: true } sp) l = sp;
        // a remix or edit with none of its own (9 Dec, owner: the FANCY hoodtrap remix had "No lyrics"): the original song's words, as plain lyrics,
        // since the remix's timing is its own
        if (l is null && OriginalTitle(t.Title) is { } orig && await FromLrclib(t with { Title = orig, Album = "", DurationMs = 0 }, ct, ask) is { } o)
            l = new Lyrics(o.Lines.Select(x => x with { TimeMs = 0 }).ToList(), false, o.Source + " (the original song)");
        if (l is null && ask.Unanswered) return null;
        // (something not answered, or nothing found this time: what was saved stays)
        if (keep && (l is null || ask.Unanswered)) return null;
        if (l is { Synced: true }) l = await WithAlts(t, l, ask, ct);
        Save(file, l, t);
        return l;
    }

    /// <summary>The original song's title of a remix or edit ("FANCY (HOODTRAP/JERK/JUGG REMIX)" -> "FANCY", "Levels - Skrillex Remix" -> "Levels"),
    /// or null when the title is not someone's version of a song.</summary>
    public static string? OriginalTitle(string title)
    {
        var s = title.Trim(); var changed = false;
        for (var i = 0; i < 3; i++)
        {
            var m = System.Text.RegularExpressions.Regex.Match(s, @"^(.+?)\s*(?:[(\[]([^()\[\]]+)[)\]]|\s-\s+([^-]+))\s*$");
            if (!m.Success) break;
            var note = m.Groups[2].Success ? m.Groups[2].Value : m.Groups[3].Value;
            if (!Remixes.IsRemix(note)) break;
            s = m.Groups[1].Value.Trim(); changed = true;
        }
        return changed && s.Length > 0 ? s : null;
    }

    /// <summary>The song's lyrics as cached: the source, "\t4", then the other timings ("1500,-200"; LyricsTiming), and the lines.</summary>
    static void Save(string file, Lyrics? l, Track t)
    {
        try
        {
            File.WriteAllText(file, l is null ? "#none 2" : l.Source + "\t4\t" + LyricsTiming.Write(l.Alts ?? []) + (t.DurationMs > 0 ? "\t" + t.DurationMs / 1000 : "") + "\n" + string.Join("\n", l.Lines.Select(x => l.Synced ? $"[{Stamp(x.TimeMs)}]{x.Text}" : x.Text)));
        }
        catch (IOException) { }
    }

    /// <summary>
    /// The timing check (owner, 6 Dec: Gold Dust "…"): the other synced versions of this song on LRCLIB
    /// within 3 s of its length, and how much earlier or later each has the same words. Offered beside the lyrics; none when LRCLIB can't be asked.
    /// </summary>
    async Task<Lyrics> WithAlts(Track t, Lyrics l, Ask ask, CancellationToken ct)
    {
        if (t.DurationMs <= 0 || await Search(t, ct, ask) is not JsonArray arr) return l with { Alts = l.Alts ?? [] };
        var others = arr.OfType<JsonObject>()
            .Where(h => Has(h, "syncedLyrics") && Math.Abs((h["duration"]?.GetValue<double>() ?? 0) - t.DurationMs / 1000.0) <= 3)
            .Select(h => Parse(h["syncedLyrics"]!.GetValue<string>(), "LRCLIB")?.Lines).OfType<IReadOnlyList<LyricLine>>();
        return l with { Alts = LyricsTiming.Alternatives(l.Lines, others) };
    }

    /// <summary>LRCLIB's search on title and lead artist, asked once per lookup.</summary>
    async Task<JsonNode?> Search(Track t, CancellationToken ct, Ask ask)
    {
        if (ask.Search is { } done) return done.Value;
        var title = t.Title.Trim();
        var lead = LeadArtist(t.Artist.Trim()) is { Length: > 0 } l ? l : t.Artist.Trim();
        var found = title.Length == 0 ? null
            : await Http($"{Lrclib}/search?track_name={Uri.EscapeDataString(StripFeat(title))}&artist_name={Uri.EscapeDataString(lead)}", ct, ask) is { } q ? ParseJson(q) : null;
        ask.Search = new(found);
        return found;
    }

    /// <summary>The name this version's words are saved under: two versions of one title (the single and a club mix, both just "Heads Will Roll") are told apart by
    /// their length, which the saved copy names; the first keeps the song's own name (3l3).</summary>
    string VersionKey(Track t)
    {
        var key = Key(t); if (t.DurationMs <= 0) return key;
        long secs;
        lock (mem) if (!lengths.TryGetValue(key, out secs)) secs = 0;
        if (secs == 0)
        {
            try { if (File.ReadLines(Path.Combine(cacheDir, key + ".lrc")).FirstOrDefault()?.Split('\t') is [_, _, _, var at, ..] && long.TryParse(at, out var had)) secs = had; }
            catch (IOException) { }
            lock (mem) { if (lengths.Count > 5000) lengths.Clear(); if (secs > 0) lengths[key] = secs; }
        }
        return secs > 0 && Math.Abs(secs - t.DurationMs / 1000.0) > 3 ? $"{key}-{t.DurationMs / 1000}" : key;
    }
    readonly Dictionary<string, long> lengths = [];

    static string Key(Track t) => Convert.ToHexString(System.Security.Cryptography.MD5.HashData(System.Text.Encoding.UTF8.GetBytes(Matching.MatchKey(t))));
    /// <summary>The name a song's lyrics are saved under (without ".lrc").</summary>
    public static string CacheKey(Track t) => Key(t);

    /// <summary>Whether lyrics for [t] are saved here already (a saved miss does not count); reads only the folder (queue item 9's rerun).</summary>
    public bool HasSaved(Track t)
    {
        var file = Path.Combine(cacheDir, Key(t) + ".lrc");
        try { return File.Exists(file) && !File.ReadAllText(file).StartsWith("#none"); } catch (IOException) { return false; }
    }

    /// <summary>How much later this song's lyrics are shown (negative: earlier), in ms, set with "Lyrics early" / "Lyrics late"; kept per song on the
    /// server, for every account (the timing belongs to the song).</summary>
    public long Nudge(Track t)
    {
        try { return File.Exists(NudgeFile(t)) && long.TryParse(File.ReadAllText(NudgeFile(t)).Trim(), out var v) ? v : 0; } catch (IOException) { return 0; }
    }

    public void SetNudge(Track t, long ms)
    {
        try
        {
            Directory.CreateDirectory(cacheDir);
            if (ms == 0) File.Delete(NudgeFile(t)); else File.WriteAllText(NudgeFile(t), Math.Clamp(ms, -LyricsTiming.NudgeMaxMs, LyricsTiming.NudgeMaxMs).ToString());
        }
        catch (IOException) { }
    }

    string NudgeFile(Track t) => Path.Combine(cacheDir, Key(t) + ".nudge");

    async Task<Lyrics?> FromJellyfin(Track t, JellyfinAccount? a, CancellationToken ct)
    {
        if (a is null || t.JellyfinId is not { } id) return null;
        try
        {
            if (await jf.GetAsync(a, $"/Audio/{id}/Lyrics", ct) is not { } o || o["Lyrics"] is not JsonArray arr) return null;
            var lines = arr.OfType<JsonObject>().Select(x => new LyricLine(x["Start"] is JsonValue v && v.TryGetValue<long>(out var s) ? s / 10_000 : -1, x["Text"]?.GetValue<string>() ?? "")).ToList();
            return lines.Count == 0 ? null : new Lyrics(lines, lines.All(l => l.TimeMs >= 0), "Jellyfin");
        }
        catch (Exception) { return null; }
    }

    /// <summary>LRCLIB's lyrics for this artist, title, album and length (LRCLIB only answers when the length is within 2 s); asked once per lookup.</summary>
    async Task<Lyrics?> FromLrclibExact(Track t, CancellationToken ct, Ask ask)
    {
        if (ask.Exact is { } done) return done.Value;
        var title = t.Title.Trim(); var artist = t.Artist.Trim();
        Lyrics? found = null;
        if (title.Length > 0)
        {
            static string Enc(string s) => Uri.EscapeDataString(s);
            var lead = LeadArtist(artist) is { Length: > 0 } l ? l : artist;
            var url = $"{Lrclib}/get?track_name={Enc(title)}&artist_name={Enc(lead)}" + (t.Album.Length > 0 ? $"&album_name={Enc(t.Album)}" : "") + (t.DurationMs > 0 ? $"&duration={t.DurationMs / 1000}" : "");
            if (await Http(url, ct, ask) is { } b && ParseJson(b) is { } hit) found = FromJson(hit);
        }
        ask.Exact = new(found);
        return found;
    }

    /// <summary>The same artist and title within 3 s of this song's length (an exact miss is often only the album's name): timed for this recording.</summary>
    async Task<Lyrics?> FromLrclibNear(Track t, CancellationToken ct, Ask ask, string? searchFor = null)
    {
        if (t.Title.Trim().Length == 0 || t.DurationMs <= 0) return null;
        return await Search(searchFor is null ? t : t with { Title = searchFor }, ct, ask) is JsonArray arr && Closest(arr, t, 3) is { } best ? FromJson(best) : null;
    }

    async Task<Lyrics?> FromLrclib(Track t, CancellationToken ct, Ask ask)
    {
        var title = t.Title.Trim();
        if (title.Length == 0) return null;
        static string Enc(string s) => Uri.EscapeDataString(s);
        if (await FromLrclibExact(t, ct, ask) is { } hit && !(hit.Synced && await TimedForAnother(t, hit, ct, ask))) return hit;
        // no exact match (another album/edition, or length off): search, and take the closest-length hit that has lyrics
        if (await Search(t, ct, ask) is JsonArray arr && Closest(arr, t, 20) is { } best) return FromJson(best);   // (more than 20 s off: a different recording)
        // nothing under this artist: the file may carry the wrong one (owner, 30 Nov: MARINA's "Bubblegum Bitch" tagged with its uploader). The
        // title alone, taken only when a hit is within 2 s of this song's length: LRCLIB has five other songs of that name, all other lengths
        if (t.DurationMs <= 0) return null;
        if (await Http($"{Lrclib}/search?track_name={Enc(StripFeat(title))}", ct, ask) is not { } q2 || ParseJson(q2) is not JsonArray arr2) return null;
        return Closest(arr2, t, 2) is { } any ? FromJson(any) : null;
    }

    /// <summary>The search hit with lyrics for this song's version (LyricsPick), or null when even that is more than [withinS] seconds off.</summary>
    static JsonObject? Closest(JsonArray arr, Track t, double withinS)
    {
        var hits = arr.OfType<JsonObject>().Where(h => Has(h, "syncedLyrics") || Has(h, "plainLyrics")).ToList();
        var i = LyricsPick.Best(hits.Select(Copy).ToList(), t.Title, t.DurationMs, withinS);
        return i < 0 ? null : hits[i];
    }
    static LyricsPick.Copy Copy(JsonObject h) => new(h["trackName"]?.GetValue<string>() ?? "", h["duration"]?.GetValue<double>() ?? 0,
        Has(h, "syncedLyrics") && Parse(h["syncedLyrics"]!.GetValue<string>(), "LRCLIB") is { Synced: true } p ? p.Lines : null);
    async Task<bool> TimedForAnother(Track t, Lyrics l, CancellationToken ct, Ask ask) =>
        t.DurationMs > 0 && await Search(t, ct, ask) is JsonArray arr && LyricsPick.OddOneOut(l.Lines, LyricsPick.Peers(arr.OfType<JsonObject>().Select(Copy), t.DurationMs));

    async Task<Lyrics?> FromNetease(Track t, CancellationToken ct, Ask ask)
    {
        if (t.Title.Trim().Length == 0 || t.Artist.Trim().Length == 0) return null;
        if (await Http(LyricsNetease.SearchUrl(t), ct, ask) is not { } b || ParseJson(b) is not { } found || LyricsNetease.Pick(found, t) is not { } id) return null;
        if (await Http(LyricsNetease.LyricUrl(id), ct, ask) is not { } lb || ParseJson(lb) is not { } lj || LyricsNetease.Lrc(lj) is not { } lrc) return null;
        return Parse(lrc, "NetEase") is { Synced: true } l ? l : null;
    }

    /// <summary>When each word of the song is sung, from NetEase, for recordings within 2 s of its length, every copy that has them (some are cut short or worded
    /// otherwise: <see cref="LyricsWords.Best"/>): empty when there are none, null when it could not be asked.
    /// Not to be shown as they are: <see cref="LyricsWords.Check"/> first.</summary>
    public async Task<List<List<LyricsWords.SungLine>>?> WordTimesAsync(Track t, CancellationToken ct = default)
    {
        if (t.Title.Trim().Length == 0 || t.Artist.Trim().Length == 0 || t.DurationMs <= 0) return [];
        var ask = new Ask();
        if (await Http(LyricsNetease.SearchUrl(t), ct, ask) is not { } b || ParseJson(b) is not { } found) return ask.Unanswered ? null : [];
        if (!LyricsNetease.Answered(found)) return null;
        var copies = new List<List<LyricsWords.SungLine>>();
        foreach (var id in LyricsNetease.Picks(found, t, 2).Take(6))
        {
            if (await Http(LyricsNetease.WordsUrl(id), ct, ask) is not { } a || ParseJson(a) is not { } o) continue;
            if (!LyricsNetease.Answered(o)) return null;
            if (LyricsNetease.Yrc(o) is { } yrc && LyricsWords.ParseYrc(yrc) is { Count: >= 6 } lines) copies.Add(lines);
        }
        return copies.Count == 0 && ask.Unanswered ? null : copies;
    }

    static bool Has(JsonObject o, string k) => o[k] is JsonValue v && v.TryGetValue<string>(out var s) && s.Length > 0;
    static JsonNode? ParseJson(string s) { try { return JsonNode.Parse(s); } catch (Exception) { return null; } }

    static Lyrics? FromJson(JsonNode n)
    {
        if (n is not JsonObject o) return null;
        if (o["instrumental"]?.GetValue<bool>() == true) return new Lyrics([new LyricLine(-1, "Instrumental")], false, "LRCLIB");
        if (Has(o, "syncedLyrics") && Parse(o["syncedLyrics"]!.GetValue<string>(), "LRCLIB") is { } s) return s;
        return Has(o, "plainLyrics") ? Parse(o["plainLyrics"]!.GetValue<string>(), "LRCLIB") : null;
    }

    /// <summary>The body of a good answer, else null. [ask] notes an answer that says nothing about the song (no connection, a timeout, a 5xx or 429 still
    /// there after asking again), as opposed to a 404 ("no such song").</summary>
    async Task<string?> Http(string url, CancellationToken ct, Ask ask)
    {
        try
        {
            using var res = await HttpRetry.SendAsync(http, () =>
            {
                var req = new HttpRequestMessage(HttpMethod.Get, url);
                req.Headers.UserAgent.ParseAdd("FLACie/1.0 (web music player)");
                return req;
            }, Retry, ct);
            if (res.IsSuccessStatusCode) return await res.Content.ReadAsStringAsync(ct);
            if (HttpRetry.Transient(res.StatusCode)) ask.Unanswered = true;
            return null;
        }
        catch (Exception) { ask.Unanswered = true; return null; }
    }

    static string Stamp(long ms) => $"{ms / 60000:00}:{ms / 1000 % 60:00}.{ms % 1000 / 10:00}";
    static string StripFeat(string s) => Regex.Replace(s, @"\s*[(\[](feat\.?|ft\.?|featuring|with)\s[^)\]]*[)\]]", "", RegexOptions.IgnoreCase).Trim();
    static string LeadArtist(string s) => Regex.Split(s, @"\s*(;|,|&|/|\s+x\s+|\s+(feat\.?|ft\.?|featuring|with)\s+)\s*", RegexOptions.IgnoreCase).FirstOrDefault(x => x.Trim().Length > 0)?.Trim() ?? "";

    [GeneratedRegex(@"\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]")] private static partial Regex StampRe();
    [GeneratedRegex(@"\[[A-Za-z]+:[^\]]*\]|<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>")] private static partial Regex TagRe();

    /// <summary>LRC ("[01:23.45]line", several stamps per line allowed, [ar:]/[ti:] tags ignored) or plain text.</summary>
    /// <summary>From this far into the song, the first sung line gets an intro "♪" line before it.</summary>
    public const long IntroMs = 5000;

    public static Lyrics? Parse(string text, string source)
    {
        var res = new List<LyricLine>(); var sawStamp = false;
        foreach (var raw in text.Split('\n').Select(x => x.TrimEnd('\r')))
        {
            var stamps = StampRe().Matches(raw);
            if (stamps.Count == 0)
            {
                if (raw.TrimStart().StartsWith('[') && raw.Contains(':') && raw.TrimEnd().EndsWith(']')) continue; // metadata tag
                res.Add(new LyricLine(-1, raw.Trim())); continue;
            }
            sawStamp = true;
            var last = stamps[^1];
            // tags in the words ("[end:02:39.046]", word timings "<01:02.30>") are not words (owner, 21 Dec, 3n0: they showed as text)
            var words = TagRe().Replace(raw[(last.Index + last.Length)..], "").Trim();
            foreach (Match m in stamps)
            {
                var frac = m.Groups[3].Value;
                var f = frac.Length switch { 0 => 0, 1 => int.Parse(frac) * 100, 2 => int.Parse(frac) * 10, _ => int.Parse(frac[..3]) };
                res.Add(new LyricLine(long.Parse(m.Groups[1].Value) * 60000 + long.Parse(m.Groups[2].Value) * 1000 + f, words));
            }
        }
        var lines = sawStamp ? res.Where(l => l.TimeMs >= 0).OrderBy(l => l.TimeMs).ToList()
            : res.SkipWhile(l => l.Text.Length == 0).Reverse().SkipWhile(l => l.Text.Length == 0).Reverse().ToList();
        // a long intro gets a "♪" line of its own, lit from the start, so the words don't look stuck before the singing (item 31, "Oh, Baby All":
        // the first line at 0:31 and nothing lit at 0:12 looked "not working")
        if (sawStamp && lines.Count > 0 && lines[0].TimeMs >= IntroMs && lines[0].Text.Length > 0) lines.Insert(0, new LyricLine(0, ""));
        return lines.Any(l => l.Text.Trim().Length > 0) ? new Lyrics(lines, sawStamp, source) : null;
    }
}
