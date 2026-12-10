using System.Collections.Concurrent;
using System.Text.Json.Nodes;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>
/// GET /api/remixes?q=: SoundCloud's remixes, flips and edits for a search (<see cref="Remixes"/>), from flacie-ytdl's /find-tracks (yt-dlp's
/// SoundCloud search, the owner's pick). Kept 30 minutes per search, so typing and coming back don't ask again; a pick downloads through
/// /api/downloads/start {url}. Empty when the download services aren't set up or SoundCloud can't be reached.
/// </summary>
public sealed class RemixSearch(IHttpClientFactory hf, ILogger<RemixSearch> log) : IRemixSearch
{
    readonly ConcurrentDictionary<string, (DateTime At, List<Remixes.Track> Found)> cache = new();
    readonly ConcurrentDictionary<string, Task<List<Remixes.Track>>> flights = new();

    public async Task<List<Remixes.Track>> Search(UserSession s, string q, CancellationToken ct)
    {
        q = q.Trim();
        if (q.Length < 2 || s.Services.FileMoverUrl.Length == 0) return [];
        var key = q.ToLowerInvariant();
        if (cache.TryGetValue(key, out var hit) && DateTime.UtcNow - hit.At < TimeSpan.FromMinutes(30)) return hit.Found;
        // the same search asked twice at once (typing, two devices) asks SoundCloud once
        var task = flights.GetOrAdd(key, _ => Ask(s, q, key));
        try { return await task.WaitAsync(ct); }
        finally { if (task.IsCompleted) flights.TryRemove(key, out _); }
    }

    /// <summary>SoundCloud's page from [offset] on (30 a page), kept like the first.</summary>
    public async Task<List<Remixes.Track>> Page(UserSession s, string q, int offset, CancellationToken ct)
    {
        q = q.Trim();
        if (offset <= 0) return await Search(s, q, ct);
        if (q.Length < 2 || s.Services.FileMoverUrl.Length == 0 || offset > 2000) return [];
        var key = q.ToLowerInvariant() + "" + offset;
        if (cache.TryGetValue(key, out var hit) && DateTime.UtcNow - hit.At < TimeSpan.FromMinutes(30)) return hit.Found;
        var task = flights.GetOrAdd(key, _ => Ask(s, q, key, offset));
        try { return await task.WaitAsync(ct); }
        finally { if (task.IsCompleted) flights.TryRemove(key, out _); }
    }

    async Task<List<Remixes.Track>> Ask(UserSession s, string q, string key, int offset = 0)
    {
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Post, s.Services.FileMoverUrl.TrimEnd('/') + "/find-tracks")
            { Content = new StringContent(new JsonObject { ["q"] = q, ["offset"] = offset }.ToJsonString(), System.Text.Encoding.UTF8, "application/json") };
            req.Headers.TryAddWithoutValidation("X-Api-Key", s.Services.FileMoverKey);
            using var res = await hf.CreateClient("downloads").SendAsync(req);
            if (!res.IsSuccessStatusCode) { log.LogInformation("Remixes: find-tracks answered {Code}", (int)res.StatusCode); return []; }
            var found = Remixes.Parse(JsonNode.Parse(await res.Content.ReadAsStringAsync()), q);
            cache[key] = (DateTime.UtcNow, found);
            if (cache.Count > 400) foreach (var old in cache.Where(c => DateTime.UtcNow - c.Value.At > TimeSpan.FromMinutes(30)).Select(c => c.Key).ToList()) cache.TryRemove(old, out _);
            return found;
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException) { return []; }
        finally { flights.TryRemove(key, out _); }
    }

    public static void Map(WebApplication app) =>
        app.MapGet("/api/remixes", async (HttpContext ctx, string? q, int? offset, SessionStore store, JellyfinClient jf, RemixSearch rs) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } s) return Results.Unauthorized();
            var query = q ?? "";
            // the next page as the phone's list is scrolled: SoundCloud's own order, nothing left out
            if (offset is > 0 and var off)
            {
                var page = await rs.Page(s, query, off, ctx.RequestAborted);
                return Results.Ok(new { asked = Remixes.AskedFor(query), more = page.Count > 0, remixes = page.Select(t => new { title = t.Title, artist = t.Artist, url = t.Url, artUrl = t.ArtUrl, durationMs = t.DurationMs, genre = t.Genre }) });
            }
            // every SoundCloud match, remixes first (owner, 10 Dec: "I search fancy and get all of that"); only the remixes when one is asked for
            var all = await rs.Search(s, query, ctx.RequestAborted);
            var shown = (Remixes.AskedFor(query) ? Remixes.Shown(all, query) : [.. all.OrderBy(t => Remixes.IsRemix(t.Title) ? 0 : 1)]).ToList();
            return Results.Ok(new { asked = Remixes.AskedFor(query), more = all.Count > 0, remixes = shown.Select(t => new { title = t.Title, artist = t.Artist, url = t.Url, artUrl = t.ArtUrl, durationMs = t.DurationMs, genre = t.Genre }) });
        });
}
