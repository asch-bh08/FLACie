using FLACie.Core;

namespace FLACie.Server;

/// <summary>
/// GET /api/recommend/next?session=[path],[path],…&amp;n=10: what to play after the songs played so far (the last one is playing now).
/// GET /api/recommend/mixes: today's For You mixes, the very ones the web shows (4j9).
/// GET /api/recommend/home: the shelves the web Home shows, for the phone. Both are worked out from the account's listening log, its
/// library and the songs' vibes; the online related list is used only as far as it is already cached, so neither ever waits on it.
/// </summary>
public static class RecommendEndpoints
{
    public static void MapRecommend(this WebApplication app)
    {
        app.MapGet("/api/recommend/next", async (HttpContext ctx, string? session, int? n, SessionStore store, JellyfinClient jf, ListenLogStore log, VibeIndex vibes, RelatedCache related) =>
            RecommendApi.Next(RecommendApi.InputsOf(await ApiEndpoints.CallerAsync(ctx, store, jf), log, vibes, related), session ?? "", n ?? 10, DateTime.UtcNow, Environment.TickCount64));

        app.MapGet("/api/recommend/home", async (HttpContext ctx, SessionStore store, JellyfinClient jf, ListenLogStore log, VibeIndex vibes, RelatedCache related) =>
            RecommendApi.Home(RecommendApi.InputsOf(await ApiEndpoints.CallerAsync(ctx, store, jf), log, vibes, related), DateTime.UtcNow, ctx));

        app.MapGet("/api/recommend/mixes", async (HttpContext ctx, SessionStore store, JellyfinClient jf, ListenLogStore log, VibeIndex vibes, RelatedCache related) =>
            await ApiEndpoints.CallerAsync(ctx, store, jf) is { } s ? RecommendApi.Mixes(s, s.Library, log.Exists(s) ? log.Read(s) : null, vibes.Of, t => related.Peek(t.Artist, t.Title), DateTime.UtcNow, ctx) : Results.Unauthorized());

        app.MapGet("/api/recommend/playlist", async (HttpContext ctx, string? id, int? n, int? skip, SessionStore store, JellyfinClient jf, VibeIndex vibes) =>
            PlaylistRecsApi.Get(await ApiEndpoints.CallerAsync(ctx, store, jf), id, n, skip, vibes.Of));
    }
}

/// <summary>The bodies of /api/recommend, kept apart from the web plumbing.</summary>
public static class RecommendApi
{
    /// <summary>Everything a recommendation is worked out from. [Events] is null while the account has no listening log yet.</summary>
    public sealed record Inputs(Library Lib, IReadOnlyList<PlayedEntry> History, IReadOnlyList<PlaylistEntry> Favourites, IReadOnlyList<Playlist> Playlists,
        IReadOnlyList<JfPlay> Jellyfin, IReadOnlyList<ListenEvent>? Events, Func<Track, Vibe?> Vibe, RelatedCache Related)
    {
        /// <summary>The account's profile as it was read (its favourites, playlists and history change it); null: not known, so nothing is kept.</summary>
        public int? As { get; init; }
    }

    public static Inputs? InputsOf(UserSession? s, ListenLogStore log, VibeIndex vibes, RelatedCache related) =>
        s is null ? null : Read(s, s.ProfileRev, log, vibes, related);   // (what it stands for is read first: a change in between makes it old, never new)
    static Inputs Read(UserSession s, int rev, ListenLogStore log, VibeIndex vibes, RelatedCache related) => new(s.Library, s.History, s.Favorites, s.Playlists, s.PlayStats, log.Exists(s) ? log.Read(s) : null, vibes.Of, related) { As = rev };

