using System.Collections.Concurrent;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>
/// Talks to the remix helper on frank (tools/remix, the flacie-remix container on 172.17.0.1:8093, FLACIE_REMIX_URL to move it): POST /remix
/// {path, style, preview} starts a job, GET /remix/{id} says how it is getting on, GET /remix/{id}/audio is a preview's 10 s. The key is the file
/// mover's (the helper reads the same key file as flacie-ytdl).
/// </summary>
public sealed class RemixClient(HttpClient http, string baseUrl)
{
    string Url(string path) => baseUrl.TrimEnd('/') + path;

    public async Task<RemixStart> StartAsync(string key, string path, string style, bool preview, CancellationToken ct = default)
    {
        using var req = new HttpRequestMessage(HttpMethod.Post, Url("/remix")) // a plain string body so it carries Content-Length: the helper reads exactly that many bytes, and a streamed body reached it empty
        { Content = new StringContent(System.Text.Json.JsonSerializer.Serialize(new { path, style, preview }), System.Text.Encoding.UTF8, "application/json") };
        req.Headers.TryAddWithoutValidation("X-Api-Key", key);
        try
        {
            using var res = await http.SendAsync(req, ct);
            var o = JsonNode.Parse(await res.Content.ReadAsStringAsync(ct)) as JsonObject;
            if (!res.IsSuccessStatusCode) return new(null, o?["error"]?.ToString() ?? "The remix studio said no.", (int)res.StatusCode);
            return o?["id"]?.ToString() is { Length: > 0 } id ? new(id) : new(null, "The remix studio gave no job.", 502);
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException)
        { return new(null, "The remix studio isn't running on this server.", 503); }
    }

    public async Task<RemixState?> StatusAsync(string key, string id, CancellationToken ct = default)
    {
        using var req = new HttpRequestMessage(HttpMethod.Get, Url("/remix/" + Uri.EscapeDataString(id)));
        req.Headers.TryAddWithoutValidation("X-Api-Key", key);
        try
        {
            using var res = await http.SendAsync(req, ct);
            if (!res.IsSuccessStatusCode) return null;
            return Parse(await res.Content.ReadAsStringAsync(ct));
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException) { return null; }
    }

    /// <summary>The helper's job answer as a <see cref="RemixState"/> (null when it isn't one).</summary>
    public static RemixState? Parse(string json)
    {
        if (JsonNode.Parse(json) is not JsonObject o || o["state"]?.ToString() is not { Length: > 0 } state) return null;
        double? D(string k) => o[k] is JsonValue v && v.TryGetValue<double>(out var d) ? d : null;
        return new(state, o["stage"]?.ToString() ?? "", (int)(D("percent") ?? 0), o["path"]?.ToString(), o["title"]?.ToString(), o["error"]?.ToString(), D("lufs"), D("truePeak"));
    }

    public async Task<byte[]?> PreviewAsync(string key, string id, CancellationToken ct = default)
    {
        using var req = new HttpRequestMessage(HttpMethod.Get, Url("/remix/" + Uri.EscapeDataString(id) + "/audio"));
        req.Headers.TryAddWithoutValidation("X-Api-Key", key);
        try
        {
            using var res = await http.SendAsync(req, ct);
            return res.IsSuccessStatusCode ? await res.Content.ReadAsByteArrayAsync(ct) : null;
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException) { return null; }
    }
}

/// <summary>
/// The remix studio for FLACie Web and the phone (docs/PLAN-2026-12-10-remix-studio.md): a made version runs as a job in Downloads ("Remix") and,
/// once made, plays at once from the file mover and is scanned into Jellyfin like a download; a preview is followed by its id. Only songs of the
/// caller's own library are sent, by their path on the music disk (never a path the caller typed that no song of theirs has).
/// </summary>
public sealed class RemixService(IHttpClientFactory hf, IConfiguration conf, DownloadManager downloads, LibraryCleanupRun paths, ILogger<RemixService> log, HelperWatch? watch = null) : IRemix
{
    sealed record Job(string UserId, string HelperId, bool Preview, string Style);
    readonly ConcurrentDictionary<string, Job> jobs = new();

    string BaseUrl => Address(conf) ?? "";
    /// <summary>Where the helper is, or null when it is turned off.</summary>
    public static string? Address(IConfiguration conf) => conf["FLACIE_REMIX_URL"] is { Length: > 0 } u ? u == "off" ? null : u : "http://172.17.0.1:8093";
    string? Key(UserSession s) => conf["FLACIE_REMIX_KEY"] is { Length: > 0 } k ? k : s.Services.FileMoverKey is { Length: > 0 } f ? f : null;
    RemixClient Client => new(hf.CreateClient("downloads"), BaseUrl);

