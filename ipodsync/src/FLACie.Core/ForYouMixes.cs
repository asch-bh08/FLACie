namespace FLACie.Core;

/// <summary>One For You mix: an id that stays the same for the day ("daily0", "repeat", "genre:rock", "decade:1990"), its name, what it is, its songs.</summary>
public sealed record ForYouMix(string Id, string Title, string Subtitle, IReadOnlyList<Track> Tracks)
{
    public string? ArtKey => Tracks.Select(t => t.ArtKey).FirstOrDefault(k => k is not null);
}

/// <summary>
/// The For You mixes on Home (owner, 19-20 Dec, 3d3: "…"; FLACie is one app, so the web has them as the phone does): Daily Mix 1-3
/// (one per artist you play most, padded with their genre), Suggested for You, On Repeat, Rediscover, Discover, and genre and decade mixes. The same
/// rules, in the same order, as the phone's Recommender.mixes (android library/Recommend.kt), shuffled with Java's own random numbers seeded by the day,
/// so the same library and listening give the same mixes on both. (Where two artists or songs score exactly the same, the phone's order of the two
/// follows its hash table and may differ.)
/// </summary>
public static class ForYouMixes
{
    static readonly HashSet<string> NotAnArtist = new(StringComparer.Ordinal) { "", "various artists", "unknown artist", "unknown", "va" };
    static string ArtistOf(Track t) => t.AlbumArtist.Length > 0 ? t.AlbumArtist : t.Artist;

    /// <summary>The day number the phone seeds with (days since 1970, UTC).</summary>
    public static long Day(DateTime utc) => (long)Math.Floor((utc - DateTime.UnixEpoch).TotalMilliseconds / 86_400_000d);

