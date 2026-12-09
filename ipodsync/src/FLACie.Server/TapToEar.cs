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
    public sealed record Link(string StreamUrl, string Source, string Format, int Bitrate, int DurationSec, long Bytes);

    /// <summary>The whole budget for finding a link: past it the caller falls back to the old path.</summary>
    public static readonly TimeSpan Budget = TimeSpan.FromSeconds(2);
    static readonly TimeSpan Keep = TimeSpan.FromMinutes(5);
    readonly ConcurrentDictionary<string, (Link L, DateTime At)> cache = new();
    readonly Func<DateTime> now = clock ?? (() => DateTime.UtcNow);

    public static string Key(string user, string artist, string title, string url) =>
        $"{user}\n{artist.Trim().ToLowerInvariant()}\n{title.Trim().ToLowerInvariant()}\n{url.Trim()}";

    /// <summary>A link for the song, from the last five minutes or freshly found; null when none came within <see cref="Budget"/>.</summary>
    public async Task<Link?> Get(string user, string artist, string title, string url, Func<CancellationToken, Task<Link?>> resolve, CancellationToken ct)
    {
        var key = Key(user, artist, title, url);
        if (cache.TryGetValue(key, out var hit) && now() - hit.At < Keep) return hit.L;
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(Budget);
        Link? link;
        try { link = await resolve(cts.Token); }
        catch (Exception e) when (e is OperationCanceledException or HttpRequestException or System.Text.Json.JsonException or InvalidOperationException) { return null; }
        // HLS (SoundCloud) isn't proxied yet: no link, so the caller falls back
        if (link is null || link.StreamUrl.Length == 0 || link.Format.Equals("hls", StringComparison.OrdinalIgnoreCase)) return null;
        cache[key] = (link, now());
        return link;
    }

    /// <summary>Forget a link that stopped working (403/404 from YouTube), so the next ask finds a new one.</summary>
    public void Forget(string user, string artist, string title, string url) => cache.TryRemove(Key(user, artist, title, url), out _);

    /// <summary>The helper's /resolve answer, as a link.</summary>
    public static Link? Parse(string json)
    {
        var o = JsonNode.Parse(json);
        if (o is null) return null;
        string S(string k) => o[k]?.ToString() ?? "";
        long N(string k) => long.TryParse(S(k), out var n) ? n : 0;
        var container = S("container");
        return new(S("streamUrl"), S("source"), container == "hls" ? "hls" : S("format"), (int)N("bitrate"), (int)N("durationSec"), N("bytes"));
    }

    /// <summary>Asks filemove (which forwards to the helper) for a link.</summary>
    public static async Task<Link?> ViaFileMover(HttpClient http, string moverUrl, string moverKey, string artist, string title, string url, int durationSec, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(moverUrl)) return null;
        var body = new JsonObject { ["artist"] = artist, ["title"] = title, ["durationSec"] = durationSec, ["hls"] = false };   // HLS is not proxied: plain MP3 or YouTube
        if (url.Length > 0) body["url"] = url;
        using var req = new HttpRequestMessage(HttpMethod.Post, moverUrl.TrimEnd('/') + "/resolve") { Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json") };
        req.Headers.TryAddWithoutValidation("X-Api-Key", moverKey);
        using var res = await http.SendAsync(req, ct);
        return res.IsSuccessStatusCode ? Parse(await res.Content.ReadAsStringAsync(ct)) : null;
    }

    static readonly string[] PassHeaders = ["Content-Range", "Accept-Ranges"];

    /// <summary>
    /// Copies the link's bytes to the response, passing the caller's Range on (seeking) and the answer's 200/206 and ranges back.
    /// Returns the upstream status, so a 403/404 (a link gone stale) can be retried with a fresh one before anything was written.
    /// </summary>
    public static async Task<int> Proxy(HttpClient http, Link link, string? range, HttpResponse res, CancellationToken ct)
    {
        using var req = new HttpRequestMessage(HttpMethod.Get, link.StreamUrl);
        if (!string.IsNullOrEmpty(range)) req.Headers.TryAddWithoutValidation("Range", range);
        using var up = await http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, ct);
        var code = (int)up.StatusCode;
        if (code is not (200 or 206)) return code;
        res.StatusCode = code;
        res.ContentType = up.Content.Headers.ContentType?.MediaType is { Length: > 0 } mt && !mt.Contains("octet") ? mt : "audio/mp4";
        if (up.Content.Headers.ContentLength is { } len) res.ContentLength = len;
        foreach (var h in PassHeaders)
            if (up.Headers.TryGetValues(h, out var v) || up.Content.Headers.TryGetValues(h, out v)) res.Headers[h] = string.Join(",", v);
        if (!res.Headers.ContainsKey("Accept-Ranges")) res.Headers.AcceptRanges = "bytes";
        res.Headers.CacheControl = "no-store";
        await using var s = await up.Content.ReadAsStreamAsync(ct);
        await s.CopyToAsync(res.Body, ct);
        return code;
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
            ctx.Response.Headers.CacheControl = "no-store";
            return l is null ? Results.NotFound() : Results.Json(new { source = l.Source, format = l.Format, bitrate = l.Bitrate, durationSec = l.DurationSec });
        });

        // the bytes: GET /api/stream?artist&title[&url][&dur], with Range
        app.MapGet("/api/stream", async (HttpContext ctx, string? artist, string? title, string? url, int? dur, SessionStore store, JellyfinClient jf, StreamLinks links, IHttpClientFactory hf, ILogger<StreamLinks> log) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } s) { ctx.Response.StatusCode = 401; return; }
            string a = artist ?? "", t = title ?? "", u = url ?? "";
            var http = hf.CreateClient("tapstream");
            var sw = Stopwatch.StartNew();
            for (var attempt = 0; attempt < 2; attempt++)
            {
                if (await links.Get(s.Id, a, t, u, Finder(hf, s, a, t, u, dur ?? 0), ctx.RequestAborted) is not { } l) break;
                int code;
                try { code = await Proxy(http, l, ctx.Request.Headers.Range, ctx.Response, ctx.RequestAborted); }
                catch (HttpRequestException e) { log.LogInformation("Stream: upstream failed: {Msg}", e.Message); code = 502; }
                if (code is 200 or 206)
                {
                    log.LogInformation("Stream timing: {Ms} ms total for {Artist} - {Title}", sw.ElapsedMilliseconds, a, t);
                    return;
                }
                if (ctx.Response.HasStarted) return;
                links.Forget(s.Id, a, t, u);   // stale link: one fresh try
            }
            if (!ctx.Response.HasStarted) ctx.Response.StatusCode = 404;
        });
    }
}

/// <summary>The web player's side: Search's Download asks this, and plays the address it gives (or nothing changes).</summary>
public sealed class WebTapToEar(StreamLinks links, IHttpClientFactory hf) : ITapToEar
{
    public async Task<string?> StreamUrl(UserSession s, string artist, string title, long durationMs)
    {
        var dur = (int)(durationMs / 1000);
        var l = await links.Get(s.Id, artist, title, "", ct => StreamLinks.ViaFileMover(hf.CreateClient("downloads"), s.Services.FileMoverUrl, s.Services.FileMoverKey, artist, title, "", dur, ct), default);
        return l is null ? null : $"{StreamLabel.Prefix}artist={Uri.EscapeDataString(artist)}&title={Uri.EscapeDataString(title)}&dur={dur}&src={Uri.EscapeDataString(l.Source)}&fmt={Uri.EscapeDataString(l.Format)}&kbps={l.Bitrate}";
    }
}
