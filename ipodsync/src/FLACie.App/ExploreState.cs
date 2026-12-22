using FLACie.Core;

namespace FLACie.Server;

/// <summary>
/// The filters on Explore (Songs, Albums, Artists, Genres share them, so a choice carries from one tab to the next): a text filter,
/// the first letter, genre, decade, lossless or lossy, and how the list is sorted. Kept per browser tab.
/// </summary>
public sealed class ExploreState
{
    public string Query = "", Letter = "", Genre = "", Decade = "", Format = "", Depth = "", Rate = "", Codec = "", Kbps = "", Sort = "az";
    /// <summary>Where the songs come from ("jellyfin", "nas", "plex", "cloud"), from the Library page's source tiles (owner, 5 Dec).</summary>
    public string Source = "";
    /// <summary>True when the last list found nothing exactly for the text and is showing close matches instead (typos).</summary>
    /// <summary>How the Overview tab orders its songs and albums: best (as ranked or newest first), az, artist, new, year or long.</summary>
    public string OverviewSort = "best";
    public bool Fuzzy { get; private set; }
    /// <summary>For a typo search: the corrected words ("beyonce"), or "" when there is no better spelling to offer.</summary>
    public string Suggestion { get; private set; } = "";
    /// <summary>How many items matched the text in the list last built (to tell "close matches" from "nothing, even loosely").</summary>
    public int TextHits { get; private set; }
    public int Version { get; private set; }
    public event Action? Changed;

    public bool Filtering => Query.Length > 0 || Letter.Length > 0 || Genre.Length > 0 || Decade.Length > 0 || Format.Length > 0 || Depth.Length > 0 || Rate.Length > 0 || Codec.Length > 0 || Kbps.Length > 0 || Source.Length > 0;
    public void Touch() { Version++; Changed?.Invoke(); }
    public void Clear() { Query = Letter = Genre = Decade = Format = Depth = Rate = Codec = Kbps = Source = ""; Touch(); }

    /// <summary>Bit depths and sample-rate bands to filter by (from the real format of each file, see <see cref="FormatIndex"/>).</summary>
    public static readonly (string, string)[] DepthChoices = [("16", "16-bit"), ("24", "24-bit"), ("32", "32-bit")];
    public static readonly (string, string)[] RateChoices = [("lo", "Below 44.1 kHz"), ("44", "44.1 kHz"), ("48", "48 kHz"), ("88", "88.2 kHz"), ("96", "96 kHz"), ("176", "176.4 kHz"), ("192", "192 kHz and up")];
    static bool RateBand(int hz, string band) => band switch
    {
        "lo" => hz > 0 && hz < 44_000, "44" => hz is >= 44_000 and <= 44_200, "48" => hz is >= 47_900 and <= 48_100, "88" => hz is >= 88_000 and <= 88_300,
        "96" => hz is >= 95_900 and <= 96_100, "176" => hz is >= 176_000 and <= 176_500, "192" => hz >= 191_900, _ => true,
    };

