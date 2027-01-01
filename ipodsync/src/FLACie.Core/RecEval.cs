namespace FLACie.Core;

/// <summary>
/// The offline measure for recommendations: listening replayed song by song, and how often the song that really played next is in the
/// top ten a recommender offers for what had played so far (hit rate at 10).
/// </summary>
public static class RecEval
{
    /// <summary>The part of [cases] whose actual next song (same song by title and artist) is in the first ten [recommender] gives for its session.</summary>
    public static double HitRateAt10(Func<IReadOnlyList<Track>, List<Track>> recommender, IReadOnlyList<(IReadOnlyList<Track> session, Track actualNext)> cases)
    {
        if (cases.Count == 0) return 0;
        var hits = 0;
        foreach (var (session, next) in cases)
        {
            var key = Matching.MatchKey(next);
            if (recommender(session).Take(10).Any(t => Matching.MatchKey(t) == key)) hits++;
        }
        return (double)hits / cases.Count;
    }

    /// <summary>
    /// Plays (oldest first or not) cut into listening sessions: a gap of [gapMinutes] between two starts begins a new one, and the same song started
    /// again within a minute is one play. Every song after the first of a session is a case, with the songs before it in that session.
    /// </summary>
    public static List<(IReadOnlyList<Track> Session, Track Next, long At)> Cases(IEnumerable<(Track Track, long At)> plays, int gapMinutes = 30)
    {
        var res = new List<(IReadOnlyList<Track>, Track, long)>();
        var session = new List<Track>(); long lastAt = long.MinValue;
        foreach (var (t, at) in plays.OrderBy(p => p.At))
        {
            var same = session.Count > 0 && Matching.MatchKey(session[^1]) == Matching.MatchKey(t);
            if (same && at - lastAt < 60_000) { lastAt = at; continue; }
            if (session.Count > 0 && at - lastAt > gapMinutes * 60_000L) session = [];
            if (session.Count > 0 && !same) res.Add((session.ToList(), t, at));
            session.Add(t); lastAt = at;
        }
        return res;
    }

    /// <summary>A mix or a row read by its numbers only (4j9): its songs, how many artists, the most by one of them, how often an artist comes twice running, and how
    /// many songs are there again in another version.</summary>
    public sealed record ListLook(int Songs, int Artists, int MostByOne, int Running, int Versions);

    /// <summary>What a person reading [songs] would count. It names nobody, so it may be written down anywhere.</summary>
    public static ListLook Look(IReadOnlyList<Track> songs)
    {
        var by = songs.Select(t => Matching.PrimaryArtist(t.Artist)).ToList(); var seen = new SongVersions();
        return new(songs.Count, by.Distinct().Count(), by.GroupBy(a => a).Select(g => g.Count()).DefaultIfEmpty(0).Max(), by.Zip(by.Skip(1)).Count(p => p.First == p.Second), songs.Count(t => !seen.Add(t)));
    }

    /// <summary>For each list, how many of its songs (in any version) stand in an earlier one of [lists] too.</summary>
    public static List<int> Again(IEnumerable<IReadOnlyList<Track>> lists)
    {
        var seen = new SongVersions(); var res = new List<int>();
        foreach (var l in lists) { res.Add(l.Count(seen.Has)); foreach (var t in l) seen.Add(t); }
        return res;
    }

    /// <summary>One row of Home over the days looked at: how many days it stood there, its songs in all, and how many of those were really played within a day.</summary>
    public sealed record RowUse(string Id, int Days, int Songs, int Played)
    {
        /// <summary>Of a hundred songs the row offered, how many were played.</summary>
        public double PerHundred => Songs == 0 ? 0 : 100.0 * Played / Songs;
    }

    /// <summary>
    /// Home's rows measured (4j9): for each of the last [days] days with listening, the rows as [rowsAt] makes them from what was known just before that day's first play,
    /// against the songs really played (skips left out) in the 24 hours from there. The row "all" is the whole of Home, each song once; Chance is what as many songs picked blindly from
    /// a library of [librarySongs] would have scored, per hundred.
    /// </summary>
    public static (List<RowUse> Rows, double Chance) HomeRows(IReadOnlyList<ListenEvent> events, Func<IReadOnlyList<ListenEvent>, DateTime, IEnumerable<(string Id, IEnumerable<Track> Songs)>> rowsAt, int days, int librarySongs)
    {
        const long day = 86_400_000;
        var ordered = events.OrderBy(e => e.At).ToList();
        bool Real(ListenEvent e) => e.Kind == ListenKind.Play && !ListenClass.IsSkip(e) && !e.Id.StartsWith("day:", StringComparison.Ordinal) && !e.Id.StartsWith("seed:", StringComparison.Ordinal) && e.Context?.StartsWith("import:", StringComparison.Ordinal) != true;
        // the first real play of each stretch of a day; the very first has nothing before it to make a Home from
        var starts = new List<long>();
        foreach (var e in ordered) if (Real(e) && (starts.Count == 0 || e.At - starts[^1] >= day)) starts.Add(e.At);
        var use = new Dictionary<string, (int Days, int Songs, int Played)>(StringComparer.Ordinal); double chance = 0; var looked = 0;
        foreach (var from in starts.Skip(1).TakeLast(days))
        {
            var before = ordered.TakeWhile(e => e.At < from).ToList();
            var heard = ordered.Where(e => e.At >= from && e.At < from + day && Real(e)).Select(e => Matching.MatchKey(e.Title, e.Artist)).ToHashSet();
            var all = new HashSet<string>();
            foreach (var (id, songs) in rowsAt(before, DateTimeOffset.FromUnixTimeMilliseconds(from).UtcDateTime))
            {
                var keys = songs.Select(Matching.MatchKey).ToHashSet(); if (keys.Count == 0) continue;
                Add(id, keys); all.UnionWith(keys);
            }
            if (all.Count > 0) Add("all", all);
            chance += librarySongs > 0 ? 100.0 * Math.Min(heard.Count, librarySongs) / librarySongs : 0; looked++;
            void Add(string id, HashSet<string> keys) { var u = use.GetValueOrDefault(id); use[id] = (u.Days + 1, u.Songs + keys.Count, u.Played + keys.Count(heard.Contains)); }
        }
        return (use.Select(u => new RowUse(u.Key, u.Value.Days, u.Value.Songs, u.Value.Played)).OrderByDescending(r => r.PerHundred).ThenBy(r => r.Id, StringComparer.Ordinal).ToList(), looked == 0 ? 0 : chance / looked);
    }

    /// <summary>Where plays came from (Home, a list, Autoplay, search, not told) and how they ended: finished (90 % heard), skipped (under 30 seconds), the rest between.</summary>
    public static List<(string From, int Plays, int Finished, int Skipped)> ByPlace(IEnumerable<ListenEvent> events) => events
        .Where(e => e.Kind == ListenKind.Play && !e.Id.StartsWith("day:", StringComparison.Ordinal) && !e.Id.StartsWith("seed:", StringComparison.Ordinal) && e.Context?.StartsWith("import:", StringComparison.Ordinal) != true)
        .GroupBy(e => (e.Surface ?? "?") + " / " + (e.Context switch { null or "" => "not told", "home" or "autoplay" or "search" => e.Context, _ => "a list" }))
        .Select(g => (g.Key, g.Count(), g.Count(ListenClass.IsFinish), g.Count(ListenClass.IsSkip))).OrderByDescending(g => g.Item2).ThenBy(g => g.Key, StringComparer.Ordinal).ToList();
}
