namespace FLACie.Core;

/// <summary>
/// Shuffle that leans on what the person plays through and what they skip (owner, 9 Dec: shuffle should learn, "no hard caps"). Every song still plays
/// once; a song played to the end often tends to come sooner and one skipped often tends to come later, never left out. The phone has the same rules.
/// </summary>
public static class ShuffleLean
{
    /// <summary>How strongly a song leans: 1 for a song with no history, doubling per point of its listening score (real plays up, skips down, newer
    /// weighing more; see <see cref="PlayCounts"/>), between a quarter and four times, so a song is pulled forward or back, never pinned.</summary>
    public static double Weight(PlayCounts.Stat? s) => s is null ? 1 : Math.Clamp(Math.Pow(2, s.Score), .25, 4);

    /// <summary>[items] in a random order where each one's chance of coming early follows its weight (weighted sampling without replacement: each draws
    /// a key ln(u)/w, highest first). Equal weights give a plain shuffle.</summary>
    public static List<int> Order(IEnumerable<int> items, Func<int, double> weight, Random rng) =>
        items.Select(i => (i, k: Math.Log(1 - rng.NextDouble()) / Math.Max(weight(i), 1e-6))).OrderByDescending(x => x.k).Select(x => x.i).ToList();

    /// <summary>Each song's weight from a listening log (no log: every song 1).</summary>
    public static Func<Track, double> From(IEnumerable<ListenEvent>? events, long nowMs)
    {
        var scores = PlayCounts.Scores(events ?? [], nowMs);
        if (scores.Count == 0) return _ => 1;
        return t => Weight(scores.GetValueOrDefault(Matching.MatchKey(t)));
    }
}
