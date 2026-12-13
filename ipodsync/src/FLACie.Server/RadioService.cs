using System.Collections.Concurrent;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>
/// Radio (owner, 12 Dec, queue 0s). Live stations come from radio-browser.info (free, no key; FLACIE_RADIO_DIRECTORY points elsewhere, as the
/// tests' stand-in) and play through this server; themed stations are made from the playlists found for a search (Spotify, Deezer, SoundCloud),
/// or from the library where no outside lists are found. Answers are kept a while: the directory is a volunteer service, asked gently.
/// </summary>
public sealed class RadioService(IHttpClientFactory hf, IConfiguration conf, ILogger<RadioService> log) : IRadio
{
    readonly ConcurrentDictionary<string, (DateTime At, IReadOnlyList<LiveRadio.Station> List)> live = new();
    readonly ConcurrentDictionary<string, LiveRadio.Station> known = new();
    readonly ConcurrentDictionary<string, (DateTime At, Task<IReadOnlyList<RadioStations.Station>> T)> themed = new();
    string Directory => (conf["FLACIE_RADIO_DIRECTORY"] is { Length: > 0 } d ? d : "https://all.api.radio-browser.info").TrimEnd('/');

    public async Task<IReadOnlyList<LiveRadio.Station>> Live(string? country, string? tag, string? name, CancellationToken ct)
    {
        var key = $"{country}|{tag}|{name}".ToLowerInvariant();
        if (live.TryGetValue(key, out var c) && DateTime.UtcNow - c.At < TimeSpan.FromHours(1)) return c.List;
        try
        {
            var http = hf.CreateClient("radio");
            var found = LiveRadio.Parse(await http.GetStringAsync(Directory + LiveRadio.SearchPath(country, tag, name), ct));
            // too few near you for a genre: the same search the world over, the near ones still first
            if (country is { Length: > 0 } && found.Count < 12 && (tag is { Length: > 0 } || name is { Length: > 0 }))
                found = [.. found, .. LiveRadio.Parse(await http.GetStringAsync(Directory + LiveRadio.SearchPath(null, tag, name, limit: 80), ct)).Where(x => found.All(f => f.Id != x.Id))];
            var list = LiveRadio.Order(found, country);
            foreach (var st in list) known[st.Id] = st;
            live[key] = (DateTime.UtcNow, list);
            return list;
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException)
        {
            log.LogInformation("Radio: the station directory did not answer ({Msg})", e.Message);
            return c.List ?? [];
        }
    }

    public LiveRadio.Station? Known(string id) => known.GetValueOrDefault(id);

    public Task<IReadOnlyList<RadioStations.Station>> Themed(UserSession s, Library lib, string query, CancellationToken ct)
    {
        var key = string.Join(' ', SearchRank.Words(query));
        if (key.Length == 0) return Task.FromResult<IReadOnlyList<RadioStations.Station>>([]);
        if (themed.TryGetValue(key, out var c) && DateTime.UtcNow - c.At < TimeSpan.FromHours(6) && !c.T.IsFaulted) return c.T;
        var t = Build(s, lib, query);
        themed[key] = (DateTime.UtcNow, t);
        return t;
    }

    async Task<IReadOnlyList<RadioStations.Station>> Build(UserSession s, Library lib, string query)
    {
        var res = new List<RadioStations.Station>();
        if (AppHost.WebPlaylists is { } w)
        {
            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(40));
            try
            {
                var lists = (await w.ForSearchAsync(s, query, cts.Token)).Where(l => l.Source != "own").Take(12).ToList();
                // the songs of each list (a list found by name has none yet), three at a time
                using var gate = new SemaphoreSlim(3);
                var filled = await Task.WhenAll(lists.Select(async l =>
                {
                    if (l.Tracks.Count > 0) return l;
                    await gate.WaitAsync(cts.Token);
                    try { return await w.FillAsync(s, l, cts.Token); } catch (Exception) { return l; } finally { gate.Release(); }
                }));
                res.AddRange(RadioStations.For(query, filled, (t, a) => lib.Find(t, a) is not null));
            }
            catch (Exception e) when (e is OperationCanceledException or HttpRequestException) { log.LogInformation("Radio: lists for {Q} took too long", query); }
        }
        if (res.Count == 0 && RadioStations.FromLibrary(query, lib.Songs) is { } mine) res.Add(mine);
        return res;
    }

    /// <summary>GET /api/radio/live?country&amp;tag&amp;q (the stations, for the phone); GET /api/radio/live/{id} (a station's sound, through this server).</summary>
    public static void Map(WebApplication app)
    {
        app.MapGet("/api/radio/live", async (HttpContext ctx, string? country, string? tag, string? q, SessionStore store, JellyfinClient jf, RadioService radio) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is null) return Results.Unauthorized();
            var list = await radio.Live(country, tag, q, ctx.RequestAborted);
            return Results.Json(list.Take(100).Select(x => new { id = x.Id, name = x.Name, url = x.Url, favicon = x.Favicon, tags = x.Tags, country = x.Country, countryCode = x.CountryCode, language = x.Language, quality = x.Quality }));
        });
        // the themed stations for a search, for the phone (it plays the library's songs from its own copy and streams the rest)
        app.MapGet("/api/radio/stations", async (HttpContext ctx, string? q, SessionStore store, JellyfinClient jf, RadioService radio) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } s) return Results.Unauthorized();
            var list = await radio.Themed(s, s.Library, q ?? "", ctx.RequestAborted);
            return Results.Json(list.Select(x => new { id = x.Id, name = x.Name, lists = x.Lists, songs = x.Songs.Take(300).Select(w => new { title = w.Title, artist = w.Artist, durationMs = w.DurationMs }) }));
        });
        app.MapGet("/api/radio/live/{id}", async (HttpContext ctx, string id, SessionStore store, JellyfinClient jf, RadioService radio, IHttpClientFactory hf, ILogger<RadioService> log) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is null) { ctx.Response.StatusCode = 401; return; }
            // only an address the directory gave: this is never a way to fetch any page through the server
            if (radio.Known(id) is not { } st) { ctx.Response.StatusCode = 404; return; }
            try
            {
                using var req = new HttpRequestMessage(HttpMethod.Get, st.Url);
                using var up = await hf.CreateClient("radiostream").SendAsync(req, HttpCompletionOption.ResponseHeadersRead, ctx.RequestAborted);
                if (!up.IsSuccessStatusCode) { ctx.Response.StatusCode = 502; return; }
                ctx.Response.ContentType = up.Content.Headers.ContentType?.MediaType is { } mt && mt.StartsWith("audio", StringComparison.OrdinalIgnoreCase) ? mt
                    : st.Codec.Contains("AAC", StringComparison.OrdinalIgnoreCase) ? "audio/aac" : st.Codec.Contains("OGG", StringComparison.OrdinalIgnoreCase) ? "audio/ogg" : "audio/mpeg";
                ctx.Response.Headers.CacheControl = "no-store";
                await using var body = await up.Content.ReadAsStreamAsync(ctx.RequestAborted);
                await body.CopyToAsync(ctx.Response.Body, 16 * 1024, ctx.RequestAborted);
            }
            catch (OperationCanceledException) { }
            catch (HttpRequestException e) { log.LogInformation("Radio: {Name} did not play ({Msg})", st.Name, e.Message); if (!ctx.Response.HasStarted) ctx.Response.StatusCode = 502; }
        });
    }
}