    public static IResult Next(Inputs? i, string session, int n, DateTime utcNow, long seed)
    {
        if (i is null) return Results.Unauthorized();
        var picks = Picks(i, session.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries), n, utcNow, seed);
        return Results.Ok(new { picks = picks.Select(p => p.Track is { } t ? Song(t, false, p.Why) : Song(p.New!, p.Why)) });
    }

    /// <summary>What to play after the songs at these paths (the last is playing now). The web player asks this directly, with no HTTP in between.</summary>
    public static List<Pick> Picks(Inputs i, IReadOnlyList<string> session, int n, DateTime utcNow, long seed)
    {
        var played = session.Select(i.Lib.ByPath).OfType<Track>().ToList();
        var related = played.Count > 0 ? i.Related.Peek(played[^1].Artist, played[^1].Title) : [];
        var taste = HomeBuilder.Taste(i.Lib, i.History, i.Favourites, i.Playlists, utcNow, i.Jellyfin, null, i.Events);
        return Engine.Next(i.Lib, taste, i.Vibe, played, related.ToList(), utcNow, new EngineOptions(Take: Math.Clamp(n, 1, 50), Seed: seed, NewShare: NewShare.Next(i.Events)));
    }

    /// <summary>[ctx]: who asked, so it is sent packed (60 KB, each time the phone's Home is made).</summary>
    public static IResult Home(Inputs? i, DateTime utcNow, HttpContext? ctx = null)
    {
        if (i is null) return Results.Unauthorized();
        var shelves = Shelves(i, utcNow);
        var answer = new
        {
            shelves = shelves.Select(s => new
            {
                id = s.Id, title = s.Title, subtitle = s.Subtitle, rotates = s.Rotates,
                tracks = s.Tracks.Select(t => Song(t, false, null)).Concat(s.New.Select(n => Song(n, null))),
                albums = s.Albums.Select(a => new { name = a.Name, artist = a.Tracks.Count > 0 ? a.Tracks[0].AlbumArtist : "", songs = a.Tracks.Select(t => t.Path) }),
            }),
        };
        return ctx is null ? Results.Ok(answer) : PhoneTable.Answer(ctx, answer);
    }

    /// <summary>Today's For You mixes, as Home and a mix's page on the web have them (the same call, so the same answer all day).</summary>
    public static IResult Mixes(UserSession s, Library lib, IReadOnlyList<ListenEvent>? events, Func<Track, Vibe?> vibe, Func<Track, IReadOnlyList<CatalogSong>> related, DateTime utcNow, HttpContext? ctx = null)
    {
        var answer = new { mixes = ForYouMixes.For(s, lib, utcNow, events, vibe, related).Select(m => new { id = m.Id, title = m.Title, subtitle = m.Subtitle, tracks = m.Tracks.Select(t => new { path = t.Path, title = t.Title, artist = t.Artist }) }) };
        return ctx is null ? Results.Ok(answer) : PhoneTable.Answer(ctx, answer);
    }

    sealed record Made(object Key, List<(string Artist, string Title, IReadOnlyList<CatalogSong> Songs)> Asked, List<Shelf> Shelves);
    static readonly System.Runtime.CompilerServices.ConditionalWeakTable<Library, Made> made = new();
    /// <summary>Home's shelves, kept while nothing they come from has changed (4i2, 24 Dec): the hour, the library, a play, a heart, a playlist, Jellyfin's counts, or what
    /// is known to go with the songs played last. The phone asks for them each time its Home is made, and each time they were worked out from every song.</summary>
    public static List<Shelf> Shelves(Inputs i, DateTime utcNow)
    {
        var key = (HomeBuilder.Slot(utcNow), i.As, i.Jellyfin, i.History.Count, i.History.FirstOrDefault()?.At, i.Events?.Count, i.Events is { Count: > 0 } ev ? ev[^1].Id : null);
        if (i.As is not null && made.TryGetValue(i.Lib, out var had) && had.Key.Equals(key) && had.Asked.All(a => i.Related.Peek(a.Artist, a.Title) is var now && (ReferenceEquals(now, a.Songs) || now.Count + a.Songs.Count == 0))) return had.Shelves;
        var asked = new List<(string, string, IReadOnlyList<CatalogSong>)>();
        var shelves = HomeBuilder.Build(i.Lib, i.History, i.Favourites, i.Playlists, utcNow, i.Jellyfin, null, i.Events, i.Vibe, t => { var songs = i.Related.Peek(t.Artist, t.Title); asked.Add((t.Artist, t.Title, songs)); return songs; });
        if (i.As is not null) made.AddOrUpdate(i.Lib, new Made(key, asked, shelves));
        return shelves;
    }

    static object Song(Track t, bool isNew, string? why) => new { path = (string?)t.Path, title = t.Title, artist = t.Artist, album = t.Album, durationMs = t.DurationMs, isNew, why };
    static object Song(CatalogSong s, string? why) => new { path = (string?)null, title = s.Title, artist = s.Artist, album = s.Album, durationMs = s.DurationMs, isNew = true, why };
}