    /// <summary>
    /// [songs]: the library in its order; [plays]: how many times each song (by path) was started; [favourites]: liked songs' paths; [recents]: played
    /// songs' paths, newest first. Music only (no audiobooks or podcasts), as the phone's.
    /// </summary>
    public static List<ForYouMix> Build(IReadOnlyList<Track> songs, IReadOnlyDictionary<string, int> plays, IReadOnlyList<string> favourites, IReadOnlyList<string> recents, long day)
    {
        var music = songs.Where(MadePlaylists.IsMusic).ToList();
        if (music.Count < 8) return [];
        var by = new Dictionary<string, Track>(StringComparer.Ordinal);
        foreach (var t in songs) by.TryAdd(t.Path, t);
        var rnd = new JavaRandom(day);
        List<T> Pick<T>(List<T> list, int n) => JavaRandom.Shuffled(list, new JavaRandom(rnd.NextLong())).Take(n).ToList();

        var recentSet = recents.Take(60).ToHashSet(StringComparer.Ordinal);
        var favSet = favourites.ToHashSet(StringComparer.Ordinal);
        var outp = new List<ForYouMix>();

        // the taste: artists and genres weighted by plays, likes and how lately
        var artistScore = new Dictionary<string, double>(StringComparer.Ordinal); var genreScore = new Dictionary<string, double>(StringComparer.Ordinal);
        void Bump(Track t, double w)
        {
            artistScore[ArtistOf(t)] = artistScore.GetValueOrDefault(ArtistOf(t)) + w;
            if (t.Genre.Length > 0) { var g = t.Genre.ToLowerInvariant(); genreScore[g] = genreScore.GetValueOrDefault(g) + w; }
        }
        foreach (var (p, n) in plays) if (by.TryGetValue(p, out var t)) Bump(t, n * 2.0);
        foreach (var p in favourites) if (by.TryGetValue(p, out var t)) Bump(t, 3.0);
        var ri = 0; foreach (var p in recents.Take(30)) { if (by.TryGetValue(p, out var t)) Bump(t, 2.0 - ri * 0.05); ri++; }

        if (artistScore.Count > 0)
        {
            // Daily mixes: one per top artist, padded with the same genre
            var top = artistScore.Where(e => !NotAnArtist.Contains(e.Key.ToLowerInvariant())).OrderByDescending(e => e.Value).Take(3).ToList();
            for (var i = 0; i < top.Count; i++)
            {
                var artist = top[i].Key;
                var own = music.Where(t => ArtistOf(t) == artist).ToList();
                var genre = own.FirstOrDefault(t => t.Genre.Length > 0)?.Genre.ToLowerInvariant();
                var similar = genre is null ? [] : Pick(music.Where(t => t.Genre.ToLowerInvariant() == genre && ArtistOf(t) != artist).ToList(), 24);
                var tracks = JavaRandom.Shuffled(Pick(own, 16).Concat(similar).DistinctBy(t => t.Path).ToList(), new JavaRandom(day + i));
                if (tracks.Count >= 5) outp.Add(new($"daily{i}", $"Daily Mix {i + 1}", $"{artist} and similar", tracks));
            }
            // Suggested: the artists and genres you play, but not played lately
            var favArtists = artistScore.Where(e => !NotAnArtist.Contains(e.Key.ToLowerInvariant())).OrderByDescending(e => e.Value).Take(8).Select(e => e.Key).ToHashSet(StringComparer.Ordinal);
            var favGenres = genreScore.OrderByDescending(e => e.Value).Take(4).Select(e => e.Key).ToHashSet(StringComparer.Ordinal);
            var suggested = Spread(Pick(music.Where(t => !recentSet.Contains(t.Path) && (favArtists.Contains(ArtistOf(t)) || favGenres.Contains(t.Genre.ToLowerInvariant()))).ToList(), int.MaxValue), 2, 30);
            if (suggested.Count >= 5) outp.Add(new("suggested", "Suggested for You", "Based on what you play", suggested));
            // On Repeat, Rediscover
            var repeat = plays.Where(e => e.Value >= 2).OrderByDescending(e => e.Value).Select(e => by.GetValueOrDefault(e.Key)).OfType<Track>().Take(25).ToList();
            if (repeat.Count >= 3) outp.Add(new("repeat", "On Repeat", "Your most played", repeat));
            var old = Pick(favourites.Concat(plays.Where(e => e.Value >= 2).Select(e => e.Key)).Distinct().Where(p => !recentSet.Contains(p)).Select(p => by.GetValueOrDefault(p)).OfType<Track>().ToList(), 25);
            if (old.Count >= 3) outp.Add(new("rediscover", "Rediscover", "Liked songs you haven't heard lately", old));
        }
        // Discover: never played
        var unplayed = Spread(Pick(music.Where(t => plays.GetValueOrDefault(t.Path) == 0 && !favSet.Contains(t.Path)).ToList(), int.MaxValue), 2, 30);
        if (unplayed.Count >= 5) outp.Add(new("discover", "Discover", "Songs you haven't played yet", unplayed));
        // genre and decade mixes
        foreach (var g in music.Where(t => t.Genre.Length > 0).GroupBy(t => t.Genre.ToLowerInvariant()).OrderByDescending(g => g.Count()).Take(4))
        {
            var list = g.ToList();
            if (list.Count >= 6) { var name = list[0].Genre; outp.Add(new("genre:" + g.Key, char.ToUpperInvariant(name[0]) + name[1..] + " Mix", $"{list.Count} songs", Pick(list, 40))); }
        }
        foreach (var d in music.Where(t => t.Year is >= 1950 and <= 2100).GroupBy(t => t.Year / 10 * 10).OrderByDescending(g => g.Count()).Take(3))
        {
            var list = d.ToList();
            if (list.Count >= 8) outp.Add(new("decade:" + d.Key, $"{d.Key}s", $"{list.Count} songs", Pick(list, 40)));
        }
        return outp;
    }