    /// <summary>Audio codecs to filter by (the real codec when it has been read, else the file extension) and bit-rate bands (kbps, from the real format).</summary>
    public static readonly DropOption[] CodecChoices =
    [
        new("flac", "FLAC", "Lossless"), new("alac", "ALAC (Apple Lossless)", "Lossless"), new("wav", "WAV / PCM", "Lossless"), new("aiff", "AIFF", "Lossless"), new("ape", "APE", "Lossless"), new("wv", "WavPack", "Lossless"), new("dsd", "DSD", "Lossless"),
        new("mp3", "MP3", "Lossy"), new("aac", "AAC / M4A", "Lossy"), new("ogg", "Ogg Vorbis", "Lossy"), new("opus", "Opus", "Lossy"), new("wma", "WMA", "Lossy"),
        new("hires-flac", "Hi-Res FLAC", "Hi-Res"), new("hires-alac", "Hi-Res ALAC", "Hi-Res"), new("hires-wav", "Hi-Res WAV / PCM", "Hi-Res"),
    ];
    static bool CodecOk(Track t, string c) => c.StartsWith("hires-", StringComparison.Ordinal) ? CodecFamily(t) == c[6..] && QuickFormats.Of(t) == "HI-RES" : CodecFamily(t) == c;
    public static readonly DropOption[] KbpsChoices =
    [
        new("128", "128 kbps or lower", "Lossy range"), new("192", "129 to 192 kbps", "Lossy range"), new("256", "193 to 256 kbps", "Lossy range"), new("320", "257 to 320 kbps", "Lossy range"),
        new("700", "321 to 700 kbps", "Lossless range"), new("900", "701 to 900 kbps", "Lossless range"), new("1000", "901 to 1,000 kbps", "Lossless range"), new("1500", "1,001 to 1,500 kbps", "Lossless range"),
        new("2000", "1,501 to 2,000 kbps", "Lossless range"), new("3000", "2,001 to 3,000 kbps", "Lossless range"), new("4000", "3,001 to 4,000 kbps", "Lossless range"), new("5000", "4,001 to 5,000 kbps", "Lossless range"),
        new("max", "Above 5,000 kbps", "Lossless range"),
    ];
    static bool KbpsBand(int k, string band) => k > 0 && band switch
    {
        "128" => k <= 128, "192" => k is > 128 and <= 192, "256" => k is > 192 and <= 256, "320" => k is > 256 and <= 320, "700" => k is > 320 and <= 700,
        "900" => k is > 700 and <= 900, "1000" => k is > 900 and <= 1000, "1500" => k is > 1000 and <= 1500, "2000" => k is > 1500 and <= 2000,
        "3000" => k is > 2000 and <= 3000, "4000" => k is > 3000 and <= 4000, "5000" => k is > 4000 and <= 5000, "max" => k > 5000, _ => true,
    };
    /// <summary>The codec family of a song: "flac", "mp3", "aac" ... ("" when unknown).</summary>
    public static string CodecFamily(Track t)
    {
        var raw = FormatIndex.Current?.Get(t) is { Codec.Length: > 0 } f ? f.Codec : QuickFormats.Of(t);
        if (raw.Equals("hi-res", StringComparison.OrdinalIgnoreCase)) raw = System.IO.Path.GetExtension(t.Path ?? "").TrimStart('.');
        var c = raw.ToLowerInvariant();
        if (c.Contains("alac")) return "alac";
        if (c.Contains("flac")) return "flac";
        if (c.Contains("mp3") || c.Contains("mpeg") || c == "mp2") return "mp3";
        if (c.Contains("aac") || c.Contains("m4a") || c.Contains("mp4")) return "aac";
        if (c.Contains("opus")) return "opus";
        if (c.Contains("vorbis") || c.Contains("ogg") || c == "oga") return "ogg";
        if (c.Contains("wma") || c.Contains("asf")) return "wma";
        if (c.Contains("wavpack") || c == "wv") return "wv";
        if (c.Contains("pcm") || c.Contains("wav")) return "wav";
        if (c.Contains("aif")) return "aiff";
        if (c.Contains("ape") || c.Contains("monkey")) return "ape";
        if (c.Contains("dsd") || c.Contains("dsf") || c.Contains("dff")) return "dsd";
        return "";
    }

    /// <summary>"A".."Z", or "#" for anything that doesn't start with a letter.</summary>
    public static string LetterOf(string name)
    {
        var s = Matching.SortKey(name);
        var c = s.Length > 0 ? char.ToUpperInvariant(s[0]) : '#';
        return c is >= 'A' and <= 'Z' ? c.ToString() : "#";
    }

