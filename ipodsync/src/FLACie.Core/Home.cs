namespace FLACie.Core;

/// <summary>One row on the home screen: songs (a "Play" row) or albums. [Rotates] says it changes on a schedule.</summary>
public sealed record Shelf(string Id, string Title, string Subtitle, IReadOnlyList<Track> Tracks, IReadOnlyList<Group> Albums, string? Rotates = null,
    IReadOnlyList<CatalogSong>? NewSongs = null, IReadOnlySet<string>? Strong = null)
{
    /// <summary>What counts as one of the best Quick picks: a share of the top pick's score (as the phone's QuickPicks.STRONG).</summary>
    public const double StrongShare = 0.6;

    /// <summary>The picks for Home's dial (owner, 8 Dec: "…"): the strong ones in the shelf's order, never fewer than <paramref name="atLeast"/> while the shelf has them.</summary>
    public IReadOnlyList<Track> ForDial(int atLeast = 5)
    {
        if (Strong is null) return Tracks;
        var s = Tracks.Where(t => Strong.Contains(Matching.MatchKey(t))).ToList();
        return s.Count >= atLeast || s.Count == Tracks.Count ? s : [.. s, .. Tracks.Where(t => !Strong.Contains(Matching.MatchKey(t))).Take(atLeast - s.Count)];
    }

    /// <summary>The match keys of the picks scoring at least <see cref="StrongShare"/> of the best.</summary>
    public static HashSet<string> StrongOf(IEnumerable<(Track Track, double Score)> scored)
    {
        var l = scored.ToList();
        if (l.Count == 0) return [];
        var best = l.Max(x => x.Score);
        return best <= 0 ? l.Select(x => Matching.MatchKey(x.Track)).ToHashSet() : l.Where(x => x.Score >= best * StrongShare).Select(x => Matching.MatchKey(x.Track)).ToHashSet();
    }

    /// <summary>Songs on the row that are not in the library (Discover), shown after its library songs.</summary>
    public IReadOnlyList<CatalogSong> New => NewSongs ?? [];
}

/// <summary>A song the user played, newest first in the history.</summary>
public sealed record PlayedEntry(string Path, string Title, string Artist, long At);

/// <summary>
/// The home screen the way YouTube Music lays it out: Listen again, Quick picks, mood and genre rows, Albums for you and a Daily Mix that
/// rotates by the hour. Everything is built from the library plus what the account already knows (play history, favourites, playlists), so
/// it costs nothing to compute and needs no service. Randomness is seeded by the time slot, so a shelf is stable within its hour and a new
/// set turns up in the next one. The Android app builds the same shelves (library/Recommend.kt).
/// </summary>
public static class HomeBuilder
{
    public sealed record Mood(string Name, string Subtitle, string[] Genres);

    public static readonly Mood[] Moods =
    [
        new("Relax", "Slow it down", ["ambient", "chill", "lounge", "jazz", "acoustic", "folk", "classical", "soul", "easy", "lo-fi", "lofi", "downtempo", "new age", "bossa", "piano", "instrumental", "singer", "soft"]),
        new("Workout", "Keep moving", ["hip hop", "hip-hop", "rap", "trap", "dance", "electronic", "edm", "house", "techno", "drum", "metal", "punk", "hardcore", "workout", "rock", "hardstyle"]),
        new("Party", "Turn it up", ["dance", "pop", "disco", "funk", "reggaeton", "latin", "house", "club", "r&b", "party", "hip hop", "electro"]),
        new("Feel good", "Good vibes", ["pop", "funk", "soul", "reggae", "disco", "indie", "happy", "summer", "ska"]),
        new("Late night", "After dark", ["r&b", "rnb", "hip hop", "trap", "soul", "chill", "trip", "downtempo", "alternative", "indie"]),
        new("Focus", "Head down", ["instrumental", "classical", "ambient", "post-rock", "electronic", "lo-fi", "lofi", "piano", "study"]),
    ];

