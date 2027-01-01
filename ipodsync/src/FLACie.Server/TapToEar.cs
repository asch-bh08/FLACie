using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text;
using System.Text.Json.Nodes;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>
/// Tap-to-ear (docs/HANDOFF-2026-12-08.md, bottom): a song that isn't in the library plays from a stream link at once while the download runs.
/// The helper on frank finds the link (filemove /resolve); YouTube links only work from the IP that asked for them, so the bytes come through here.
/// Anything slow or broken answers "no" fast, and the caller does exactly what it did before (download only).
/// </summary>
public sealed class StreamLinks(Func<DateTime>? clock = null)
{
    /// <summary>Hls: StreamUrl is a SoundCloud HLS playlist, served as one file (HlsFile).</summary>
    public sealed record Link(string StreamUrl, string Source, string Format, int Bitrate, int DurationSec, long Bytes, bool Hls = false);

    /// <summary>The whole budget for finding a link: past it the caller falls back to the old path.</summary>
    public static readonly TimeSpan Budget = TimeSpan.FromSeconds(2);
    static readonly TimeSpan Keep = TimeSpan.FromMinutes(5);
    /// <summary>A link is given up this long before its end, so that a whole song still fits in it.</summary>
    static readonly TimeSpan Spare = TimeSpan.FromMinutes(10);

