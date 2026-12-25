namespace FLACie.Core;

/// <summary>
/// The songs of a mix the DJ makes, put in an order worth listening to (24 Dec, 4i7): no artist twice in a row while there is another to play, and no
/// artist taking the whole mix over when the library has more of them. The order given (best first, or shuffled) is kept as far as that allows.
/// </summary>
public static class DjMix
{
    /// <summary>A mix with fewer than this is short: filled up with what fits nearly as well.</summary>
    public const int Full = 25;

    public static List<Track> Of(IEnumerable<Track> songs, int take = 60)
    {
        var all = songs.DistinctBy(t => t.Path).ToList();
        // a share for each artist, let go of when too few are left for a full mix
        var share = Math.Max(3, take / 8);
        var counts = new Dictionary<string, int>(); var chosen = new List<Track>(); var over = new List<Track>();
        foreach (var t in all)
        {
            var a = Matching.PrimaryArtist(t.Artist); var n = counts.GetValueOrDefault(a);
            if (n >= share) { over.Add(t); continue; }
            counts[a] = n + 1; chosen.Add(t);
            if (chosen.Count == take) break;
        }
        if (chosen.Count < Math.Min(take, Full)) chosen.AddRange(over.Take(Math.Min(take, Full) - chosen.Count));
        return Spread(chosen);
    }

    /// <summary>The same songs, no artist twice in a row wherever that can be.</summary>
    public static List<Track> Spread(IReadOnlyList<Track> songs)
    {
        var left = songs.Select(t => (t, a: Matching.PrimaryArtist(t.Artist))).ToList(); var counts = left.GroupBy(x => x.a).ToDictionary(g => g.Key, g => g.Count());
        var res = new List<Track>(left.Count); string? last = null;
        while (left.Count > 0)
        {
            // an artist with more than half of what is left must come now, or two of theirs end up together
            var most = counts.MaxBy(c => c.Value);
            var i = most.Value * 2 > left.Count && most.Key != last ? left.FindIndex(x => x.a == most.Key) : left.FindIndex(x => x.a != last);
            if (i < 0) i = 0;
            var (t, a) = left[i]; left.RemoveAt(i); counts[a]--; res.Add(t); last = a;
        }
        return res;
    }
}