    /// <summary>A signed-in person's mixes: their listening history (each start a play, newest first) and their liked songs, matched to this library.</summary>
    /// <remarks>Songs this person said never to pick are taken out of the finished mixes, so the rest stays the same as the phone's.</remarks>
    public static List<ForYouMix> For(UserSession s, Library lib, DateTime utc, IReadOnlyList<ListenEvent>? events = null)
    {
        var recents = new List<string>(); var plays = new Dictionary<string, int>(StringComparer.Ordinal);
        foreach (var h in s.History)
        {
            var t = lib.ByPath(h.Path) ?? lib.Find(h.Title, h.Artist);
            if (t is null) continue;
            plays[t.Path] = plays.GetValueOrDefault(t.Path) + 1;
            if (!recents.Contains(t.Path)) recents.Add(t.Path);
        }
        var favs = s.Resolve(s.Favorites).Select(t => t.Path).Distinct().ToList();
        var mixes = Build(lib.Songs, plays, favs, recents, Day(utc)); var never = NeverPick.Of(events);
        return never.Count == 0 ? mixes : mixes.Select(m => m with { Tracks = m.Tracks.Where(t => !never.Contains(Matching.MatchKey(t))).ToList() }).Where(m => m.Tracks.Count > 0).ToList();
    }

    /// <summary>One mix by its id, for its page.</summary>
    public static ForYouMix? Find(UserSession s, Library lib, string id, DateTime utc, IReadOnlyList<ListenEvent>? events = null) => For(s, lib, utc, events).FirstOrDefault(m => m.Id == id);

    /// <summary>The phone's HomeShelves.spread: at most [per] songs an artist, one song an album, the same artist never twice running, [take] songs.</summary>
    public static List<Track> Spread(IEnumerable<Track> tracks, int per, int take)
    {
        var seen = new Dictionary<string, int>(StringComparer.Ordinal); var albums = new HashSet<string>(StringComparer.Ordinal); var kept = new List<(Track T, string A)>();
        foreach (var t in tracks)
        {
            var a = Matching.PrimaryArtist(t.Artist); if (seen.GetValueOrDefault(a) >= per) continue;
            if (!string.IsNullOrWhiteSpace(t.Album) && !albums.Add(a + "|" + t.Album.Trim().ToLowerInvariant())) continue;
            seen[a] = seen.GetValueOrDefault(a) + 1; kept.Add((t, a)); if (kept.Count >= take * 2) break;
        }
        var outp = new List<Track>(); var last = "";
        while (kept.Count > 0 && outp.Count < take)
        {
            var i = kept.FindIndex(k => k.A != last); if (i < 0) i = 0;
            outp.Add(kept[i].T); last = kept[i].A; kept.RemoveAt(i);
        }
        return outp;
    }
}

/// <summary>java.util.Random, number for number, and Collections.shuffle with it: the phone shuffles its mixes with these, so the web's come out the same.</summary>
public sealed class JavaRandom
{
    const long Mult = 0x5DEECE66DL, Mask = (1L << 48) - 1;
    long seed;
    public JavaRandom(long s) { seed = (s ^ Mult) & Mask; }
    int Next(int bits) { seed = unchecked(seed * Mult + 0xBL) & Mask; return (int)((ulong)seed >> (48 - bits)); }
    public int NextInt() => Next(32);
    public long NextLong() => unchecked(((long)Next(32) << 32) + Next(32));
    public int NextInt(int bound)
    {
        if ((bound & -bound) == bound) return (int)((bound * (long)Next(31)) >> 31);
        int bits, val;
        do { bits = Next(31); val = bits % bound; } while (bits - val + (bound - 1) < 0);
        return val;
    }
    /// <summary>Kotlin's List.shuffled(java.util.Random): a copy put through Collections.shuffle.</summary>
    public static List<T> Shuffled<T>(IEnumerable<T> items, JavaRandom r)
    {
        var l = items.ToList();
        for (var i = l.Count; i > 1; i--) { var j = r.NextInt(i); (l[i - 1], l[j]) = (l[j], l[i - 1]); }
        return l;
    }
}
