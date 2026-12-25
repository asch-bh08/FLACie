namespace FLACie.Core;

/// <summary>
/// Autoplay's order (owner, 5 Dec: "…"): every song the engine chose is kept, in its order (the engine
/// already weighs what the person likes and what fits, with soft costs for an artist again: Engine.Blend). Only a song new to them (not loved) that would
/// follow its own artist straight away swaps with the next song by someone else; songs they love may run together. The caps it had (2 by the seed's
/// artist, 3 in a row, 4 in 10) are gone. The phone's AutoplaySpread does the same.
/// </summary>
public static class AutoplaySpread
{
    public static List<T> Spread<T>(IReadOnlyList<T> songs, Func<T, string> artistOf, string beforeArtist, Func<T, bool>? loved = null)
    {
        string A(T t) => Matching.PrimaryArtist(artistOf(t));
        bool L(T t) => loved?.Invoke(t) ?? false;
        var output = new List<T>(); var left = songs.ToList();
        while (left.Count > 0)
        {
            var before = output.Count == 0 ? Matching.PrimaryArtist(beforeArtist) : A(output[^1]);
            var i = 0;
            if (!L(left[0]) && A(left[0]) == before) { var j = left.FindIndex(t => A(t) != before); if (j > 0) i = j; }
            output.Add(left[i]); left.RemoveAt(i);
        }
        return output;
    }

    /// <summary>One version of each song, and none of a song already heard or queued ([heard] holds their <see cref="Matching.TuneKey(string)"/>s): Autoplay played
    /// "Dreamer", its 7-inch Mix and its Janice Robinson Vocal one after another (owner, 12 Nov). The order is kept.</summary>
    public static List<T> OneVersion<T>(IEnumerable<T> songs, Func<T, string> titleOf, IEnumerable<string> heard)
    {
        var seen = heard.ToHashSet();
        return songs.Where(t => seen.Add(Matching.TuneKey(titleOf(t)))).ToList();
    }

    /// <summary>What plays after one song pressed at [index] in the list of an album or single: the rest of it, without that song's own other versions (4j7,
    /// 25 Dec: a single that holds only its remixes played them all). Play on the album plays everything, and a playlist is left as it was made.</summary>
    public static (IReadOnlyList<Track> List, int Index) Pressed(IReadOnlyList<Track> list, int index)
    {
        if (index < 0 || index >= list.Count || list.Count < 2) return (list, index);
        var on = list[index]; var album = Matching.AlbumNorm(on.Album); var piece = Matching.PieceKey(on.Title);
        if (album.Length == 0 || list.Any(t => Matching.AlbumNorm(t.Album) != album)) return (list, index);
        var left = list.Where((t, i) => i == index || Matching.PieceKey(t.Title) != piece).ToList();
        return left.Count == list.Count ? (list, index) : (left, list.Take(index).Count(t => Matching.PieceKey(t.Title) != piece));
    }

    /// <summary>How many of the chosen songs Autoplay goes by.</summary>
    public const int SeedCount = 8;

    /// <summary>The songs Autoplay goes by, oldest first (owner, 12 Nov: "…"). While the person's own queue plays: the song playing and the few before it. Once Autoplay has taken over ([autoplayFrom] is where its
    /// songs start): the last songs of the person's own queue, never Autoplay's own picks, so it does not drift away from what they chose.</summary>
    public static List<T> Seeds<T>(IReadOnlyList<T> queue, int autoplayFrom, int index)
    {
        var end = autoplayFrom > 0 && index >= autoplayFrom ? autoplayFrom : Math.Min(index + 1, queue.Count);
        return queue.Take(Math.Max(0, end)).TakeLast(SeedCount).ToList();
    }

    /// <summary>The chosen song the related-songs lookup starts from: the song playing in the person's own queue; under Autoplay, each Autoplay song
    /// takes the next of <see cref="Seeds"/> from the end back (one song asked for stays that song).</summary>
    public static T? Lead<T>(IReadOnlyList<T> queue, int autoplayFrom, int index)
    {
        var seeds = Seeds(queue, autoplayFrom, index);
        if (seeds.Count == 0) return default;
        if (!(autoplayFrom > 0 && index >= autoplayFrom)) return seeds[^1];
        return seeds[seeds.Count - 1 - (index - autoplayFrom) % seeds.Count];
    }
}
