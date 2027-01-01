using System.Text.Json.Nodes;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>Hum to search (queue 1b5, docs/hum-design.md): the helper's answer read as the caller's own songs.</summary>
public static class HumMatch
{
    public sealed record Hit(Track Song, int Sure);

    /// <summary>Below this the tune matched too little to be worth showing.</summary>
    public const double Least = 0.45;

    /// <summary>{"songs":[{"path","score"}]} -> the caller's songs, best first, each once; songs they don't have and poor matches left out.</summary>
    public static List<Hit> Read(string json, Func<string, Track?> byPath)
    {
        var hits = new List<Hit>();
        JsonNode? o;
        try { o = JsonNode.Parse(json); } catch (System.Text.Json.JsonException) { return hits; }
        if (o?["songs"] is not JsonArray a) return hits;
        foreach (var n in a)
        {
            if (n?["path"]?.GetValue<string>() is not { } p || n["score"]?.GetValue<double>() is not { } sc || sc < Least) continue;
            if (byPath(p) is { } t && hits.All(h => h.Song.Path != t.Path)) hits.Add(new(t, (int)Math.Round(sc * 100)));
        }
        return hits.OrderByDescending(h => h.Sure).ToList();
    }
}

/// <summary>Talks to the hum helper on frank (tools/hum, the flacie-hum container on 172.17.0.1:8094; FLACIE_HUM_URL moves it, "off" turns it off).
/// The key is the file mover's, as the remix helper's.</summary>
public sealed class HumService(IHttpClientFactory hf, IConfiguration conf, LibraryCleanupRun paths, ILogger<HumService> log, HelperWatch? watch = null) : IHum
{
    string BaseUrl => Address(conf) ?? "";
    /// <summary>Where the helper is, or null when it is turned off.</summary>
    public static string? Address(IConfiguration conf) => conf["FLACIE_HUM_URL"] is { Length: > 0 } u ? u == "off" ? null : u : "http://172.17.0.1:8094";
    string? Key(UserSession s) => conf["FLACIE_REMIX_KEY"] is { Length: > 0 } k ? k : s.Services.FileMoverKey is { Length: > 0 } f ? f : null;

    public bool Ready(UserSession s) => Address(conf) is not null && Key(s) is not null && watch is not { Hum: false };

    /// <summary>The caller's songs whose tune holds the hummed one, best first; null when the helper couldn't be asked.</summary>
    public async Task<List<HumMatch.Hit>?> MatchAsync(UserSession s, byte[] recording, CancellationToken ct)
    {
        if (!Ready(s) || Key(s) is not { } key) return null;
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Post, BaseUrl.TrimEnd('/') + "/match") { Content = new ByteArrayContent(recording) };
            req.Headers.Add("X-Api-Key", key);
            using var soon = CancellationTokenSource.CreateLinkedTokenSource(ct); soon.CancelAfter(TimeSpan.FromSeconds(30));
            using var res = await hf.CreateClient("downloads").SendAsync(req, soon.Token);
            if (!res.IsSuccessStatusCode) return [];
            var byPath = new Dictionary<string, Track>();
            foreach (var t in s.Library.Songs) if (paths.MoverPath(t) is { } p) byPath.TryAdd(p, t);
            return HumMatch.Read(await res.Content.ReadAsStringAsync(soon.Token), p => byPath.GetValueOrDefault(p));
        }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException)
        {
            log.LogInformation("Hum: the helper couldn't be asked ({Why})", e.Message);
            return null;
        }
    }

    public static void Map(WebApplication app)
    {
        // a hum or a sung tune (any format the browser records), matched against the tune of every song (queue 1b5)
        app.MapPost("/api/hum", async (HttpContext ctx, SessionStore store, JellyfinClient jf, HumService hum) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } s) return Results.Unauthorized();
            using var ms = new MemoryStream();
            await ctx.Request.Body.CopyToAsync(ms, ctx.RequestAborted);
            if (ms.Length is 0 or > 4 << 20) return Results.BadRequest();
            if (await hum.MatchAsync(s, ms.ToArray(), ctx.RequestAborted) is not { } hits)
                return Results.Json(new { error = "Hum to search isn't ready on this server." }, statusCode: 409);
            return Results.Json(new { songs = hits.Select(h => new { path = h.Song.Path, title = h.Song.Title, artist = h.Song.Artist, artKey = h.Song.ArtKey, sure = h.Sure }) });
        }).DisableAntiforgery().RateLimited("wave");
    }
}
