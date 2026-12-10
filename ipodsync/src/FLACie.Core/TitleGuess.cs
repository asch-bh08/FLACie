using System.Text.RegularExpressions;

namespace FLACie.Core;

/// <summary>
/// The real artist and title of a song saved with an uploader's tags (owner, 10 Dec: "Fancy by Iggy Azalea feat. Charli XCX" by "Matthew Ybarra 1",
/// album "Unknown Album", showed a made-up "MY" cover): "Title by Artist" and "Artist - Title" in the title are read, video noise ("Official Video",
/// "[HD]", "Lyrics") and featured artists are dropped, a remix note is kept. The cover lookups ask with each guess in turn, best first, the tags last.
/// </summary>
public static partial class TitleGuess
{
    [GeneratedRegex(@"\s*[(\[](?:official\s*(?:music\s*)?(?:video|audio|lyric video|visualizer)|lyrics?(?:\s*video)?|audio|hd|hq|4k|explicit|clean|visualizer|music video)[)\]]", RegexOptions.IgnoreCase)]
    private static partial Regex Noise();
    [GeneratedRegex(@"\s*(?:[(\[]\s*)?\b(?:feat|ft|featuring)\b\.?[^()\[\]]*?(?:[)\]]|(?=\s*[(\[])|$)", RegexOptions.IgnoreCase)]
    private static partial Regex Featuring();
    [GeneratedRegex(@"^(?<t>.+?)\s+by\s+(?<a>[^()\[\]]+?)\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex By();

    static string Clean(string s) => Regex.Replace(Featuring().Replace(Noise().Replace(s, ""), ""), @"\s{2,}", " ").Trim(' ', '-', '–', '|');

    /// <summary>(artist, title) pairs to look a cover up by, best first: guesses read from the title, then the tags themselves (cleaned).</summary>
    public static List<(string Artist, string Title)> Candidates(string artist, string title)
    {
        var out_ = new List<(string, string)>();
        void Add(string a, string t) { a = Clean(a); t = Clean(t); if (a.Length > 0 && t.Length > 0 && !out_.Contains((a, t))) out_.Add((a, t)); }
        var bare = Noise().Replace(title, "").Trim();
        // "Artist - Title": the title tag names the artist (YouTube's own way of naming uploads)
        var dash = bare.Split([" - ", " – ", " | "], 2, StringSplitOptions.TrimEntries);
        if (dash.Length == 2 && dash[0].Length > 0 && dash[1].Length > 0) Add(dash[0], dash[1]);
        // "Title by Artist"
        if (By().Match(Featuring().Replace(bare, "")) is { Success: true } m) Add(m.Groups["a"].Value, m.Groups["t"].Value);
        Add(artist, title);
        return out_;
    }
}