    /// <summary>Each mood's songs, in the library's order: worked out once for a library (by its few genres, not song by song) and kept as long as it is.
    /// Home went through every song for every mood each time it opened (3y7).</summary>
    static Dictionary<string, List<Track>> MoodSongs(Library lib) => moodSongs.GetValue(lib, l =>
    {
        var moodsOf = l.Songs.Select(t => t.Genre).Where(g => g.Length > 0).Distinct().ToDictionary(g => g, g => Moods.Where(m => m.Genres.Any(x => g.Contains(x, StringComparison.OrdinalIgnoreCase))).Select(m => m.Name).ToArray());
        var res = Moods.ToDictionary(m => m.Name, _ => new List<Track>());
        foreach (var t in l.Songs) if (t.Genre.Length > 0) foreach (var m in moodsOf[t.Genre]) res[m].Add(t);
        return res;
    });
    static readonly System.Runtime.CompilerServices.ConditionalWeakTable<Library, Dictionary<string, List<Track>>> moodSongs = new();

    public static long Slot(DateTime utc, int hours = 1) => (long)(utc - DateTime.UnixEpoch).TotalHours / Math.Max(1, hours);

    static List<T> Shuffled<T>(IEnumerable<T> items, long seed)
    {
        var r = new Random((int)(seed % int.MaxValue)); var all = items.ToArray(); var place = new int[all.Length];
        for (var i = 0; i < place.Length; i++) place[i] = r.Next();
        Array.Sort(place, all); return [.. all];
    }

    /// <summary>At most [per] songs from any one artist, keeping order, and one version of a song (4j9): the one [plays] says is played, else the song itself.</summary>
    public static List<Track> Spread(IEnumerable<Track> tracks, int per, int take, Func<Track, double>? plays = null, bool onePerAlbum = true) =>
        Spread(SongVersions.Group(tracks).Select(g => SongVersions.Best(g.Songs, plays ?? (_ => 0))), t => t.Artist, t => onePerAlbum ? t.Album : "", take, per, t => t.Title);

    /// <summary>A mix to play through, not a row to look at (4j9: one song an album left some of the hour's Daily Mixes with four songs): spread as a row is, and
    /// where that gives fewer than [enough], with more songs an album, then an artist.</summary>
    public static List<Track> FullMix(IReadOnlyList<Track> tracks, int take, Func<Track, double>? plays = null, int enough = 20)
    {
        var mix = Spread(tracks, 2, take, plays);
        if (mix.Count < enough) mix = Spread(tracks, 2, take, plays, onePerAlbum: false);
        return mix.Count < enough ? Spread(tracks, 4, take, plays, onePerAlbum: false) : mix;
    }

    /// <summary>A recommendation shelf spread out (owner, 11 Dec: 7 of Discover's first 10 were from one album): at most one song per album and
    /// [perArtist] per artist, one version of a song where [title] is given, in the order given (best first), and never the same artist twice in a row while another is waiting.</summary>
    public static List<T> Spread<T>(IEnumerable<T> items, Func<T, string> artist, Func<T, string> album, int take, int perArtist = 2, Func<T, string>? title = null)
    {
        var byArtist = new Dictionary<string, int>(); var albums = new HashSet<string>(); var songs = new SongVersions(); var kept = new List<(T Item, string Artist)>();
        foreach (var x in items)
        {
            var a = Matching.PrimaryArtist(artist(x)); var al = album(x).Trim();
            if (byArtist.GetValueOrDefault(a) >= perArtist) continue;
            if (title is not null && songs.Has(title(x), artist(x))) continue;
            if (al.Length > 0 && !albums.Add(a + "|" + Matching.AlbumNorm(al))) continue;
            if (title is not null) songs.Add(title(x), artist(x));
            byArtist[a] = byArtist.GetValueOrDefault(a) + 1; kept.Add((x, a));
            if (kept.Count >= take * 2) break;
        }
        var res = new List<T>(); var last = "";
        while (kept.Count > 0 && res.Count < take)
        {
            var i = kept.FindIndex(k => k.Artist != last); if (i < 0) i = 0;
            res.Add(kept[i].Item); last = kept[i].Artist; kept.RemoveAt(i);
        }
        return res;
    }

