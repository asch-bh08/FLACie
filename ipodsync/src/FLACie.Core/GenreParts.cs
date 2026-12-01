namespace FLACie.Core;

/// <summary>A genre tag split into its genres (owner, 30 Nov: Search listed "Europop;Pop;Eurodance;Bubblegum Dance;..." as one genre). Tags hold
/// several, joined by ";", ",", "/" or "|"; a song belongs to each of them.</summary>
public static class GenreParts
{
    static readonly char[] Seps = [';', ',', '/', '|'];

    public static IEnumerable<string> Of(string tag) =>
        tag.Split(Seps, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Distinct(StringComparer.OrdinalIgnoreCase);

    /// <summary>The song's tag holds this genre (or is it, whole, for an old link to a joined tag).</summary>
    public static bool Has(string tag, string genre) =>
        tag.Trim().Equals(genre, StringComparison.OrdinalIgnoreCase) || Of(tag).Any(g => g.Equals(genre, StringComparison.OrdinalIgnoreCase));
}