    // the real codec when it has been read, else the file extension
    static bool Lossless(Track t) => FormatIndex.Current?.Get(t) is { } f ? f.Lossless : MediaInfo.LosslessCodecs.Contains(QuickFormats.Of(t).ToLowerInvariant());
    static bool DepthOk(Track t, string d) => FormatIndex.Current?.Get(t) is { Depth: > 0 } f && f.Depth.ToString() == d;
    static bool KbpsOk(Track t, string b) => FormatIndex.Current?.Get(t) is { Kbps: > 0 } f && KbpsBand(f.Kbps, b);
    static bool RateOk(Track t, string b) => FormatIndex.Current?.Get(t) is { Rate: > 0 } f && RateBand(f.Rate, b);
    static string DecadeOf(int year) => year >= 1900 ? (year / 10 * 10) + "s" : "";

    /// <summary>Keeps the items whose text matches the search words: exactly (punctuation and accents ignored) or, only when nothing at all matches that way, within a few typos.</summary>
    IEnumerable<T> Text<T>(IEnumerable<T> src, Func<T, string[]> fields)
    {
        var words = Matching.SearchWords(Query);
        var all = src.ToList();
        Fuzzy = false; Suggestion = ""; TextHits = all.Count;
        if (words.Count == 0) return all;
        var exact = all.Where(i => Matching.SearchHit(words, fields(i))).ToList();
        Fuzzy = exact.Count == 0 && all.Count > 0;
        if (!Fuzzy) { TextHits = exact.Count; return exact; }
        var close = all.Where(i => Matching.FuzzyHit(words, fields(i))).ToList();
        TextHits = close.Count;
        Suggestion = Matching.Suggest(words, close.Select(fields));
        return close;
    }

    bool Match(Track t) =>
        (Genre.Length == 0 || GenreParts.Has(t.Genre, Genre))
        && (Decade.Length == 0 || DecadeOf(t.Year) == Decade)
        && (Format.Length == 0 || (Format == "hires" ? QuickFormats.Of(t) == "HI-RES" : (Format == "lossless") == Lossless(t)))
        && (Depth.Length == 0 || DepthOk(t, Depth))
        && (Rate.Length == 0 || RateOk(t, Rate))
        && (Codec.Length == 0 || CodecOk(t, Codec))
        && (Kbps.Length == 0 || KbpsOk(t, Kbps))
        && (Source.Length == 0 || t.Source.ToString().Equals(Source, StringComparison.OrdinalIgnoreCase));

    /// <summary>The filter choices (genre, decade, quality, codec, bit rate, bit depth, sample rate) without the text: so Search can narrow its results with the same chips.</summary>
    public bool Allows(Track t) => Match(t);
    /// <summary>Any of those filter choices is on (the text, letter and sort do not count).</summary>
    public bool AnyFilter => Genre.Length + Decade.Length + Format.Length + Depth.Length + Rate.Length + Codec.Length + Kbps.Length > 0;

    public List<Track> Songs(Library lib)
    {
        var l = Text(lib.Songs.Where(t => (Letter.Length == 0 || LetterOf(t.Title) == Letter) && Match(t)), t => [t.Title, t.Artist, t.Album]);
        return (Sort switch
        {
            "za" => l.OrderByDescending(t => Matching.SortKey(t.Title)),
            "artist" => l.OrderBy(t => Matching.SortKey(t.Artist)).ThenBy(t => t.Album).ThenBy(t => t.DiscNo).ThenBy(t => t.TrackNo),
            "new" => l.OrderByDescending(t => t.AddedMs),
            "year" => l.OrderByDescending(t => t.Year),
            "oldest" => l.Where(t => t.Year > 0).OrderBy(t => t.Year),
            "long" => l.OrderByDescending(t => t.DurationMs),
            _ => l,
        }).ToList();
    }