    /// <summary>
    /// Quick picks' order (owner, 12 Dec, queue 0y: lean towards what the person really plays): H a song played a lot lately, O an older song they
    /// know, N one never played. The first screen is two in three H; further along the row it is mostly finds. A kind that has run out hands its
    /// place on (H to O to N, O to H to N, N to O to H), so a new account still gets a full row.
    /// </summary>
    const string QuickOrder = "HHOHHN" + "HHOHHN" + "HNOHNHON";
    /// <summary>A song this person is playing lately enough to lead Quick picks (about two finishes in the last fortnight).</summary>
    public const double HotHeat = 0.4;

    /// <summary>Quick picks from the engine's picks (best first), laid out by <see cref="QuickOrder"/>. Each kind is spread on its own (one song an
    /// album, two an artist), so a never-played song from an album being played can still come (the other songs of albums you play); across the row
    /// an album comes at most twice, an artist three times, and never back to back while another song can go there.</summary>
    static List<Track> QuickPicks(List<Track> all, TasteProfile taste, Func<Track, bool> fresh, int take)
    {
        char Kind(Track t) => fresh(t) ? 'N' : taste.Heat(t) >= HotHeat ? 'H' : 'O';
        var pools = "HON".ToDictionary(k => k, k => Spread(all.Where(t => Kind(t) == k), t => t.Artist, t => t.Album, all.Count));
        var row = new List<Track>(); var perAlbum = new Dictionary<string, int>(); var perArtist = new Dictionary<string, int>();
        string Al(Track t) => Matching.PrimaryArtist(t.Artist) + "|" + Matching.AlbumNorm(t.Album.Trim());
        for (var i = 0; row.Count < take; i++)
        {
            foreach (var l in pools.Values) l.RemoveAll(t => perAlbum.GetValueOrDefault(Al(t)) >= 2 || perArtist.GetValueOrDefault(Matching.PrimaryArtist(t.Artist)) >= 3);
            var want = QuickOrder[i < QuickOrder.Length ? i : 12 + (i - 12) % (QuickOrder.Length - 12)];
            if ((want switch { 'H' => "HON", 'O' => "OHN", _ => "NOH" }).Select(c => pools[c]).FirstOrDefault(l => l.Count > 0) is not { } from) break;
            var last = row.Count > 0 ? Matching.PrimaryArtist(row[^1].Artist) : "";
            var at = from.FindIndex(t => Matching.PrimaryArtist(t.Artist) != last); if (at < 0) at = 0;
            var t = from[at]; from.RemoveAt(at); row.Add(t);
            perAlbum[Al(t)] = perAlbum.GetValueOrDefault(Al(t)) + 1;
            perArtist[Matching.PrimaryArtist(t.Artist)] = perArtist.GetValueOrDefault(Matching.PrimaryArtist(t.Artist)) + 1;
        }
        return row;
    }

