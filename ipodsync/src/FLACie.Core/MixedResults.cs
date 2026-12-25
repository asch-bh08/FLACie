namespace FLACie.Core;

/// <summary>
/// Search's one list (owner, 10 Dec: "…"): the library's songs and the outside
/// sources' songs in one list by how well each matches what was typed, not grouped by where they come from. Each side keeps its own
/// order (the library's carries its play-count boost, a catalog's its own relevance): the two are merged head to head by
/// <see cref="SearchRank.Score"/>, ties taken in turns (the outside's first). An outside song the library has already is left out. Rows that
/// were on screen before more results came ([keep], by <see cref="Row{T}.Key"/>) stay first in their order, so nothing jumps.
/// Outside songs whose names miss the words (a lyric hit, a translated title) come after every match, in their order.
/// [also]: a second search in the same list, its rows after the first's (4l2).
/// Ported to Kotlin (search/MixedResults.kt) so the phone lists the same.
/// </summary>
public static class MixedResults
{
    const int First = 1_000_000;
    public sealed record Row<T>(T Item, bool Local, int Score, string Key);

    /// <summary>Which recording a title names by an artist: the song (<see cref="Matching.SongKey(string, string)"/>) and its version
    /// (<see cref="Matching.Recording"/>: "" for the song itself, a remaster or a radio edit; "live", "kito remix" for others).</summary>
    public static string RecordingKey(string title, string artist) => Matching.SongKey(title, artist) + "#" + Matching.Recording(title);

    public static List<Row<T>> Merge<T>(string query, IEnumerable<T> local, IEnumerable<T> outside, Func<T, (string Title, string Artist, string Album)> names,
        IReadOnlyCollection<string>? keep = null, Func<T, long>? durationMs = null, string also = "")
    {
        var q = new SearchRank.Query(query); var q2 = new SearchRank.Query(also);
        Row<T> Make(T t, bool isLocal)
        {
            var (title, artist, album) = names(t);
            var d = new SearchRank.Doc(title, artist, album);
            var s = SearchRank.Score(q, d, false);
            // two searches in one list (a pasted link, 4l2): all that matches the first stands above what only the second finds
            if (!q2.Empty) s = s > 0 ? s + First : Math.Max(SearchRank.Score(q2, d, false), SearchRank.Score(q2, d, true));
            if (s == 0) s = SearchRank.Score(q, d, true);
            return new Row<T>(t, isLocal, s, (isLocal ? "l|" : "o|") + RecordingKey(title, artist) + "|" + (durationMs?.Invoke(t) ?? 0) / 1000);
        }
        var mine = local.Select(t => Make(t, true)).ToList();
        // one row per recording (owner, 11 Dec: "…"): the same song and version (a remaster or radio edit is the song
        // itself, a remix or live take is not: Matching.Recording) by the same lead artist, within 3 s of the same length when both lengths are
        // known. The first copy met stays: the library's, then the outside sources in the order given (the best first).
        var kept = new Dictionary<string, List<long>>();
        bool Fresh(T t)
        {
            var (title, artist, _) = names(t);
            var k = RecordingKey(title, artist); var ms = durationMs?.Invoke(t) ?? 0;
            if (!kept.TryGetValue(k, out var lens)) { kept[k] = [ms]; return true; }
            if (ms > 0 && lens.All(l => l > 0 && Math.Abs(l - ms) > 3000)) { lens.Add(ms); return true; }
            return false;
        }
        foreach (var r in mine) Fresh(r.Item);
        var theirs = outside.Where(Fresh).Select(t => Make(t, false)).ToList();
        var misses = theirs.Where(r => r.Score == 0).ToList();
        theirs = theirs.Where(r => r.Score > 0).ToList();

        var outList = new List<Row<T>>(mine.Count + theirs.Count + misses.Count);
        if (keep is { Count: > 0 })
        {
            var all = new Dictionary<string, Row<T>>(); foreach (var r in mine.Concat(theirs).Concat(misses)) all.TryAdd(r.Key, r);
            foreach (var k in keep) if (all.TryGetValue(k, out var r)) outList.Add(r);
            var pinnedKeys = outList.Select(r => r.Key).ToHashSet();
            mine.RemoveAll(r => pinnedKeys.Contains(r.Key)); theirs.RemoveAll(r => pinnedKeys.Contains(r.Key)); misses.RemoveAll(r => pinnedKeys.Contains(r.Key));
        }
        // a tie is taken in turns, the outside's first (owner, 12 Dec: being in your library "…")
        int i = 0, j = 0; var mineNext = false;
        while (i < mine.Count || j < theirs.Count)
        {
            bool takeMine = j >= theirs.Count || (i < mine.Count && (mine[i].Score > theirs[j].Score || (mine[i].Score == theirs[j].Score && mineNext)));
            if (i < mine.Count && j < theirs.Count && mine[i].Score == theirs[j].Score) mineNext = !takeMine;
            if (takeMine) outList.Add(mine[i++]); else outList.Add(theirs[j++]);
        }
        outList.AddRange(misses);
        return outList;
    }
}
