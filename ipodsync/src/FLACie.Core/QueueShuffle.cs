namespace FLACie.Core;

/// <summary>
/// F13: the shuffle toggle as play orders (indexes into the queue as it was built). On keeps everything up to the current song and shuffles the rest;
/// off goes back to the original order with the same song playing. "Shuffle all" is separate and stays as it is. The phone has the same rules in Kotlin.
/// </summary>
public static class QueueShuffle
{
    /// <summary>The order with the first [current]+1 songs in place and the rest shuffled ([current] -1: nothing playing, all shuffled).</summary>
    public static List<int> On(int count, int current, Random rng)
    {
        var order = Enumerable.Range(0, count).ToList();
        for (var i = count - 1; i > current + 1; i--) { var j = rng.Next(current + 1, i + 1); (order[i], order[j]) = (order[j], order[i]); }
        return order;
    }

    /// <summary>
    /// The order from before the shuffle back ([plain]; none: the queue as it was built), and where the song at [pos] of [order] now is. A song that played on
    /// shuffle and stands later in that order goes before the current one, so it does not come again by itself (5a1); only those [moves] allows (a chapter stays).
    /// </summary>
    public static (List<int> Order, int Pos) Off(IReadOnlyList<int> order, int pos, IReadOnlyList<int>? plain = null, Func<int, bool>? moves = null)
    {
        // songs added since stand after it
        var back = plain is null || plain.Any(i => i >= order.Count) ? Enumerable.Range(0, order.Count).ToList() : [.. plain, .. Enumerable.Range(0, order.Count).Except(plain)];
        if (pos < 0 || pos >= order.Count) return (back, -1);
        var at = back.IndexOf(order[pos]);
        if (moves is null) return (back, at);
        var played = order.Take(pos).ToHashSet();
        var had = back.Skip(at + 1).Where(i => played.Contains(i) && moves(i)).ToList();
        return ([.. back.Take(at), .. had, back[at], .. back.Skip(at + 1).Where(i => !had.Contains(i))], at + had.Count);
    }
}