    /// <summary>
    /// The songs that go with an artist, by others, best first (4j9: it took only songs with the very genre tag of the artist's first tagged song, so an
    /// artist without a tag, or with a rare one, had no row): any tag of the artist or one of the same scene, artists its listeners play too ([also]) or
    /// that are played near it here ([together]), and songs that sound alike. A little luck, new each day (the phone's is the same number).
    /// </summary>
    public static List<Track> SimilarTo(IReadOnlyList<Track> songs, string lead, long day, IReadOnlySet<string>? also = null, Func<string, string, double>? together = null, Func<Track, Vibe?>? vibe = null)
    {
        var own = songs.Where(t => Matching.PrimaryArtist(t.Artist) == lead).ToList();
        var tags = own.Select(t => t.Genre.Trim().ToLowerInvariant()).Where(g => g.Length > 0).GroupBy(g => g).OrderByDescending(g => g.Count()).ThenBy(g => g.Key, StringComparer.Ordinal).Take(3).Select(g => g.Key).ToList();
        var near = songs.Select(t => t.Genre).Distinct().ToDictionary(g => g, g => tags.Select(x => GenreFamily.Near(x, g)).DefaultIfEmpty(0).Max());
        var felt = vibe is null ? [] : own.Take(12).Select(vibe).OfType<Vibe>().ToList();
        Vibe? sound = felt.Count == 0 ? null : new(felt.Average(x => x.Energy), felt.Average(x => x.Loudness), felt.Average(x => x.Bpm), felt.Average(x => x.Dance));
        var ties = new Dictionary<string, double>(StringComparer.Ordinal);
        double Tie(string a) => ties.TryGetValue(a, out var x) ? x : ties[a] = Math.Max(also?.Contains(a) == true ? 0.9 : 0, Math.Min(1, together?.Invoke(lead, a) ?? 0));
        var found = new List<(Track T, double Fits, string Key)>();
        foreach (var t in songs)
        {
            var a = Matching.PrimaryArtist(t.Artist); if (a == lead || a.Length == 0 || !MadePlaylists.IsMusic(t)) continue;
            var fits = Math.Max(Tie(a), near[t.Genre]);
            if (sound is { } s && vibe!(t) is { } v) { var like = Math.Max(0, 1 - 2.5 * VibeMath.Distance(s, v)); fits = fits > 0 ? fits + 0.2 * like : like >= 0.75 ? 0.6 * like : 0; }
            if (fits > 0) { var key = Matching.MatchKey(t); found.Add((t, fits + 0.5 * ForYouMixes.Noise(key, day, "similar"), key)); }
        }
        return found.OrderByDescending(x => x.Fits).ThenBy(x => x.Key, StringComparer.Ordinal).ThenBy(x => x.T.Path, StringComparer.Ordinal).Select(x => x.T).ToList();
    }

    /// <summary>The moods that have enough songs in this library to be worth a chip.</summary>
    public static List<string> MoodsAvailable(Library lib) => Moods.Where(m => MoodSongs(lib)[m.Name].Count >= 6).Select(m => m.Name).ToList();

    // a mood's songs in the day's order, kept with the library: each opening of Home shuffled thousands of songs to show three covers (4i2, 24 Dec)
    static readonly System.Runtime.CompilerServices.ConditionalWeakTable<Library, System.Collections.Concurrent.ConcurrentDictionary<string, (long Day, List<Track> Songs)>> daily = new();
    static List<Track> OfTheDay(Library lib, string mood, long day)
    {
        var had = daily.GetOrCreateValue(lib);
        if (had.TryGetValue(mood, out var d) && d.Day == day) return d.Songs;
        var songs = Shuffled(MoodSongs(lib)[mood], day * 17 + mood.Length);
        had[mood] = (day, songs); return songs;
    }

    /// <summary>A mood's songs for today, spread across artists.</summary>
    public static List<Track> MoodTracks(Library lib, string mood, DateTime utcNow, int take = 40, IReadOnlyList<ListenEvent>? events = null)
    {
        var m = Moods.FirstOrDefault(x => x.Name == mood);
        var never = NeverPick.Of(events);
        return m is null ? [] : Spread(OfTheDay(lib, m.Name, Slot(utcNow, 24)).Where(t => !never.Contains(Matching.MatchKey(t))), 2, take);
    }

    /// <summary>The lead artists this account plays most (library names), to look their best-known songs up for the Quick picks.</summary>
    public static List<string> TopArtists(Library lib, IReadOnlyList<PlayedEntry> history, IReadOnlyList<PlaylistEntry> favourites, IReadOnlyList<Playlist> playlists, DateTime utcNow, IReadOnlyList<JfPlay>? jellyfin, int n = 24) =>
        new TasteProfile(lib, history, favourites, playlists, utcNow, jellyfin).TopArtists(lib, n);

