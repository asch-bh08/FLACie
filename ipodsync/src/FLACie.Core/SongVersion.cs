using System.Globalization;
using System.Text.RegularExpressions;

namespace FLACie.Core;

/// <summary>
/// What a song's title says about the recording, for Song info (owner, 10 Dec: "real info like year etc, remix etc"): its version ("Remix by
/// Skrillex", "Radio edit", "Live at Wembley", "Remastered 2011") and who is featured. Read from the brackets and a " - " tail of the title, and
/// from "feat." in the artist. A bracket that is not a version (a subtitle such as "(Ski-ba-bop-ba-dop-bop)") is left alone. The phone's twin is
/// SongVersion in InfoPanel.kt.
/// </summary>
public static partial class SongVersion
{
    public sealed record Facts(string Version, string Featuring);

    [GeneratedRegex(@"[(\[]([^)\]]+)[)\]]")] private static partial Regex Bracket();
    [GeneratedRegex(@"\s+-\s+([^-]+)$")] private static partial Regex DashTail();
    [GeneratedRegex(@"^(feat\.?|ft\.?|featuring|with)\s+(.+)$", RegexOptions.IgnoreCase)] private static partial Regex Feat();
    [GeneratedRegex(@"\s+(feat\.?|ft\.?|featuring)\s+(.+)$", RegexOptions.IgnoreCase)] private static partial Regex ArtistFeat();
    [GeneratedRegex(@"^(.+?)\s+(remix|mix|edit|rework|bootleg|flip|vip|dub|refix|version|cut)$", RegexOptions.IgnoreCase)] private static partial Regex ByWhom();
    [GeneratedRegex(@"remaster", RegexOptions.IgnoreCase)] private static partial Regex Remaster();
    [GeneratedRegex(@"\b(19|20)\d{2}\b")] private static partial Regex Year();
    [GeneratedRegex(@"^(live|acoustic|instrumental|a ?cappella|acapella|demo|unplugged|slowed|sped up|nightcore|clean|explicit|remix|edit|mono|stereo|piano|orchestral)\b", RegexOptions.IgnoreCase)] private static partial Regex Plain();

    /// <summary>Words before "Mix", "Edit" ... that name a kind of version, not a remixer ("Extended Mix" is not a mix by someone called Extended).</summary>
    static readonly HashSet<string> Generic = new(StringComparer.OrdinalIgnoreCase)
    {
        "extended", "radio", "original", "club", "album", "single", "clean", "explicit", "dirty", "acoustic", "instrumental", "short", "long", "dub", "vocal",
        "main", "full", "edited", "censored", "uncensored", "live", "studio", "alternate", "alternative", "special", "bonus", "deluxe", "mono", "stereo", "remastered",
        "12\"", "7\"", "12''", "7''", "12 inch", "7 inch", "tv", "video", "director's", "extended club", "radio edit", "piano", "orchestral", "slowed", "sped up",
    };

    public static Facts Of(string title, string artist)
    {
        var parts = new List<string>();
        foreach (Match m in Bracket().Matches(title)) parts.Add(m.Groups[1].Value.Trim());
        if (DashTail().Match(Bracket().Replace(title, "").TrimEnd()) is { Success: true } d) parts.Add(d.Groups[1].Value.Trim());
        string version = "", featuring = "";
        foreach (var p in parts)
        {
            if (Feat().Match(p) is { Success: true } f) { if (featuring.Length == 0) featuring = f.Groups[2].Value.Trim(); continue; }
            if (version.Length == 0 && Name(p) is { Length: > 0 } v) version = v;
        }
        if (featuring.Length == 0 && ArtistFeat().Match(artist) is { Success: true } af) featuring = af.Groups[2].Value.Trim();
        return new(version, featuring);
    }

    /// <summary>The version a bracket names, or "" when it names none.</summary>
    static string Name(string p)
    {
        if (Remaster().IsMatch(p)) return Year().Match(p) is { Success: true } y ? "Remastered " + y.Value : "Remastered";
        if (ByWhom().Match(p) is { Success: true } b)
        {
            var who = b.Groups[1].Value.Trim(); var kind = b.Groups[2].Value.ToLowerInvariant();
            if (Generic.Contains(who) || Year().IsMatch(who) && who.Length <= 4) return Sentence(p);
            return (kind == "vip" ? "VIP" : Cap(kind)) + " by " + who;
        }
        if (string.Equals(p, "vip", StringComparison.OrdinalIgnoreCase)) return "VIP";
        if (Plain().IsMatch(p)) return Sentence(p);
        return "";
    }

    /// <summary>"Extended Mix" → "Extended mix": the first letter up, the rest as written but for whole capitalised words.</summary>
    static string Sentence(string p)
    {
        var words = p.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        for (var i = 1; i < words.Length; i++)
            if (Lowerable.Contains(words[i])) words[i] = words[i].ToLowerInvariant();
        var s = string.Join(' ', words);
        return s.Length == 0 ? s : char.ToUpper(s[0], CultureInfo.InvariantCulture) + s[1..];
    }

    // the words of a version that read in lower case after the first ("Acoustic Version" → "Acoustic version"); anything else, such as a place
    // in "Live at Glastonbury", stays as written
    static readonly HashSet<string> Lowerable = new(StringComparer.OrdinalIgnoreCase)
    {
        "mix", "edit", "version", "remix", "reverb", "cut", "dub", "instrumental", "acoustic", "radio", "extended", "original", "club", "live", "slowed", "sped", "up",
        "mono", "stereo", "demo", "unplugged", "vocal", "session", "sessions", "take", "recording", "edition", "remaster", "remastered", "single", "album",
    };
    static string Cap(string s) => s.Length == 0 ? s : char.ToUpperInvariant(s[0]) + s[1..];
}