    public bool Ready(UserSession s) => downloads.Allowed && Address(conf) is not null && Key(s) is not null && watch is not { Remix: false };

    public string? PathOf(Track t) => paths.MoverPath(t);

    public bool CanMake(UserSession s, Track song) => Ready(s) && !RemixStyles.IsMade(song) && PathOf(song) is not null;

    /// <summary>The caller's library song at this music-disk path, or null (a path no song of theirs has is refused like a bad one).</summary>
    public Track? SongAt(UserSession s, string path) =>
        RemixStyles.PathRefusal(path) is null ? s.Library.Songs.FirstOrDefault(t => PathOf(t) == path) : null;

    /// <summary>The caller's song by its Jellyfin item id (32 hex letters), as the phone knows it; null for anything else.</summary>
    public Track? SongByItem(UserSession s, string? item) =>
        item is { Length: 32 } && item.All(char.IsAsciiHexDigit)
            ? s.Library.Songs.FirstOrDefault(t => string.Equals(Matching.JellyfinIdIn(t.Path), item, StringComparison.OrdinalIgnoreCase)) : null;

    public async Task<RemixStart> StartAsync(UserSession s, Track song, string style, bool preview, CancellationToken ct = default)
    {
        if (RemixStyles.Find(style) is not { } st) return new(null, "There's no such style.", 400);
        if (!Ready(s) || Key(s) is not { } key) return new(null, "Making versions isn't set up on this server.", 409);
        if (RemixStyles.IsMade(song)) return new(null, "That's a version FLACie made already.", 400);
        if (PathOf(song) is not { } path || RemixStyles.PathRefusal(path) is not null) return new(null, "That song isn't a file in the library.", 404);
        var r = await Client.StartAsync(key, path, style, preview, ct);
        if (r.Id is null) return r;
        if (preview)
        {
            var id = Guid.NewGuid().ToString("N");
            jobs[id] = new(s.Id, r.Id, true, style);
            Trim();
            return new(id);
        }
        var name = $"{song.Title} ({st.Name})";
        var job = downloads.StartRemix(s, $"{name} · {song.Artist}", song.ArtKey, on => Follow(s, song, st, key, r.Id, on));
        jobs[job.Id] = new(s.Id, r.Id, false, style);
        Trim();
        return new(job.Id);
    }

    /// <summary>Follows a made version on the helper until it is done, telling Downloads how it goes; then it plays from the file mover at once.</summary>
    async Task Follow(UserSession s, Track song, RemixStyle st, string key, string helperId, Action<DownloadStatus> on)
    {
        var client = Client; var misses = 0; var started = DateTime.UtcNow;
        while (DateTime.UtcNow - started < TimeSpan.FromHours(3))
        {
            var state = await client.StatusAsync(key, helperId);
            if (state is null) { if (++misses > 30) { on(new(DownloadStage.Failed, "Couldn't make this version: the remix studio stopped answering", "remix")); return; } }
            else if (state.Failed) { log.LogInformation("Remix {Style} of {Title} failed: {Error}", st.Id, song.Title, state.Error); on(new(DownloadStage.Failed, "Couldn't make this version", "remix")); return; }
            else if (state.Done && state.Path is { Length: > 0 } rel)
            {
                var title = state.Title is { Length: > 0 } t ? t : $"{song.Title} (FLACie {st.Name})";
                var tracks = s.Services.FileMoverUrl is { Length: > 0 } fm
                    ? new[] { new Track($"{fm.TrimEnd('/')}/file?path={Uri.EscapeDataString(rel)}", title, song.Artist, song.Album, song.AlbumArtist, 0, 0,
                        (long)(song.DurationMs / Tempo(st.Id)), song.Year, song.ArtKey, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), TrackSource.Cloud) }
                    : null;
                on(new(DownloadStage.Done, $"“{title}” is ready to play", "remix", tracks));
                return;
            }
            else { misses = 0; on(new(DownloadStage.Downloading, "Making " + st.Name.ToLowerInvariant() + ": " + state.Words, "remix")); }
            await Task.Delay(TimeSpan.FromSeconds(2));
        }
        on(new(DownloadStage.Failed, "Couldn't make this version: it took too long", "remix"));
    }

    static double Tempo(string style) => style switch { "slowed" or "deeper" => 0.85, "sped" => 1.25, _ => 1.0 };

    public async Task<RemixState?> StatusAsync(UserSession s, string id, CancellationToken ct = default)
    {
        if (!jobs.TryGetValue(id, out var j) || j.UserId != s.Id || Key(s) is not { } key) return null;
        return await Client.StatusAsync(key, j.HelperId, ct);
    }

    /// <summary>A preview's 10 s (FLAC), only for the person who asked for it.</summary>
    public async Task<byte[]?> PreviewAsync(UserSession s, string id, CancellationToken ct = default)
    {
        if (!jobs.TryGetValue(id, out var j) || j.UserId != s.Id || !j.Preview || Key(s) is not { } key) return null;
        return await Client.PreviewAsync(key, j.HelperId, ct);
    }

    void Trim()
    {
        if (jobs.Count <= 2000) return;
        foreach (var k in jobs.Keys.Take(jobs.Count - 1500)) jobs.TryRemove(k, out _);
    }
}