    /// <summary>
    /// What this account likes. Once it has a listening log ([events] not null) the log alone says what was played and loved: the log was started
    /// from the history and favourites, so counting the history as well would count every old play twice. A favourite counts once, whether the log heard of it or not; Jellyfin's counts are
    /// what other apps add to the log (3w8); the playlists count as before.
    /// </summary>
    public static TasteProfile Taste(Library lib, IReadOnlyList<PlayedEntry> history, IReadOnlyList<PlaylistEntry> favourites, IReadOnlyList<Playlist> playlists, DateTime utcNow,
        IReadOnlyList<JfPlay>? jellyfin, IReadOnlySet<string>? hits, IReadOnlyList<ListenEvent>? events) =>
        events is null ? new TasteProfile(lib, history, favourites, playlists, utcNow, jellyfin, hits)
            : new TasteProfile(lib, [], favourites, playlists, utcNow, jellyfin, hits, events);

    /// <summary>Listen again: every song played, from the history (the last starts) and the listening log (every play, skips too), the last played
    /// first, each song once. Likes and other things done to a song are not plays and are left out.</summary>
    public static List<Track> ListenAgain(Library lib, IReadOnlyList<PlayedEntry> history, IReadOnlyList<ListenEvent> events)
    {
        var plays = history.Select(h => (h.At, h.Path, h.Title, h.Artist))
            .Concat(events.Where(e => e.Kind == ListenKind.Play).Select(e => (e.At, e.Path, e.Title, e.Artist)))
            .OrderByDescending(p => p.At);
        var seen = new HashSet<string>(); var outp = new List<Track>();
        foreach (var p in plays)
            if (lib.Resolve(p.Path, p.Title, p.Artist) is { } t && seen.Add(Matching.MatchKey(t))) outp.Add(t);
        return outp;
    }

