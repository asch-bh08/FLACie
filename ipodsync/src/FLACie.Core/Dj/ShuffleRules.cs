using System.Collections.Concurrent;
using System.Text.RegularExpressions;

namespace FLACie.Core;

/// <summary>
/// The shuffle rules a person tells the DJ and the DJ keeps (PLAN-2026-12-09-speed.md section 5): "no shuffle" / "stop shuffling" (the DJ's queues are
/// played in order until they say "shuffle it"), "don't repeat artists back to back", "shuffle but favourites first". Kept per account until changed.
/// </summary>
public sealed partial record ShuffleRules(bool NoShuffle = false, bool SpreadArtists = false, bool FavouritesFirst = false)
{
    /// <summary>Whether the DJ orders a shuffled queue itself (the players' own shuffle knows none of these rules).</summary>
    public bool Orders => !NoShuffle && (SpreadArtists || FavouritesFirst);

    /// <summary>What [said] (lower case, no punctuation) changes, and the DJ's reply; null when it is not a shuffle rule.</summary>
    public (ShuffleRules Rules, string Say, bool? ShuffleOn)? Change(string said)
    {
        var s = Regex.Replace(said.Replace("'", ""), @"\s+", " ").Trim();
        if (NoShuffleRx().IsMatch(s)) return (this with { NoShuffle = true }, "Shuffle's off, and I'll keep it off until you say shuffle.", false);
        if (FavsFirstOffRx().IsMatch(s)) return (this with { FavouritesFirst = false }, "Okay, liked songs go anywhere in the shuffle again.", null);
        if (FavsFirstRx().IsMatch(s)) return (this with { FavouritesFirst = true, NoShuffle = false }, "Shuffling with your liked songs first, from now on.", true);
        if (SpreadOffRx().IsMatch(s)) return (this with { SpreadArtists = false }, "Okay, the same artist can come back to back again.", null);
        if (SpreadRx().IsMatch(s)) return (this with { SpreadArtists = true }, "Got it: never the same artist twice in a row when I shuffle.", null);
        if (ShuffleOnRx().IsMatch(s)) return (this with { NoShuffle = false }, "Shuffle's on.", true);
        return null;
    }

    /// <summary>[songs] in the order these rules give a shuffled queue: favourites first (each part shuffled) when asked, and no artist twice in a row
    /// where another artist is left to put between. With <see cref="NoShuffle"/>, as given.</summary>
    public List<T> Order<T>(IReadOnlyList<T> songs, Func<T, string> artist, Func<T, bool> favourite, Random rng)
    {
        if (NoShuffle) return songs.ToList();
        List<T> Mixed(IEnumerable<T> part) => part.OrderBy(_ => rng.Next()).ToList();
        var parts = FavouritesFirst ? new List<List<T>> { Mixed(songs.Where(favourite)), Mixed(songs.Where(s => !favourite(s))) } : [Mixed(songs)];
        if (SpreadArtists) parts = parts.Select(p => Spread(p, artist)).ToList();
        return parts.SelectMany(p => p).ToList();
    }

    /// <summary>The same songs, each next one by another artist than the last whenever one is left. Each artist's songs wait in their own line, the longest
    /// line first (all the songs left were grouped again for each one placed: a shuffle of a few thousand took many seconds).</summary>
    static List<T> Spread<T>(List<T> songs, Func<T, string> artist)
    {
        var lines = songs.Select((t, at) => (t, at)).GroupBy(x => Matching.PrimaryArtist(artist(x.t) ?? "").ToLowerInvariant()).Select(g => g.ToArray()).ToArray();
        var next = new int[lines.Length];
        // the artist with the most songs still to place goes first among the others, so no run is left over at the end; of two with as many, the one whose song comes first
        var waiting = new SortedSet<(int Less, int At, int Line)>(lines.Select((l, i) => (-l.Length, l[0].at, i)));
        var outp = new List<T>(songs.Count); var last = -1;
        while (waiting.Count > 0)
        {
            var pick = waiting.Min;
            if (pick.Line == last && waiting.Count > 1) pick = waiting.ElementAt(1);
            waiting.Remove(pick);
            var line = lines[pick.Line]; outp.Add(line[next[pick.Line]++].t); last = pick.Line;
            if (next[pick.Line] < line.Length) waiting.Add((pick.Less + 1, line[next[pick.Line]].at, pick.Line));
        }
        return outp;
    }

    [GeneratedRegex(@"^(?:no shuffl(?:e|ing)(?: please)?|stop shuffling(?: (?:it|them|my music|songs))?|(?:dont|do not|never) shuffle(?: (?:it|them|anything|my music|songs|my songs))?|turn (?:off )?(?:the )?shuffle(?: off)?|shuffle off|play (?:it |them |everything )?in order(?: from now on)?)$")]
    private static partial Regex NoShuffleRx();
    [GeneratedRegex(@"^(?:shuffle it|shuffle on|turn (?:on )?(?:the )?shuffle(?: (?:back )?on)?|(?:you can |go back to )shuffl(?:e|ing)(?: again)?)$")]
    private static partial Regex ShuffleOnRx();
    [GeneratedRegex(@"(?:dont|do not|never|no|stop) (?:repeat(?:ing)?|play(?:ing)?|putting) (?:the same )?artists? (?:twice )?(?:back to back|in a row|one after (?:the other|another))|no (?:same )?artist twice in a row|spread (?:out )?the artists")]
    private static partial Regex SpreadRx();
    [GeneratedRegex(@"(?:you can|its fine to|its ok to|its okay to) (?:repeat|play) (?:the same )?artists?(?: back to back| in a row)?$")]
    private static partial Regex SpreadOffRx();
    [GeneratedRegex(@"^(?:shuffle|shuffled|shuffling)?\s*(?:but |with |and )?(?:put )?(?:my )?(?:favs|faves|favourites|favorites|favourite songs|favorite songs) first(?: when (?:you )?shuffl\w+)?(?: from now on)?$")]
    private static partial Regex FavsFirstRx();
    [GeneratedRegex(@"(?:no|stop|dont|do not) (?:put(?:ting)? )?(?:my )?(?:favs|faves|favourites|favorites) first")]
    private static partial Regex FavsFirstOffRx();
}

/// <summary>Each account's <see cref="ShuffleRules"/>, kept in a small JSON file ([file] null: only in memory, the tests and the Windows app).</summary>
public sealed class ShuffleRuleBook(string? file = null)
{
    readonly ConcurrentDictionary<string, ShuffleRules> all = Read(file);

    static ConcurrentDictionary<string, ShuffleRules> Read(string? file)
    {
        try
        {
            if (file is not null && File.Exists(file) && System.Text.Json.JsonSerializer.Deserialize<Dictionary<string, ShuffleRules>>(File.ReadAllText(file)) is { } d)
                return new(d, StringComparer.Ordinal);
        }
        catch (Exception) { }
        return new(StringComparer.Ordinal);
    }

    public ShuffleRules For(string account) => all.TryGetValue(account, out var r) ? r : new();

    public void Set(string account, ShuffleRules rules)
    {
        all[account] = rules;
        if (file is null) return;
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(file)!);
            File.WriteAllText(file + ".tmp", System.Text.Json.JsonSerializer.Serialize(all.ToDictionary(k => k.Key, k => k.Value)));
            File.Move(file + ".tmp", file, true);
        }
        catch (Exception) { }
    }
}