/// <summary>
/// The remix studio's API, for the phone (the web's song menu calls <see cref="RemixService"/> directly): signed-in callers only (browser or the
/// phone's Jellyfin token), songs of their own library only.
///   GET  /api/remix/styles                     -> [{id, name, about}]
///   POST /api/remix {path, style, preview?}    -> {id}; path is the song's path on the music disk (as /api/download answers it)
///   GET  /api/remix/{id}                       -> {state, stage, percent, words, title?, done, failed}
///   GET  /api/remix/{id}/preview               -> the preview's 10 s, audio/flac
/// </summary>
public static class RemixEndpoints
{
    public static void MapRemix(this WebApplication app)
    {
        app.MapGet("/api/remix/styles", async (HttpContext ctx, SessionStore store, JellyfinClient jf, RemixService remix) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } s) return Results.Unauthorized();
            return Results.Json(new { ready = remix.Ready(s), styles = RemixStyles.All.Select(x => new { id = x.Id, name = x.Name, about = x.About }) });
        });

        app.MapPost("/api/remix", async (HttpContext ctx, SessionStore store, JellyfinClient jf, RemixService remix) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } s) return Results.Unauthorized();
            const int MaxBody = 8 * 1024;
            if (ctx.Request.ContentLength is > MaxBody) return Results.Json(new { error = "That request is too big." }, statusCode: 413);
            JsonObject? body;
            try { body = await JsonNode.ParseAsync(ctx.Request.Body) as JsonObject; }
            catch (System.Text.Json.JsonException) { body = null; }
            if (body is null) return Results.BadRequest(new { error = "Send a JSON object." });
            var path = body["path"] is JsonValue pv && pv.TryGetValue<string>(out var p) ? p : null;
            // the phone names the song by its Jellyfin item instead (it has no file path on the server)
            var item = body["item"] is JsonValue iv && iv.TryGetValue<string>(out var it) ? it : null;
            if (path is null && remix.SongByItem(s, item) is { } byItem) path = remix.PathOf(byItem);
            var style = body["style"] is JsonValue sv && sv.TryGetValue<string>(out var st) ? st : null;
            var preview = body["preview"] is JsonValue bv && bv.TryGetValue<bool>(out var b) && b;
            if (RemixStyles.PathRefusal(path) is { } why) return Results.BadRequest(new { error = why });
            if (RemixStyles.Find(style) is null) return Results.BadRequest(new { error = "There's no such style." });
            if (!remix.Ready(s)) return Results.Json(new { error = "Making versions isn't set up on this server." }, statusCode: 409);
            if (remix.SongAt(s, path!) is not { } song) return Results.NotFound(new { error = "That song isn't in your library." });
            var r = await remix.StartAsync(s, song, style!, preview, ctx.RequestAborted);
            return r.Id is { } id ? Results.Json(new { id }) : Results.Json(new { error = r.Error }, statusCode: r.Code);
        }).DisableAntiforgery();

        app.MapGet("/api/remix/{id}", async (HttpContext ctx, string id, SessionStore store, JellyfinClient jf, RemixService remix) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } s) return Results.Unauthorized();
            if (id.Length is 0 or > 64) return Results.NotFound();
            if (await remix.StatusAsync(s, id, ctx.RequestAborted) is not { } st) return Results.NotFound();
            return Results.Json(new { state = st.State, stage = st.Stage, percent = st.Percent, words = st.Words, title = st.Title, done = st.Done, failed = st.Failed });
        });

        app.MapGet("/api/remix/{id}/preview", async (HttpContext ctx, string id, SessionStore store, JellyfinClient jf, RemixService remix) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } s) return Results.Unauthorized();
            if (id.Length is 0 or > 64) return Results.NotFound();
            return await remix.PreviewAsync(s, id, ctx.RequestAborted) is { } bytes ? Results.File(bytes, "audio/flac") : Results.NotFound();
        });
    }
}