    /// <summary>[events] is the account's listening log (null before it has one); [vibe] how each song feels, where known; [related] the songs that go
    /// with a song as far as they are already known (it must answer at once: Home never waits for a lookup).</summary>
    public static List<Shelf> Build(Library lib, IReadOnlyList<PlayedEntry> history, IReadOnlyList<PlaylistEntry> favourites, IReadOnlyList<Playlist> playlists, DateTime utcNow,
        IReadOnlyList<JfPlay>? jellyfin = null, IReadOnlySet<string>? hits = null, IReadOnlyList<ListenEvent>? events = null, Func<Track, Vibe?>? vibe = null,
        Func<Track, IReadOnlyList<CatalogSong>>? related = null)
    {
        var shelves = new List<Shelf>();
        if (lib.Songs.Count == 0) return shelves;
        var slot = Slot(utcNow); var day = Slot(utcNow, 24);

        // "Never pick this song" holds for every shelf that chooses; Listen again only says what was played
        var never = NeverPick.Of(events); bool May(Track t) => never.Count == 0 || !never.Contains(Matching.MatchKey(t));

        // what each song means to this user
        var plays = new Dictionary<string, int>();
        var listen = new List<Track>();
        foreach (var h in history)
        {
            var t = lib.Resolve(h.Path, h.Title, h.Artist); if (t is null) continue;
            var key = Matching.MatchKey(t);
            plays[key] = plays.GetValueOrDefault(key) + 1;
            if (listen.All(x => Matching.MatchKey(x) != key)) listen.Add(t);
        }
        var favKeys = favourites.Select(f => lib.Resolve(f.Path, f.Title, f.Artist)).OfType<Track>().Select(Matching.MatchKey).ToHashSet();
        var listKeys = playlists.SelectMany(p => p.Entries).Select(e => lib.Resolve(e.Path, e.Title, e.Artist)).OfType<Track>().Select(Matching.MatchKey).ToHashSet();
        // Jellyfin's own count counts too: everything played in any app, not only here
        var jfWeight = new Dictionary<string, double>();
        foreach (var p in jellyfin ?? []) if (lib.ByJellyfinId(p.Id) is { } jt) { var k = Matching.MatchKey(jt); jfWeight[k] = jfWeight.GetValueOrDefault(k) + Math.Log(1 + Math.Max(0, p.Plays)) * 1.5 + (p.Favourite ? 3 : 0); }
        double Taste(Track t) { var k = Matching.MatchKey(t); return plays.GetValueOrDefault(k) * 2 + jfWeight.GetValueOrDefault(k) + (favKeys.Contains(k) ? 3 : 0) + (listKeys.Contains(k) ? 1 : 0); }

        // F21: Frequently played comes first: the songs really listened to (PlayCounts, from the listening log)
        if (events is not null)
        {
            var frequent = PlayCounts.Rank(events, new DateTimeOffset(utcNow).ToUnixTimeMilliseconds()).Select(e => lib.Resolve(e.Path, e.Title, e.Artist)).OfType<Track>()
                .Where(May).Where(new SongVersions().Add).Take(20).ToList();   // (one version of a song, the one played most: 4j9)
            if (frequent.Count > 0) shelves.Add(new("frequently-played", "Frequently played", "Songs you keep coming back to", frequent, []));
        }
        // Listen again keeps every played song (F21), lower down: after Daily Mix, as on the phone. The history above holds only the last 200 starts,
        // so the songs further back come from the listening log, which keeps every play (owner, 20 Dec, 3e3: "…")
        if (events is not null) listen = ListenAgain(lib, history, events);
        Shelf? listenAgain = null;
        if (listen.Count > 0) listenAgain = new("listen-again", "Listen again", "Your recent plays", listen.ToList(), []);
        else if (jellyfin is { Count: > 0 })
        {
            // nothing played through FLACie yet: the songs Jellyfin says were played most recently
            var lastPlayed = jellyfin.Where(p => p.LastMs > 0).OrderByDescending(p => p.LastMs).Select(p => lib.ByJellyfinId(p.Id)).OfType<Track>().DistinctBy(Matching.MatchKey).ToList();
            foreach (var t in lastPlayed) listen.Add(t);
            if (lastPlayed.Count > 0) listenAgain = new("listen-again", "Listen again", "Recently played in Jellyfin", lastPlayed, []);
        }

        // Quick picks and Discover come from the engine, worked out as at the start of the hour so they hold still while Home is shown
        var hour = DateTime.UnixEpoch.AddHours(slot);
        var taste = HomeBuilder.Taste(lib, history, favourites, playlists, hour, jellyfin, hits, events);
        // one pass of the engine: the songs this person knows lead Quick picks, the ones never played make Discover. Only what was heard in the
        // last hour waits: the songs played over and over this month were played this morning too (owner, 12 Dec, queue 0y)
        var engine = Engine.Next(lib, taste, vibe ?? (_ => null), [], [], hour, new EngineOptions(Take: 60, NewShare: NewShare.Home(events), Seed: slot, RecentHours: 1))
            .Where(p => p.Track is not null).ToList();
        var scoreOf = new Dictionary<Track, double>(ReferenceEqualityComparer.Instance);
        foreach (var p in engine) scoreOf.TryAdd(p.Track!, p.Score);
        bool Fresh(Track t) => taste.Known(t) == 0 && !taste.Likes(t);
        // one version of a song over Quick picks and Discover together, the one this person knows (4j9: the engine keeps "Song Extended Mix" beside "Song")
        var once = new SongVersions(); var one = engine.Select(p => p.Track!).OrderBy(Fresh).Where(once.Add).ToHashSet<Track>(ReferenceEqualityComparer.Instance);
        var all = engine.Select(p => p.Track!).Where(one.Contains).ToList();
        var picks = QuickPicks(all, taste, Fresh, 20);
        if (picks.Count > 0) shelves.Add(new("quick-picks", "Quick picks", "Chosen for you from what you play, love and add to playlists", picks, [], "Refreshes every hour",
            Strong: Shelf.StrongOf(picks.Select(t => (t, scoreOf.GetValueOrDefault(t))))));
        // Discover: about half songs the library lacks, that go with what was played lately, and the rest library songs never played
        var newSongs = new List<CatalogSong>();
        if (related is not null)
        {
            var seen = new HashSet<string>();
            foreach (var from in listen.Concat(picks).Take(3))
                foreach (var s in related(from))
                    if (lib.Find(s.Title, s.Artist) is null && !taste.Disliked(new Track("", s.Title, s.Artist, s.Album, s.Artist, 0, 0, 0, 0, null, 0, TrackSource.Cloud))
                        && seen.Add(Matching.MatchKey(s.Title, s.Artist))) newSongs.Add(s);
            newSongs = Spread(Shuffled(newSongs, slot), s => s.Artist, s => s.Album, 8, title: s => s.Title);
        }
        var discover = Spread(all.Where(t => Fresh(t) && !picks.Contains(t)), t => t.Artist, t => t.Album, 16 - newSongs.Count, title: t => t.Title);
        if (discover.Count + newSongs.Count >= 6)
            shelves.Add(new("discover", "Discover", newSongs.Count > 0 ? "New to you" : "Not played yet", discover, [], "Refreshes every hour", newSongs));
        // what stands in a row above comes in the rows below only when they would be short without it (4j9: Similar to was mostly songs already on the page)
        var shown = new SongVersions(shelves.SelectMany(s => s.Tracks));

        // the Daily Mix of the hour cycles through the moods, then the genres you own most of
        var genres = lib.Songs.Where(t => t.Genre.Length > 0).GroupBy(t => t.Genre, StringComparer.OrdinalIgnoreCase).OrderByDescending(g => g.Count()).Take(8).ToList();
        var mixes = new List<(string Name, string Sub, List<Track> Tracks)>();
        foreach (var m in Moods) { var l = MoodSongs(lib)[m.Name]; if (l.Count >= 8) mixes.Add((m.Name, m.Subtitle, l)); }
        foreach (var g in genres) if (g.Count() >= 8 && mixes.All(x => !x.Name.Equals(g.Key, StringComparison.OrdinalIgnoreCase))) mixes.Add((g.Key, "More " + g.Key, g.ToList()));
        if (mixes.Count > 0)
        {
            var now = mixes[(int)(slot % mixes.Count)];
            var mix = FullMix(Shuffled(now.Tracks, slot).Where(May).OrderBy(t => shown.Has(t) ? 2 : Taste(t) > 0 ? 0 : 1).ToList(), 30, Taste);
            foreach (var t in mix) shown.Add(t);
            shelves.Add(new("daily-mix", "Daily Mix: " + now.Name, now.Sub, mix, [], "A new mix every hour, cycling through moods and genres"));
        }

        if (listenAgain is not null) shelves.Add(listenAgain);

        // "Similar to": the artist you favour most, then other artists' songs that go with theirs
        var top = lib.Songs.Where(t => Taste(t) > 0).GroupBy(t => Matching.PrimaryArtist(t.Artist)).Where(g => g.Key.Length > 0 && !DjText.NoName(g.Key)).OrderByDescending(g => g.Sum(Taste)).ThenBy(g => g.Key, StringComparer.Ordinal).FirstOrDefault();
        if (top is not null)
        {
            var also = related is null ? [] : top.OrderByDescending(Taste).Take(6).SelectMany(t => related(t)).Select(x => Matching.PrimaryArtist(x.Artist)).ToHashSet();
            var sim = Spread(SimilarTo(lib.Songs, top.Key, day, also, taste.ArtistsTogether, vibe).Where(May).OrderBy(shown.Has), 2, 14, Taste);
            if (sim.Count >= 6) shelves.Add(new("similar", "Similar to " + top.First().Artist, "Same sound, other artists", sim, []));
        }

        // albums for you: the albums whose songs you like best, then a few you haven't heard in a while
        var albums = lib.Albums.Where(a => a.Tracks.Count >= 3).Select(a => (Album: a, Score: a.Tracks.Sum(Taste) / a.Tracks.Count)).ToList();
        var forYou = albums.Where(a => a.Score > 0).OrderByDescending(a => a.Score).Take(6).Select(a => a.Album)
            .Concat(Shuffled(albums.Where(a => a.Score == 0).Select(a => a.Album), day * 5 + 1).Take(10)).DistinctBy(a => a.Tracks[0].AlbumKey).Take(12).ToList();
        if (forYou.Count > 0) shelves.Add(new("albums-for-you", "Albums for you", "From your library", [], forYou));

        var recent = lib.RecentAlbums(14);
        if (recent.Count > 0) shelves.Add(new("recently-added", "Recently added", "New in your library", [], recent));
        return shelves;
    }
}