    public List<Group> Albums(Library lib)
    {
        var l = Text(lib.Albums.Where(g => (Letter.Length == 0 || LetterOf(g.Name) == Letter) && g.Tracks.Any(Match)),
            g => [g.Name, g.Tracks[0].AlbumArtist.Length > 0 ? g.Tracks[0].AlbumArtist : g.Tracks[0].Artist]);
        return (Sort switch
        {
            "za" => l.OrderByDescending(g => Matching.SortKey(g.Name)),
            "artist" => l.OrderBy(g => Matching.SortKey(g.Tracks[0].AlbumArtist.Length > 0 ? g.Tracks[0].AlbumArtist : g.Tracks[0].Artist)).ThenBy(g => g.Tracks.Max(t => t.Year)),
            "new" => l.OrderByDescending(g => g.Tracks.Max(t => t.AddedMs)),
            "year" => l.OrderByDescending(g => g.Tracks.Max(t => t.Year)),
            "oldest" => l.Where(g => g.Tracks.Any(t => t.Year > 0)).OrderBy(g => g.Tracks.Where(t => t.Year > 0).Min(t => t.Year)),
            "long" => l.OrderByDescending(g => g.Tracks.Count),
            _ => l,
        }).ToList();
    }

    public List<Group> Artists(Library lib)
    {
        var l = Text(lib.Artists.Where(g => (Letter.Length == 0 || LetterOf(g.Name) == Letter) && g.Tracks.Any(Match)), g => [g.Name]);
        return (Sort switch
        {
            "za" => l.OrderByDescending(g => Matching.SortKey(g.Name)),
            "long" or "new" => l.OrderByDescending(g => g.Tracks.Count),
            _ => l,
        }).ToList();
    }

    public List<Group> Genres(Library lib)
    {
        var l = Text(lib.Songs.Where(t => t.Genre.Length > 0 && Match(t) && (Letter.Length == 0 || LetterOf(t.Genre) == Letter)), t => [t.Genre])
            .GroupBy(t => t.Genre.Trim(), StringComparer.OrdinalIgnoreCase)
            .Select(g => new Group(g.Key, g.ToList(), g.Select(t => t.ArtKey).FirstOrDefault(k => k is not null)));
        return (Sort == "az" ? l.OrderBy(g => Matching.SortKey(g.Name)) : Sort == "za" ? l.OrderByDescending(g => Matching.SortKey(g.Name)) : l.OrderByDescending(g => g.Tracks.Count).ThenBy(g => g.Name)).ToList();
    }

    /// <summary>F26.3: tags that are no genre ("Genre", "Other", "Unknown"...), never offered as one.</summary>
    public static readonly HashSet<string> NoGenre = new(StringComparer.OrdinalIgnoreCase) { "genre", "other", "others", "unknown", "misc", "miscellaneous", "none", "n/a", "various", "default", "general" };

    /// <summary>Genres and decades to offer in the pickers, from what the library actually holds.</summary>
    public static FilterChoices Choices(Library lib) => choices.GetValue(lib, l =>
    {
        var genres = l.Songs.Where(t => t.Genre.Length > 0 && !NoGenre.Contains(t.Genre.Trim())).GroupBy(t => t.Genre.Trim(), StringComparer.OrdinalIgnoreCase).Where(g => g.Count() >= 3).OrderBy(g => g.Key).ToList();
        return new(genres.Select(g => g.Key).ToList(), l.Songs.Select(t => DecadeOf(t.Year)).Where(d => d.Length > 0).Distinct().OrderByDescending(d => d).ToList(),
            genres.OrderByDescending(g => g.Count()).Take(10).Select(g => g.Key).ToList());
    });
    // worked out once for a library and kept as long as it is (3y7: each of the list pages went through every song for this, twice, on every visit)
    static readonly System.Runtime.CompilerServices.ConditionalWeakTable<Library, FilterChoices> choices = new();
    /// <summary>What the pickers offer: the genres with three songs or more, the decades, and the ten biggest genres.</summary>
    public sealed record FilterChoices(List<string> Genres, List<string> Decades, List<string> TopGenres);
}

/// <summary>One choice in a <see cref="Components.Shared.Dropdown"/>: the value stored, the text shown, and an optional group heading.</summary>
public sealed record DropOption(string Value, string Text, string? Group = null);
