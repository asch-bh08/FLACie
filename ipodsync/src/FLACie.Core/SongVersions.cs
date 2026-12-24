using System.Text.RegularExpressions;

namespace FLACie.Core;

/// <summary>
/// The songs already queued, playing or heard, for what Autoplay may add after them (4j7, 24 Dec: a dance single was followed by two of its own remixes).
/// Wider than <see cref="Matching.SongKey(string, string)"/>, which search and the library's "other versions" use: a version named without brackets
/// ("Dreamer Extended Mix"), one filed under its remixer, or one of two artists the other way round is that same song too. Two artists' own songs of one
/// name stay two songs.
/// </summary>
public sealed partial class SongVersions
{
    // a version named at the end of a title without brackets: a word that says which, then what it is ("extended mix", "radio edit", "7 inch version")
    [GeneratedRegex(@"\s+(?:(?:the\s+)?(?:original|extended|radio|club|single|album|full(?:\s+length)?|short|long|vocal|instrumental|dub|acoustic|live|video|remastered|main|clean|dirty|7|12|7\s*inch|12\s*inch|\d{4})\s+)+(?:mix|edit|version|remix|dub|cut|remaster)$|\s+(?:remix|remastered|instrumental|acapella|a\s+cappella|rework|bootleg|vip)$", RegexOptions.CultureInvariant)]
    private static partial Regex Tail();

    sealed record One(string Lead, HashSet<string> Artists, bool Version);
    readonly Dictionary<string, List<One>> known = new(StringComparer.Ordinal);

    public SongVersions() { }
    public SongVersions(IEnumerable<Track> songs) { foreach (var t in songs) Add(t); }

    /// <summary>The title of the song itself, whatever the version, and whether a version was named.</summary>
    public static (string Title, bool Version) Base(string title)
    {
        var key = Matching.SongKey(title, ""); var core = key[..key.LastIndexOf('|')]; var cut = Tail().Replace(core, "");
        return cut.Length > 0 && cut != core ? (cut, true) : (core, Matching.Recording(title).Length > 0);
    }
    static HashSet<string> Everyone(string artist) =>
        Splits().Split(artist).Select(Matching.PrimaryArtist).Where(a => a.Length > 0).ToHashSet(StringComparer.Ordinal);
    [GeneratedRegex(@"\s*(?:,|;|/|&|\+|\bfeat\b\.?|\bft\b\.?|\bfeaturing\b|\bwith\b|\bvs\b\.?|\bx\b|\band\b)\s*", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex Splits();

    // worked out once a song (the engine asks it of the whole library on every pick)
    static readonly System.Runtime.CompilerServices.ConditionalWeakTable<Track, Tuple<string, One>> read = new();
    static (string Title, One Song) Read(string title, string artist) { var (t, version) = Base(title); return (t, new(Matching.PrimaryArtist(artist), Everyone(artist), version)); }
    static (string Title, One Song) Read(Track t) { var x = read.GetValue(t, k => { var y = Read(k.Title, k.Artist); return Tuple.Create(y.Title, y.Song); }); return (x.Item1, x.Item2); }

    /// <summary>The song's own title, whatever the version.</summary>
    public static string Of(Track t) => Read(t).Title;

    static bool Same(One a, One b) => a.Lead == b.Lead || a.Version || b.Version || a.Artists.Overlaps(b.Artists);

    bool Has((string Title, One Song) x) => x.Title.Length > 0 && known.TryGetValue(x.Title, out var there) && there.Any(o => Same(o, x.Song));
    bool Add((string Title, One Song) x)
    {
        if (Has(x)) return false;
        if (x.Title.Length == 0) return true;
        if (!known.TryGetValue(x.Title, out var there)) known[x.Title] = there = [];
        there.Add(x.Song); return true;
    }
    public bool Has(string title, string artist) => Has(Read(title, artist));
    public bool Has(Track t) => Has(Read(t));
    /// <summary>Puts the song in; false when it, or a version of it, was there already.</summary>
    public bool Add(string title, string artist) => Add(Read(title, artist));
    public bool Add(Track t) => Add(Read(t));

    /// <summary>
    /// The songs put together by song: each group is one song in its versions, by artists who share a name in the credits (4j9: how often a song was played,
    /// in any version, is counted for its own artist, not for another's song of that name). The same groups whatever the order they come in; the groups,
    /// and the songs of each, keep that order. The key is the title and the first of its artists by the alphabet.
    /// </summary>
    public static List<(string Key, List<Track> Songs)> Group(IEnumerable<Track> songs)
    {
        var byTitle = new Dictionary<string, List<(HashSet<string> Artists, List<Track> Songs)>>(StringComparer.Ordinal); var order = new List<(string Title, HashSet<string> Artists, List<Track> Songs)>();
        foreach (var t in songs)
        {
            var (title, one) = Read(t); if (!byTitle.TryGetValue(title, out var there)) byTitle[title] = there = [];
            var at = there.FindIndex(g => g.Artists.Contains(one.Lead) || g.Artists.Overlaps(one.Artists));
            if (at < 0) { var mine = new HashSet<string>(one.Artists, StringComparer.Ordinal) { one.Lead }; var l = new List<Track> { t }; there.Add((mine, l)); order.Add((title, mine, l)); continue; }
            var to = there[at]; to.Songs.Add(t); to.Artists.Add(one.Lead); to.Artists.UnionWith(one.Artists);
            // (a song by two artists can be what ties two groups together)
            for (var i = there.Count - 1; i > at; i--) if (there[i].Artists.Overlaps(to.Artists)) { to.Songs.AddRange(there[i].Songs); to.Artists.UnionWith(there[i].Artists); there[i].Songs.Clear(); there.RemoveAt(i); }
        }
        return order.Where(g => g.Songs.Count > 0).Select(g => (g.Title + "|" + g.Artists.Min(StringComparer.Ordinal), g.Songs)).ToList();
    }

    /// <summary>The version of a song to take: the one played most, else the song itself over a remix or live take, its own album over a compilation.</summary>
    public static Track Best(IReadOnlyList<Track> versions, Func<Track, double> plays) => versions.Count == 1 ? versions[0]
        : versions.OrderByDescending(plays).ThenBy(t => Read(t).Song.Version).ThenBy(Matching.IsCompilation).ThenBy(t => t.Path, StringComparer.Ordinal).First();

    /// <summary>One release that holds one song in its versions (a single with its remixes): two songs or more, no other among them.</summary>
    public static bool OneSingle(IReadOnlyList<Track> songs)
    {
        if (songs.Count < 2) return false;
        var first = Of(songs[0]); return first.Length > 0 && songs.All(t => t.Album == songs[0].Album && Of(t) == first);
    }
}