    /// <summary>How long a link may be used again (4r7): it says its own end, YouTube's as expire=, a signed one in its Policy or as Expires=. Five minutes for one that
    /// does not say, or ends sooner. After five minutes on the screen a row's link used to be thrown away, and its tap waited for the finder again.</summary>
    public static DateTime GoodUntil(string url, DateTime now)
    {
        var least = now + Keep; long end = 0;
        var m = System.Text.RegularExpressions.Regex.Match(url, @"[?&](?:expire|Expires)=(\d{9,11})(?:&|$)");
        if (m.Success) end = long.Parse(m.Groups[1].Value);
        else if (System.Text.RegularExpressions.Regex.Match(url, @"[?&]Policy=([A-Za-z0-9_~+/=-]+)") is { Success: true } p)
            try
            {
                var b = p.Groups[1].Value.Replace('-', '+').Replace('_', '=').Replace('~', '/');
                var e = System.Text.RegularExpressions.Regex.Match(Encoding.UTF8.GetString(Convert.FromBase64String(b)), @"""AWS:EpochTime"":\s*(\d{9,11})");
                if (e.Success) end = long.Parse(e.Groups[1].Value);
            }
            catch (FormatException) { }
        if (end == 0) return least;
        var till = DateTimeOffset.FromUnixTimeSeconds(end).UtcDateTime - Spare;
        return till > least ? till : least;
    }
    readonly ConcurrentDictionary<string, (Link L, DateTime Until)> cache = new();
    readonly Func<DateTime> now = clock ?? (() => DateTime.UtcNow);

    public static string Key(string user, string artist, string title, string url) =>
        $"{user}\n{artist.Trim().ToLowerInvariant()}\n{title.Trim().ToLowerInvariant()}\n{url.Trim()}";

    /// <summary>How long one look-up may run, however many wait on it: longer than a tap's own <see cref="Budget"/>, so a slow one asked ahead
    /// (or a tap that gave up on it) still lands in the cache for the next tap instead of being thrown away and asked again.</summary>
    public static readonly TimeSpan ResolveCap = TimeSpan.FromSeconds(6);

    /// <summary>One look-up on its way, shared by everyone asking for the same song meanwhile (cold tap, 9 Dec): the finger going down on
    /// Download, the row asked ahead while on screen and the tap's own ask are one look-up at the helper, not three.</summary>
    sealed class Flight
    {
        public readonly CancellationTokenSource Cts = new(ResolveCap);
        public Task<Link?> T = Task.FromResult<Link?>(null);
        public int Waiters;
    }
    readonly Dictionary<string, Flight> flights = [];

    /// <summary>A link for the song: one found before that still plays, one from a look-up already on its way, or freshly found; null when none came within
    /// [wait] (default <see cref="Budget"/>). The look-up is cancelled only when everyone waiting on it was cancelled (rows scrolled away).</summary>
    public async Task<Link?> Get(string user, string artist, string title, string url, Func<CancellationToken, Task<Link?>> resolve, CancellationToken ct, TimeSpan? wait = null)
    {
        var key = Key(user, artist, title, url);
        if (cache.TryGetValue(key, out var hit) && now() < hit.Until) return hit.L;
        Flight f;
        lock (flights)
        {
            if (!flights.TryGetValue(key, out f!)) { f = new Flight(); flights[key] = f; f.T = Fly(key, f, resolve); }
            f.Waiters++;
        }
        var left = false;
        try { return await f.T.WaitAsync(wait ?? Budget, ct); }
        catch (TimeoutException) { return null; }
        catch (OperationCanceledException) { left = ct.IsCancellationRequested; return null; }
        finally
        {
            lock (flights)
            {
                // the last one gone because it was cancelled, not because its time ran out: nobody wants this song now
                if (--f.Waiters == 0 && left && !f.T.IsCompleted) { try { f.Cts.Cancel(); } catch (ObjectDisposedException) { } }
            }
        }
    }

    async Task<Link?> Fly(string key, Flight f, Func<CancellationToken, Task<Link?>> resolve)
    {
        await Task.Yield();   // out from under the lock the first asker holds
        try
        {
            Link? link = null;
            try { link = await resolve(f.Cts.Token); }
            catch (Exception e) when (e is OperationCanceledException or HttpRequestException or System.Text.Json.JsonException or InvalidOperationException) { }
            if (link is not { StreamUrl.Length: > 0 }) return null;
            cache[key] = (link, GoodUntil(link.StreamUrl, now()));
            if (cache.Count > 500) foreach (var (k, v) in cache) if (now() >= v.Until) cache.TryRemove(k, out _);
            return link;
        }
        finally
        {
            // the cache first, then the flight gone: an ask in between finds one or the other
            lock (flights) flights.Remove(key);
            f.Cts.Dispose();
        }
    }

    /// <summary>Forget a link that stopped working (403/404 from YouTube), so the next ask finds a new one.</summary>
    public void Forget(string user, string artist, string title, string url) => cache.TryRemove(Key(user, artist, title, url), out _);

    /// <summary>What was last sent of each stream, and who waits to hear of it (Now Playing's label, 5c7).</summary>
    sealed class Sent { public StreamFacts? Facts; public DateTime At = DateTime.UtcNow; public TaskCompletionSource Changed = new(TaskCreationOptions.RunContinuationsAsynchronously); }
    readonly Dictionary<string, Sent> sent = [];
    Sent SentOf(string key)
    {
        if (!sent.TryGetValue(key, out var e))
        {
            sent[key] = e = new();
            if (sent.Count > 500) foreach (var k in sent.Where(x => x.Value.Facts is not null && x.Key != key).OrderBy(x => x.Value.At).Take(100).Select(x => x.Key).ToList()) sent.Remove(k);
        }
        return e;
    }

    /// <summary>A stream's answer is on its way: this is what it carries.</summary>
    public void Sending(string user, string artist, string title, string url, StreamFacts f)
    {
        lock (sent)
        {
            var e = SentOf(Key(user, artist, title, url)); e.At = DateTime.UtcNow;
            if (e.Facts == f) return;
            e.Facts = f; var tell = e.Changed; e.Changed = new(TaskCreationOptions.RunContinuationsAsynchronously); tell.SetResult();
        }
    }

    /// <summary>What is being sent of this stream, once that is known and is not [shown] any more.</summary>
    public async Task<StreamFacts> WhenSending(string user, string artist, string title, string url, StreamFacts? shown, CancellationToken ct)
    {
        while (true)
        {
            Task changed;
            lock (sent) { var e = SentOf(Key(user, artist, title, url)); if (e.Facts is { } f && f != shown) return f; changed = e.Changed.Task; }
            await changed.WaitAsync(ct);
        }
    }

    /// <summary>The helper's /resolve answer, as a link.</summary>
    public static Link? Parse(string json)
    {
        var o = JsonNode.Parse(json);
        if (o is null) return null;
        string S(string k) => o[k]?.ToString() ?? "";
        long N(string k) => long.TryParse(S(k), out var n) ? n : 0;
        var container = S("container");
        return new(S("streamUrl"), S("source"), S("format"), (int)N("bitrate"), (int)N("durationSec"), N("bytes"), Hls: container == "hls");
    }

    /// <summary>Asks filemove (which forwards to the helper) for a link.</summary>
    public static async Task<Link?> ViaFileMover(HttpClient http, string moverUrl, string moverKey, string artist, string title, string url, int durationSec, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(moverUrl)) return null;
        var body = new JsonObject { ["artist"] = artist, ["title"] = title, ["durationSec"] = durationSec, ["hls"] = true };   // SoundCloud's HLS is served as one file (HlsFile, 9 Dec)
        if (url.Length > 0) body["url"] = url;
        using var req = new HttpRequestMessage(HttpMethod.Post, moverUrl.TrimEnd('/') + "/resolve") { Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json") };
        req.Headers.TryAddWithoutValidation("X-Api-Key", moverKey);
        using var res = await http.SendAsync(req, ct);
        return res.IsSuccessStatusCode ? Parse(await res.Content.ReadAsStringAsync(ct)) : null;
    }

    /// <summary>YouTube answers 403 to a read with no Range or an open one ("bytes=0-", what browsers and ExoPlayer send): only closed ranges, so this many at a time.</summary>
    public const int Chunk = 1 << 20;
    /// <summary>The first chunk is smaller, so the first sound comes sooner.</summary>
    public const int FirstChunk = 256 << 10;

    /// <summary>A link's first chunk, fetched as soon as the link is known (a search result asked ahead, or the phone's ask just before it plays),
    /// so the tap's first read comes from memory (9 Dec: the first 256 KB was 0.12 s of every tap). Kept an hour.</summary>
    public sealed record Head(byte[] Bytes, long Total, string? Type);
    static readonly ConcurrentDictionary<string, (Task<Head?> T, DateTime At)> heads = new();
    public const int MaxHeads = 64;
    /// <summary>How many starts are held now.</summary>
    public static int HeadsHeld => heads.Count;

    /// <summary>Starts fetching the link's first chunk (HLS: joins its playlist), once per link.</summary>
    public static void Warm(HttpClient http, Link link)
    {
        foreach (var (k, v) in heads) if (DateTime.UtcNow - v.At > TimeSpan.FromHours(1)) heads.TryRemove(k, out _);
        if (link.Hls) { _ = Task.Run(async () => { try { await HlsFile.Load(http, link.StreamUrl, default); } catch (Exception) { } }); return; }
        heads.GetOrAdd(link.StreamUrl, u => (Task.Run(async () =>
        {
            try
            {
                using var up = await Get(http, u, 0, FirstChunk - 1, default);
                if ((int)up.StatusCode is not (200 or 206)) return null;
                return new Head(await up.Content.ReadAsByteArrayAsync(), TotalOf(up), up.Content.Headers.ContentType?.MediaType);
            }
            catch (Exception) { return null; }
        }), DateTime.UtcNow));
        // at most 64 starts held (16 MB): the oldest goes for the newest, the row that is on the screen now (4r7: past 64 nothing more was fetched ahead for ten minutes)
        while (heads.Count > MaxHeads && heads.Where(h => h.Key != link.StreamUrl).OrderBy(h => h.Value.At).Select(h => h.Key).FirstOrDefault() is { } old) heads.TryRemove(old, out _);
    }

    /// <summary>The caller's "bytes=a-b" / "bytes=a-" (null end = to the end); null for no Range or one this doesn't take (several ranges, suffix).</summary>
    public static (long Start, long? End)? ParseRange(string? range)
    {
        if (string.IsNullOrEmpty(range) || !range.StartsWith("bytes=", StringComparison.OrdinalIgnoreCase) || range.Contains(',')) return null;
        var parts = range[6..].Split('-');
        if (parts.Length != 2 || !long.TryParse(parts[0], out var a) || a < 0) return null;
        return (a, long.TryParse(parts[1], out var b) && b >= a ? b : null);
    }

    /// <summary>The total size from an upstream answer's Content-Range ("bytes 0-1023/4639520").</summary>
    static long TotalOf(HttpResponseMessage up) => up.Content.Headers.ContentRange?.Length ?? up.Content.Headers.ContentLength ?? 0;

    /// <summary>
    /// Copies the link's bytes to the response: the caller's Range answered with 206 (or the whole with 200), fetched from YouTube in closed chunks.
    /// Returns the upstream status of the first chunk, so a 403/404 (a link gone stale) can be retried with a fresh one before anything was written.
    /// [sending] hears what the answer carries just before its first bytes go out (5c7).
    /// </summary>
    public static async Task<int> Proxy(HttpClient http, Link link, string? range, HttpResponse res, CancellationToken ct, Action<StreamFacts>? sending = null)
    {
        if (link.Hls) return await ProxyHls(http, link, range, res, ct, sending);
        var want = ParseRange(range);
        long start = want?.Start ?? 0;
        // the first chunk also tells the total size when the helper didn't
        var firstEnd = start + FirstChunk - 1;
        if (want?.End is { } e0 && e0 < firstEnd) firstEnd = e0;
        // the start of the song, fetched ahead: from memory
        if (start == 0 && heads.TryGetValue(link.StreamUrl, out var h) && await h.T is { Total: > 0 } head && head.Bytes.Length > 0)
        {
            var total0 = link.Bytes > 0 ? link.Bytes : head.Total;
            var end0 = Math.Min(want?.End ?? total0 - 1, total0 - 1);
            res.StatusCode = want is null ? 200 : 206;
            if (want is not null) res.Headers.ContentRange = $"bytes 0-{end0}/{total0}";
            res.ContentLength = end0 + 1;
            res.ContentType = head.Type is { Length: > 0 } t0 && !t0.Contains("octet") ? t0 : link.Format.Equals("MP3", StringComparison.OrdinalIgnoreCase) ? "audio/mpeg" : "audio/mp4";
            res.Headers.AcceptRanges = "bytes";
            res.Headers.CacheControl = "no-store";
            var n0 = (int)Math.Min(head.Bytes.Length, end0 + 1);
            sending?.Invoke(StreamFacts.Of(head.Type, link.Format, total0, link.DurationSec * 1000L));
            await res.Body.WriteAsync(head.Bytes.AsMemory(0, n0), ct);
            await CopyRest(http, link, n0, end0, res, ct);
            return res.StatusCode;
        }
        using var first = await Get(http, link.StreamUrl, start, firstEnd, ct);
        var code = (int)first.StatusCode;
        if (code is not (200 or 206)) return code;
        var total = link.Bytes > 0 ? link.Bytes : TotalOf(first);
        if (total <= 0) total = start + (first.Content.Headers.ContentLength ?? 0);
        var end = Math.Min(want?.End ?? total - 1, total - 1);
        if (start > end) { res.StatusCode = 416; res.Headers.ContentRange = $"bytes */{total}"; return 416; }
        res.StatusCode = want is null ? 200 : 206;
        if (want is not null) res.Headers.ContentRange = $"bytes {start}-{end}/{total}";
        res.ContentLength = end - start + 1;
        res.ContentType = first.Content.Headers.ContentType?.MediaType is { Length: > 0 } mt && !mt.Contains("octet") ? mt : link.Format.Equals("MP3", StringComparison.OrdinalIgnoreCase) ? "audio/mpeg" : "audio/mp4";
        res.Headers.AcceptRanges = "bytes";
        res.Headers.CacheControl = "no-store";
        sending?.Invoke(StreamFacts.Of(first.Content.Headers.ContentType?.MediaType, link.Format, total, link.DurationSec * 1000L));
        var at = start;
        await using (var s = await first.Content.ReadAsStreamAsync(ct)) at += await CopyUpTo(s, res.Body, end - at + 1, ct);
        await CopyRest(http, link, at, end, res, ct);
        return res.StatusCode;
    }

    static async Task CopyRest(HttpClient http, Link link, long at, long end, HttpResponse res, CancellationToken ct)
    {
        while (at <= end)
        {
            using var up = await Get(http, link.StreamUrl, at, Math.Min(end, at + Chunk - 1), ct);
            if ((int)up.StatusCode is not (200 or 206)) break;   // gone stale mid-song: the player asks again from here (a fresh link)
            await using var s = await up.Content.ReadAsStreamAsync(ct);
            var n = await CopyUpTo(s, res.Body, end - at + 1, ct);
            if (n == 0) break;
            at += n;
        }
    }

    /// <summary>A SoundCloud HLS link: the same Range answers, from the playlist joined into one file (init, index, segments).</summary>
    static async Task<int> ProxyHls(HttpClient http, Link link, string? range, HttpResponse res, CancellationToken ct, Action<StreamFacts>? sending)
    {
        HlsFile? f;
        try { f = await HlsFile.Load(http, link.StreamUrl, ct); }
        catch (HttpRequestException e) { return (int?)e.StatusCode ?? 502; }
        if (f is null) return 404;
        var want = ParseRange(range);
        long start = want?.Start ?? 0, total = f.Total;
        var end = Math.Min(want?.End ?? total - 1, total - 1);
        if (start > end) { res.StatusCode = 416; res.Headers.ContentRange = $"bytes */{total}"; return 416; }
        byte[] first;
        try { first = await f.Read(http, start, Math.Min(end, start + FirstChunk - 1), ct); }
        catch (HttpRequestException e) { return (int?)e.StatusCode ?? 502; }   // nothing written yet: a fresh link is tried
        res.StatusCode = want is null ? 200 : 206;
        if (want is not null) res.Headers.ContentRange = $"bytes {start}-{end}/{total}";
        res.ContentLength = end - start + 1;
        res.ContentType = "audio/mp4";
        res.Headers.AcceptRanges = "bytes";
        res.Headers.CacheControl = "no-store";
        sending?.Invoke(StreamFacts.Of(res.ContentType, link.Format, total, f.Parts.Sum(p => p.Ms)));
        await res.Body.WriteAsync(first, ct);
        var at = start + first.Length;
        while (at <= end)
        {
            byte[] next;
            try { next = await f.Read(http, at, Math.Min(end, at + Chunk - 1), ct); }
            catch (HttpRequestException) { break; }   // the player asks again from here
            if (next.Length == 0) break;
            await res.Body.WriteAsync(next, ct); at += next.Length;
        }
        return res.StatusCode;
    }

    static async Task<HttpResponseMessage> Get(HttpClient http, string url, long a, long b, CancellationToken ct)
    {
        using var req = new HttpRequestMessage(HttpMethod.Get, url);
        req.Headers.TryAddWithoutValidation("Range", $"bytes={a}-{b}");
        return await http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, ct);
    }

    static async Task<long> CopyUpTo(Stream from, Stream to, long max, CancellationToken ct)
    {
        var buf = new byte[81920]; long done = 0;
        while (done < max)
        {
            var n = await from.ReadAsync(buf.AsMemory(0, (int)Math.Min(buf.Length, max - done)), ct);
            if (n == 0) break;
            await to.WriteAsync(buf.AsMemory(0, n), ct); done += n;
        }
        return done;
    }

    /// <summary>The stream's first [bytes] into a file (closed chunks, as above), for ffmpeg to read: YouTube's m4a plays from its start, so a cut copy decodes.</summary>
    public static async Task<bool> Fetch(HttpClient http, Link link, long bytes, string path, CancellationToken ct)
    {
        if (link.Hls)
        {
            if (await HlsFile.Load(http, link.StreamUrl, ct) is not { } h) return false;
            await using var o = File.Create(path);
            long n0 = 0;
            while (n0 < Math.Min(bytes, h.Total)) { var b = await h.Read(http, n0, Math.Min(bytes, n0 + Chunk) - 1, ct); if (b.Length == 0) break; await o.WriteAsync(b, ct); n0 += b.Length; }
            return n0 > 0;
        }
        await using var f = File.Create(path);
        long at = 0;
        while (at < bytes)
        {
            using var up = await Get(http, link.StreamUrl, at, Math.Min(bytes, at + Chunk) - 1, ct);
            if ((int)up.StatusCode is not (200 or 206)) return at > 0;
            await using var s = await up.Content.ReadAsStreamAsync(ct);
            var n = await CopyUpTo(s, f, bytes - at, ct);
            if (n == 0) break;
            at += n;
        }
        return at > 0;
    }

    static Func<CancellationToken, Task<Link?>> Finder(IHttpClientFactory hf, UserSession s, string artist, string title, string url, int dur) =>
        ct => StreamLinks.ViaFileMover(hf.CreateClient("downloads"), s.Services.FileMoverUrl, s.Services.FileMoverKey, artist, title, url, dur, ct);

    public static void Map(WebApplication app)
    {
        // resolve only (search results ask ahead; the phone and web ask before playing): what would play, or 404 = do what you did before
        app.MapGet("/api/stream/link", async (HttpContext ctx, string? artist, string? title, string? url, int? dur, SessionStore store, JellyfinClient jf, StreamLinks links, IHttpClientFactory hf, ILogger<StreamLinks> log) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } s) return Results.Unauthorized();
            var sw = Stopwatch.StartNew();
            var l = await links.Get(s.Id, artist ?? "", title ?? "", url ?? "", Finder(hf, s, artist ?? "", title ?? "", url ?? "", dur ?? 0), ctx.RequestAborted);
            log.LogInformation("Stream timing: link {Ms} ms for {Artist} - {Title} ({Source})", sw.ElapsedMilliseconds, artist, title, l?.Source ?? "none");
            TapTimingLog.Write($"link {sw.ElapsedMilliseconds} ms for {artist} - {title} ({l?.Source ?? "none"})");
            if (l is not null) Warm(hf.CreateClient("tapstream"), l);
            ctx.Response.Headers.CacheControl = "no-store";
            return l is null ? Results.NotFound() : Results.Json(new { source = l.Source, format = l.Format, bitrate = l.Bitrate, durationSec = l.DurationSec });
        });

        // the bytes: GET /api/stream?artist&title[&url][&dur], with Range
        app.MapGet("/api/stream", async (HttpContext ctx, string? artist, string? title, string? url, int? dur, SessionStore store, JellyfinClient jf, StreamLinks links, IHttpClientFactory hf, ILogger<StreamLinks> log) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } s) { ctx.Response.StatusCode = 401; return; }
            string a = artist ?? "", t = title ?? "", u = url ?? "";
            var http = hf.CreateClient("tapstream");
            // a press on play is timed to its first bytes (4w9)
            var timing = PlayTiming.ForPress(ctx, s.Id + "|" + a + "|" + t + "|" + u);
            timing?.Watch(ctx, log, $"{a} - {t}");
            for (var attempt = 0; attempt < 2; attempt++)
            {
                timing?.Begin("looking up the link");
                if (await links.Get(s.Id, a, t, u, Finder(hf, s, a, t, u, dur ?? 0), ctx.RequestAborted) is not { } l) break;
                timing?.Begin("the source");
                int code;
                try { code = await Proxy(http, l, ctx.Request.Headers.Range, ctx.Response, ctx.RequestAborted, f => links.Sending(s.Id, a, t, u, f)); }
                catch (HttpRequestException e) { log.LogInformation("Stream: upstream failed: {Msg}", e.Message); code = 502; }
                if (code is 200 or 206) return;
                if (ctx.Response.HasStarted) return;
                links.Forget(s.Id, a, t, u);   // stale link: one fresh try
            }
            if (!ctx.Response.HasStarted) ctx.Response.StatusCode = 404;
        });
    }
}

/// <summary>The web player's side: Search's Download asks this, and plays the address it gives (or nothing changes).</summary>
public sealed class WebTapToEar(StreamLinks links, IHttpClientFactory hf, JellyfinClient jf, ILogger<WebTapToEar> log) : ITapToEar
{
    public async Task<(long OffsetMs, double Gain)?> Align(UserSession s, string artist, string title, long durationMs, Track file, double streamAtSec, string source = "")
    {
        var dur = (int)(durationMs / 1000);
        var l = await links.Get(s.Id, artist, title, source, ct => StreamLinks.ViaFileMover(hf.CreateClient("downloads"), s.Services.FileMoverUrl, s.Services.FileMoverKey, artist, title, source, dur, ct), default);
        if (l is null) return null;
        string url; string header;
        if (file.JellyfinId is { Length: > 0 } id && s.Jellyfin is { } a) { url = jf.StreamUrl(a, id); header = "X-Emby-Token: " + a.Token; }
        else if (s.Services.FileMoverUrl.Length > 0 && file.Path.StartsWith(s.Services.FileMoverUrl.TrimEnd('/'), StringComparison.Ordinal)) { url = file.Path; header = "X-Api-Key: " + s.Services.FileMoverKey; }
        else return null;
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(20));
        var at = (long)(streamAtSec * 1000);
        long sAt = at + 1_000, fAt = Math.Max(0, at - 2_000);
        // the stream up to a little past the window, as a file (YouTube won't take ffmpeg's open reads)
        var tmp = Path.Combine(Path.GetTempPath(), "flacie-align-" + Guid.NewGuid().ToString("N") + (l.Format.Equals("MP3", StringComparison.OrdinalIgnoreCase) ? ".mp3" : ".m4a"));
        var need = l.Bytes > 0 && l.DurationSec > 0 ? Math.Min(l.Bytes, (long)(l.Bytes * ((sAt + 5_000) / 1000.0) / l.DurationSec) + 256 * 1024) : (sAt / 1000 + 5) * 40_000;
        try
        {
            if (!await StreamLinks.Fetch(hf.CreateClient("tapstream"), l, need, tmp, cts.Token)) return null;
            var st = LosslessAlign.Decode(tmp, null, sAt, 3_000, cts.Token);
            var fl = LosslessAlign.Decode(url, header, fAt, 8_000, cts.Token);
            await Task.WhenAll(st, fl);
            return st.Result is { } sa && fl.Result is { } fa ? LosslessAlign.Offset(sa, sAt, fa, fAt) : null;
        }
        // also when the stream broke off or took longer than the 20 s: its part of the song stayed behind each time
        finally { try { File.Delete(tmp); } catch (IOException) { } }
    }

    public Task<StreamFacts> Sending(UserSession s, Track t, StreamFacts? shown, CancellationToken ct)
    {
        var q = System.Web.HttpUtility.ParseQueryString(t.Path[StreamLabel.Prefix.Length..]);
        return links.WhenSending(s.Id, q["artist"] ?? "", q["title"] ?? "", q["url"] ?? "", shown, ct);
    }

    public async Task<string?> StreamUrl(UserSession s, string artist, string title, long durationMs, string url = "", CancellationToken ct = default)
    {
        var dur = (int)(durationMs / 1000);
        var sw = Stopwatch.StartNew();
        var l = await links.Get(s.Id, artist, title, url, c => StreamLinks.ViaFileMover(hf.CreateClient("downloads"), s.Services.FileMoverUrl, s.Services.FileMoverKey, artist, title, url, dur, c), ct);
        // the number the cold tap is judged by (9 Dec): near 0 when the row was asked ahead, the rest of the look-up when the finger went down first
        if (!ct.IsCancellationRequested) { log.LogInformation("Stream timing: web link {Ms} ms for {Artist} - {Title} ({Source})", sw.ElapsedMilliseconds, artist, title, l?.Source ?? "none"); TapTimingLog.Write($"web link {sw.ElapsedMilliseconds} ms for {artist} - {title} ({l?.Source ?? "none"})"); }
        if (l is not null) StreamLinks.Warm(hf.CreateClient("tapstream"), l);
        return l is null ? null : $"{StreamLabel.Prefix}artist={Uri.EscapeDataString(artist)}&title={Uri.EscapeDataString(title)}&dur={dur}&src={Uri.EscapeDataString(l.Source)}&fmt={Uri.EscapeDataString(l.Format)}&kbps={l.Bitrate}"
            + (url.Length > 0 ? "&url=" + Uri.EscapeDataString(url) : "");
    }
}
