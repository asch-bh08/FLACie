namespace FLACie.Core;

/// <summary>
/// Which recommended songs to fetch today (owner, 1 Dec: "fetch recommended songs on their own"): the songs Home recommends that the library
/// lacks, in the order Home ranks them, each once (a song tried before is never tried again, whatever happened), none that just failed, at most
/// [cap] a day. Kept apart from the server so it can be tested on its own.
/// </summary>
public static class ForYouFetch
{
    public static List<CatalogSong> Pick(IEnumerable<CatalogSong> recommended, Func<CatalogSong, bool> inLibrary, IReadOnlySet<string> tried,
        Func<CatalogSong, bool> recentlyFailed, int cap)
    {
        var picked = new List<CatalogSong>(); var keys = new HashSet<string>();
        if (cap <= 0) return picked;
        foreach (var s in recommended)
        {
            var k = Matching.MatchKey(s.Title, s.Artist);
            if (!keys.Add(k) || tried.Contains(k) || inLibrary(s) || recentlyFailed(s)) continue;
            picked.Add(s);
            if (picked.Count >= cap) break;
        }
        return picked;
    }
}
