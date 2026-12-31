using System.Runtime.CompilerServices;
using System.Text.Json.Nodes;
using FLACie.Core;
using FLACie.Server.Alexa;

namespace FLACie.Server.Dj;

/// <summary>One signed-in person's FLACie for the DJ's request reader: their library, playlists, favourites, plays and downloads (the same download path as Alexa's).</summary>
public sealed class SessionAskUser(UserSession s, SessionAlexaUser alexa, Func<RecommendApi.Inputs?> inputs, Func<Track, Vibe?> vibe, MusicBrainzClient? mb = null, ListenLogStore? listens = null,
    DjPickPopularity? popularity = null, RadioService? radio = null, WebCatalog? catalog = null, LyricsService? lyrics = null) : IDjAskUser
{
    public async Task<Lyrics?> LyricsAsync(Track t, CancellationToken ct) => lyrics is null ? null : await lyrics.GetAsync(t, s.Jellyfin, ct);
    public async Task<IReadOnlyList<(string Artist, string Title)>> SearchOnlineAsync(string words, CancellationToken ct) => catalog is null ? [] : (await catalog.SongsAsync(words, 5, ct)).Select(x => (x.Artist, x.Title)).ToList();
    public string Name => s.DisplayName ?? "";
    public IReadOnlyList<Person> People => FLACie.Core.People.Of(s);
    public OnNow.Spot? Joined => OnNow.Of(s.Id, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
    public void Invite(Person to, OnNow.Spot at) => InviteBook.Shared.Send(s.Id, Name is { Length: > 0 } n ? n : "Someone", to.Id, at.Kind, at.What, at.Name, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
    string Server => StationPlayer.ServerOf(s);
    public string? MakeStation(string name, IReadOnlyList<Track> songs) => StationPlayer.Stations.Made.Make(Server, s.Id, Name, name, songs);
    public bool RemoveStation(string name) => StationPlayer.Stations.Made.Remove(Server, s.Id, name);
    public (string Id, string Name)? LiveStation(string name) => StationAsks.Best(name, StationPlayer.Stations.All(Server, s.Library), d => d.Name, loose: false) is { } d ? (d.Id, d.Name) : null;
    public async Task<(string Id, string Name)?> DabStationAsync(string name, bool loose, CancellationToken ct)
    {
        if (radio is null) return null;
        // their own stations first, then the directory, where they listen most
        List<LiveRadio.Station> mine = [.. radio.SavedFor(s), .. radio.FrequentFor(s, 20)];
        if (StationAsks.Best(name, mine, x => x.Name, loose) is { } own) return (own.Id, LiveRadio.SpokenName(own.Name));
        var country = mine.GroupBy(x => x.CountryCode).OrderByDescending(g => g.Count()).FirstOrDefault()?.Key;
        try { if (StationAsks.Best(name, await radio.Live(country, null, name, ct), x => x.Name, loose) is { } st) return (st.Id, LiveRadio.SpokenName(st.Name)); }
        catch (Exception e) when (e is HttpRequestException or IOException or TaskCanceledException) { }
        return null;
    }
    // F11: Deezer's rank, kept on frank (DjPickPopularity); capped to an int for the ranking
    public int Popularity(Track t) => (int)Math.Min(int.MaxValue, popularity?.Of(t) ?? 0);
    // F26.4: Jellyfin's own play count (every app), by the song's Jellyfin id
    Dictionary<string, int>? jfPlays; IReadOnlyList<JfPlay>? jfPlaysFor;
    public int JellyfinPlays(Track t)
    {
        if (!ReferenceEquals(jfPlaysFor, s.PlayStats)) { jfPlaysFor = s.PlayStats; jfPlays = s.PlayStats.GroupBy(p => p.Id).ToDictionary(g => g.Key, g => g.Max(p => p.Plays)); }
        return t.JellyfinId is { } id && jfPlays!.TryGetValue(id, out var n) ? n : 0;
    }
    public Task LookUpPopularityAsync(IReadOnlyList<Track> songs, CancellationToken ct) => popularity?.LookUpAsync(songs, ct) ?? Task.CompletedTask;

    public UserSession Session => s;
    public string Account => s.Id;
    public bool Ready => alexa.Ready;
    public IReadOnlyList<Track> Songs => alexa.Songs;
    public IReadOnlyList<Playlist> Playlists => alexa.Playlists;
    public Track? Find(string path) => alexa.Find(path);
    public Track? FindSong(string artist, string title) => alexa.FindSong(artist, title);
    public IReadOnlyList<Track> Favourites => s.Favorites.Select(f => s.FindByPath(f.Path) ?? s.Library.Find(f.Title, f.Artist)).OfType<Track>().ToList();

    public IReadOnlyList<Track> MostPlayed(int take)
    {
        // Jellyfin's play counts, and this browser's own history for songs Jellyfin doesn't count
        var plays = new Dictionary<string, int>(StringComparer.Ordinal);
        var byId = s.PlayStats.Where(p => p.Plays > 0).GroupBy(p => p.Id).ToDictionary(g => g.Key, g => g.Max(p => p.Plays));
        foreach (var t in s.Library.Songs) if (t.JellyfinId is { } id && byId.TryGetValue(id, out var n)) plays[t.Path] = n;
        foreach (var h in s.History) if (!plays.ContainsKey(h.Path) || byId.Count == 0) plays[h.Path] = plays.GetValueOrDefault(h.Path) + 1;
        return plays.OrderByDescending(x => x.Value).Select(x => s.FindByPath(x.Key)).OfType<Track>().Take(take).ToList();
    }

    public IReadOnlyList<Track> FrequentlyPlayed(int take)
    {
        var often = PlayCounts.Rank(Listens, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()).Select(e => s.Library.Resolve(e.Path, e.Title, e.Artist)).OfType<Track>().DistinctBy(Matching.MatchKey).Take(take).ToList();
        // too little heard in FLACie yet for a list: the all-time count stands in
        return often.Count >= 5 ? often : often.Concat(MostPlayed(take)).DistinctBy(Matching.MatchKey).Take(take).ToList();
    }

    HashSet<string>? heard; DateTime heardAt;
    public bool Heard(Track t)
    {
        if (heard is null || DateTime.UtcNow - heardAt > TimeSpan.FromMinutes(1))
        {
            var ids = s.PlayStats.Where(p => p.Plays > 0).Select(p => p.Id).ToHashSet();
            heard = s.Library.Songs.Where(x => x.JellyfinId is { } id && ids.Contains(id)).Select(x => x.Path).Concat(s.History.Select(h => h.Path)).ToHashSet(StringComparer.Ordinal);
            heardAt = DateTime.UtcNow;
        }
        return heard.Contains(t.Path);
    }

    public IReadOnlyList<Track> RecommendNext(IReadOnlyList<string> session, int n) =>
        inputs() is { } i ? RecommendApi.Picks(i, session, n, DateTime.UtcNow, Environment.TickCount64).Select(p => p.Track).OfType<Track>().ToList() : [];
    public Vibe? VibeOf(Track t) => vibe(t);
    public Task RateAsync(Track t, int stars) => alexa.RateAsync(t, stars);

    /// <summary>How often they have played it, whether it is a favourite, and what the MusicBrainz cache already holds (never fetched for this).</summary>
    public string About(Track t)
    {
        var lines = new List<string>();
        var plays = MostPlayed(500).ToList().FindIndex(x => x.Path == t.Path);
        lines.Add(plays >= 0 ? $"Among their most played songs (number {plays + 1})" : Heard(t) ? "They have played it before" : "They have never played it before");
        if (s.IsFavorite(t)) lines.Add("It is one of their liked songs");
        try
        {
            if (DjFactsOf.Brainz(t, mb?.Peek(t)) is { } x)
            {
                if (x.ReleaseType.Length > 0) lines.Add("Released as: " + x.ReleaseType);
                if (x.OriginalYear > 0) lines.Add("First released: " + x.OriginalYear);
                if (x.Label.Length > 0) lines.Add("Label: " + x.Label);
            }
        }
        catch (Exception) { }
        return string.Join("\n", lines);
    }
    public Task<AlexaRequested?> RequestDownloadAsync(string words, CancellationToken ct) => alexa.RequestDownloadAsync(words, ct);
    public IReadOnlyList<ListenEvent> Listens => listens?.Read(s) ?? [];
    public void NoteListen(ListenKind kind, Track t) => RetroHost.Listen?.Invoke(s, ListenEvent.Of(kind, t));
    public IReadOnlyList<PhraseAsk> Phrases => listens?.Phrases(s) ?? [];
    public void NotePhrase(PhraseAsk p) => listens?.AddPhrase(s, p);
    public IReadOnlyDictionary<string, string> Chosen => listens?.Chosen(s) ?? new Dictionary<string, string>();
    public void NoteChosen(string title, string song) => listens?.SetChosen(s, title, song);
}

/// <summary>
/// "Talk to the DJ" for the server: the request reader for each signed-in person, the line in the DJ's one voice, and the doors:
/// POST /api/dj/ask { text, current, recent } → the answer (the web and Windows players ask in process), and GET /api/dj/ask/landed?artist=&amp;title= → { path }
/// once a song fetched for a request can be played. Only the recognised words come here, never sound; they are not kept (a short debug log line at most).
/// </summary>
public sealed class DjAskService(DjAskEngine engine, DjService dj, DjClips clips, JellyfinClient jf, DownloadManager downloads, WebCatalog catalog,
    ListenLogStore log, VibeIndex vibes, RelatedCache related, ILogger<DjAskService> logger, MusicBrainzClient? mb = null, DjPickPopularity? popularity = null, RadioService? radio = null, LyricsService? lyrics = null)
{
    readonly ConditionalWeakTable<UserSession, SessionAskUser> users = new();

    public SessionAskUser UserOf(UserSession s)
    {
        lock (users)
        {
            if (users.TryGetValue(s, out var have)) return have;
            var alexa = new SessionAlexaUser(s, jf, downloads, catalog, (_, _, _, _) => { });
            var u = new SessionAskUser(s, alexa, () => RecommendApi.InputsOf(s, log, vibes, related), vibes.Of, mb, log, popularity, radio, catalog, lyrics);
            users.Add(s, u);
            return u;
        }
    }

    public async Task<DjAskAnswer> AskAsync(UserSession s, string text, string? current, IReadOnlyList<string> recent, CancellationToken ct, int? localHour = null, DjSurface? surface = null, DjScene? scene = null)
    {
        if (surface is { } sf) engine.Contexts.For(s.Id).Seen(sf, DateTime.UtcNow);
        var a = await engine.AnswerAsync(UserOf(s), text, current, recent, ct, localHour, scene);
        if (logger.IsEnabled(LogLevel.Debug)) logger.LogDebug("DJ ask: {Intent} ({Words})", a.Intent ?? "none", text.Length > 40 ? text[..40] + "…" : text);
        return Voice(s, a);
    }

    /// <summary>The line in the DJ's voice: a clip in the dashboard's one voice, or the device's voice when the person chose it; otherwise no clip (the player shows a toast).</summary>
    public DjAskAnswer Voice(UserSession s, DjAskAnswer a)
    {
        if (a.Say.Length == 0) return a;
        if (dj.Settings(s).DeviceVoice) return a with { DeviceVoice = true };
        try { return clips.Request(a.Say) is { } id ? a with { Clip = DjClips.UrlOf(id) } : a; } catch (Exception) { return a; }
    }

    public string? Landed(UserSession s, string artist, string title) => DjAskEngine.Landed(UserOf(s), artist, title);

    /// <summary>The answer for a player elsewhere (the phone): with [find], each path also comes with its file, title, artist and album (the album tells a live "Out of Space" from the album one), so a library that keeps
    /// its songs under other paths can find the same ones.</summary>
    public static JsonObject Json(DjAskAnswer a, Func<string, Track?> find)
    {
        var o = Json(a);
        if (a.Paths is { } p) o["songs"] = Songs(p, find);
        if (a.Steps is { } steps)
        {
            var arr = o["steps"]!.AsArray();
            for (var i = 0; i < steps.Count; i++) if (steps[i].Paths is { } sp) arr[i]!["songs"] = Songs(sp, find);
        }
        return o;
    }

    static JsonArray Songs(IReadOnlyList<string> paths, Func<string, Track?> find) =>
        new(paths.Select(x => find(x) is { } t
            ? (JsonNode)new JsonObject { ["path"] = x, ["file"] = t.FilePath ?? "", ["title"] = t.Title, ["artist"] = t.Artist, ["album"] = t.Album }
            : new JsonObject { ["path"] = x }).ToArray());

    /// <summary>One step as JSON: {do, paths?, title?, shuffle?, replace?, playlist?, say?}.</summary>
    public static JsonObject Json(DjAskStep s)
    {
        var o = new JsonObject { ["do"] = s.Do.ToString().ToLowerInvariant() };
        if (s.Paths is { } p) o["paths"] = new JsonArray(p.Select(x => (JsonNode?)JsonValue.Create(x)).ToArray());
        if (s.Title is { } t) o["title"] = t;
        if (s.Shuffle) o["shuffle"] = true;
        if (s.Replace) o["replace"] = true;
        if (s.Playlist is { } pl) o["playlist"] = pl;
        if (s.Say is { } q) o["say"] = q;
        return o;
    }

    public static JsonObject Json(DjAskAnswer a)
    {
        var o = new JsonObject { ["do"] = a.Do.ToString().ToLowerInvariant(), ["say"] = a.Say, ["clip"] = a.Clip, ["deviceVoice"] = a.DeviceVoice, ["intent"] = a.Intent };
        if (a.Paths is { } p) o["paths"] = new JsonArray(p.Select(x => (JsonNode?)JsonValue.Create(x)).ToArray());
        if (a.Title is { } t) o["title"] = t;
        if (a.Shuffle) o["shuffle"] = true;
        if (a.Replace) o["replace"] = true;
        if (a.Wait is { } w) 
        {
            // the playlist it goes into and the shuffle after it too: left out, the phone fetched the song and never added it (4i7)
            var wait = new JsonObject { ["artist"] = w.Artist, ["title"] = w.Title };
            if (w.AddTo is { Length: > 0 } to) wait["addTo"] = to;
            if (w.Shuffle) wait["shuffle"] = true;
            o["wait"] = wait;
        }
        if (a.Steps is { } steps) o["steps"] = new JsonArray(steps.Select(x => (JsonNode)Json(x)).ToArray());
        return o;
    }
}

public static class DjAskEndpoints
{
    const int MaxBody = 16 * 1024;

    public static void AddDjAsk(this IServiceCollection services)
    {
        services.AddSingleton<IDjAskModel, CloudflareAskModel>();
        // one context per person, shared by the ask prompt and the lines between songs
        services.AddSingleton(sp => new DjAskEngine(sp.GetRequiredService<IDjAskModel>(), sp.GetRequiredService<DjContexts>())
        {
            Limits = sp.GetService<RateLimits>(),
            Mode = DjAskEngine.ModeOf(sp.GetRequiredService<IConfiguration>()["FLACIE_DJ_TOOLS"]),
            // the shuffle rules each person told the DJ, kept across restarts
            ShuffleBook = new ShuffleRuleBook(Path.Combine(sp.GetRequiredService<DataPaths>().Root, "dj", "shuffle-rules.json")),
        });
        services.AddSingleton(sp => new DjPickPopularity(sp.GetRequiredService<WebCatalog>(), Path.Combine(sp.GetRequiredService<DataPaths>().Root, "dj", "popularity.json")));
        services.AddSingleton<DjAskService>();
    }

    /// <summary>The songs a player says it played lately, as this library's own paths: the phone keeps its songs under other addresses, so its list told the
    /// picks nothing (24 Dec, 4i7). By path, else by the Jellyfin item in the address; the ones not known here are left out.</summary>
    public static List<string> Known(IEnumerable<string> paths, Func<string, Track?> byPath, Func<string, Track?> byItem) =>
        paths.Select(p => (byPath(p) ?? (Matching.JellyfinIdIn(p) is { } id ? byItem(id) : null))?.Path).OfType<string>().ToList();

    /// <summary>The songs coming up ("queue"), the page open ("page"), "paused" and "hands" (it can move, take out and undo) as a player sends them; every one may be left out (4q8).</summary>
    public static DjScene SceneOf(JsonObject body, Func<IEnumerable<string>, List<string>> known)
    {
        static bool Yes(JsonNode? n) => n is JsonValue v && v.TryGetValue<bool>(out var b) && b;
        var next = body["queue"] is JsonArray q ? known(q.OfType<JsonValue>().Select(v => v.TryGetValue<string>(out var x) ? x : null).OfType<string>().Take(DjScene.Most)) : null;
        return new(next, body["page"] is JsonValue pv && pv.TryGetValue<string>(out var page) ? DjScene.PageOf(page) : null, Yes(body["hands"]), Yes(body["paused"]));
    }

    public static void MapDjAsk(this WebApplication app)
    {
        // the DJ helper (2g5): "how do I ..." -> the line, the page and the button to light; the same answers on the web and the phone. Only
        // FLACie's own help text, nothing about the person, so it needs no sign-in
        app.MapGet("/api/dj/guide", (string? q) => DjGuide.Find(q) is { } g
            ? Results.Json(new { line = g.Line, page = g.Page, spot = g.Spot, label = g.Label, act = g.Act })
            : Results.Json(new { line = DjGuide.Unknown, page = (string?)null, spot = (string?)null, label = (string?)null, act = (string?)null }));
        app.MapPost("/api/dj/ask", async (HttpContext ctx, SessionStore store, JellyfinClient jf, DjAskService ask) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } s) return Results.Unauthorized();
            if (ctx.Request.ContentLength is > MaxBody) return Results.Json(new { error = "That request is too big." }, statusCode: 413);
            JsonObject? body = null;
            try { body = await JsonNode.ParseAsync(ctx.Request.Body, cancellationToken: ctx.RequestAborted) as JsonObject; } catch (System.Text.Json.JsonException) { }
            if (body?["text"] is not JsonValue tv || !tv.TryGetValue<string>(out var text)) return Results.BadRequest(new { error = "Send { text }." });
            var current = body["current"] is JsonValue cv && cv.TryGetValue<string>(out var c) ? c : null;
            // the phone names its song by title and artist (its paths are its own)
            if (current is null && body["currentSong"] is JsonObject cs && cs["title"] is JsonValue ctv && ctv.TryGetValue<string>(out var ct) && cs["artist"] is JsonValue cav && cav.TryGetValue<string>(out var ca))
                current = ask.UserOf(s).FindSong(ca, ct)?.Path;
            var recent = body["recent"] is JsonArray ra ? ra.OfType<JsonValue>().Select(v => v.TryGetValue<string>(out var x) ? x : null).OfType<string>().TakeLast(20).ToList() : [];
            recent = Known(recent, s.FindByPath, s.Library.ByJellyfinId);
            // the search box's mic: words that are not a request are searched for on the phone (one parser, here)
            if (body["search"] is JsonValue sb && sb.TryGetValue<bool>(out var search) && search && DjAskRules.Parse(text) is null)
                return Results.Text("{\"do\":\"search\",\"say\":\"\"}", "application/json");
            int? hour = body["hour"] is JsonValue hv && hv.TryGetValue<int>(out var h) && h is >= 0 and <= 23 ? h : null;
            DjSurface? surface = body["surface"] is JsonValue sv && sv.TryGetValue<string>(out var sn) && Enum.TryParse<DjSurface>(sn, true, out var su) ? su : null;
            var a = await ask.AskAsync(s, text, current, recent, ctx.RequestAborted, hour, surface, SceneOf(body, p => Known(p, s.FindByPath, s.Library.ByJellyfinId)));
            var u = ask.UserOf(s);
            return Results.Text(DjAskService.Json(a, u.Find).ToJsonString(), "application/json");
        }).DisableAntiforgery();

        // the web mic when the browser cannot recognise speech itself (Brave): the page sends its recording, Cloudflare's Whisper writes down what was said
        app.MapPost("/api/dj/hear", async (HttpContext ctx, SessionStore store, JellyfinClient jf, CloudflareVoice voice, RateLimits limits) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } who) return Results.Unauthorized();
            // each recording is a paid speech-to-text call: the same per-account limit a minute as a typed ask (security review, 15 Dec)
            if (!limits.TryTake("dj-ask", RateKey.Of(who.Id), out _)) return Results.Json(new { error = "Give the DJ a moment, then ask again." }, statusCode: 429);
            var seconds = double.TryParse(ctx.Request.Headers["X-Seconds"], System.Globalization.CultureInfo.InvariantCulture, out var sec) ? sec : DjHear.MaxSeconds + 1;
            if (DjHear.Refuse(ctx.Request.ContentLength, seconds) is { } why) return Results.Json(new { error = why }, statusCode: 413);
            using var ms = new MemoryStream();
            await ctx.Request.Body.CopyToAsync(ms, ctx.RequestAborted);
            if (ms.Length > DjHear.MaxBytes) return Results.Json(new { error = "That recording is too big." }, statusCode: 413);
            var text = await voice.TranscribeAsync(ms.ToArray(), ctx.RequestAborted, seconds);
            return text is null ? Results.Json(new { error = "The DJ couldn't hear that just now." }, statusCode: 503) : Results.Json(new { text });
        }).DisableAntiforgery();

        // the shuffle rules this person told the DJ, for the phone's shuffle button (queue item 14; the web's reads them in PlayerState)
        app.MapGet("/api/dj/shuffle-rules", async (HttpContext ctx, SessionStore store, JellyfinClient jf, DjAskEngine engine) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } s) return Results.Unauthorized();
            var r = engine.ShuffleBook.For(s.Id);
            return Results.Json(new { noShuffle = r.NoShuffle, spreadArtists = r.SpreadArtists, favouritesFirst = r.FavouritesFirst });
        });
        app.MapGet("/api/dj/ask/landed",async (HttpContext ctx, string? artist, string? title, SessionStore store, JellyfinClient jf, DjAskService ask) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } s) return Results.Unauthorized();
            if (string.IsNullOrWhiteSpace(artist) || string.IsNullOrWhiteSpace(title)) return Results.BadRequest(new { error = "Send artist and title." });
            return Results.Json(new { path = ask.Landed(s, artist, title) });
        });
    }
}

/// <summary>What the web mic's recordings (/api/dj/hear) may be: a spoken request, not a song.</summary>
public static class DjHear
{
    public const int MaxBytes = 2 * 1024 * 1024;
    public const double MaxSeconds = 20;

    /// <summary>Why a recording of [bytes] lasting [seconds] is turned away, or null when it is fine.</summary>
    public static string? Refuse(long? bytes, double seconds) =>
        bytes is not > 0 ? "Nothing was recorded." : bytes > MaxBytes ? "That recording is too big." : seconds > MaxSeconds ? "That recording is too long." : null;
}
