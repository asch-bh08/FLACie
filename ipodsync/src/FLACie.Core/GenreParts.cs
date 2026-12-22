namespace FLACie.Core;

/// <summary>A genre tag split into its genres (owner, 30 Nov: Search listed "…" as one genre). Tags hold
/// several, joined by ";", ",", "/" or "|"; a song belongs to each of them.</summary>
public static class GenreParts
{
    static readonly char[] Seps = [';', ',', '/', '|'];

    public static IEnumerable<string> Of(string tag) =>
        tag.Split(Seps, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Distinct(StringComparer.OrdinalIgnoreCase);

    /// <summary>The song's tag holds this genre (or is it, whole, for an old link to a joined tag).</summary>
    public static bool Has(string tag, string genre) =>
        tag.Trim().Equals(genre, StringComparison.OrdinalIgnoreCase) || Of(tag).Any(g => g.Equals(genre, StringComparison.OrdinalIgnoreCase));

    /// <summary>The tag holds the genre as somebody says it: "hip hop" is "Hip-Hop", "rnb" is "R&B", "drum and bass" is "Drum & Bass", "lofi" is "Lo-Fi".</summary>
    public static bool Says(string tag, string said) => said.Length > 0 && plain.GetOrAdd(tag, Plain).Contains(plain.GetOrAdd(said, Plain), StringComparison.Ordinal);
    static readonly System.Collections.Concurrent.ConcurrentDictionary<string, string> plain = new();   // (a library has a few hundred tags; asked for every song)
    static string Plain(string s) => s.ToLowerInvariant().Replace(" and ", "n").Replace("&", "n").Replace("-", "").Replace(" ", "");
}
