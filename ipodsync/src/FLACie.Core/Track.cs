using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace FLACie.Core;

public enum TrackSource { Jellyfin, Nas, Local, Cloud }

/// <summary>One song from one source. <see cref="Path"/> is the same string the Android app stores in playlists and
/// favourites (a Jellyfin stream URL, an smb:// URL or a local path), so the shared profile matches across devices.</summary>
public sealed record Track(
    string Path, string Title, string Artist, string Album, string AlbumArtist, int TrackNo, int DiscNo,
    long DurationMs, int Year, string? ArtKey, long AddedMs, TrackSource Source, string? FilePath = null, string? JellyfinId = null, string Genre = "", long Size = 0, string OrigTitle = "", double? GainDb = null,
    // the blur hash Jellyfin works out from the song's own picture: the same picture in two files has the same one (CoverVetting, queue item 7)
    string? PictureHash = null)
{
    /// <summary>Worked out once per song (Quick picks asks for it of every song in the library, several times).</summary>
    public string AlbumKey => albumKeys.GetValue(this, t => Matching.PrimaryArtist(t.AlbumArtist.Length > 0 ? t.AlbumArtist : t.Artist) + "|" + Matching.AlbumGroup(t.Album));
    /// <summary>The disc it is on; a file that does not say is on the first (4x8: Discovery began with songs 3 and 5, whose files name no disc).</summary>
    [System.Text.Json.Serialization.JsonIgnore] public int Disc => Math.Max(1, DiscNo);
    /// <summary>Whose page this song is on: the album's artist, or its own where the album says "Various Artists" or nothing (nobody's page; 4n1). The same choice as the
    /// library's own list of artists makes, so the page is there.</summary>
    public string PageArtist => DjText.NoName(AlbumArtist) ? Artist : AlbumArtist;
    static readonly System.Runtime.CompilerServices.ConditionalWeakTable<Track, string> albumKeys = new();
}

public sealed record Group(string Name, IReadOnlyList<Track> Tracks, string? ArtKey);

/// <summary>Ported from the Android app (library/Track.kt, Library.kt) so both merge and search the same way.</summary>
public static partial class Matching
{
    [GeneratedRegex(@"\s*[(\[](feat\.?|ft\.?|featuring|with)\s[^)\]]*[)\]]", RegexOptions.IgnoreCase)] private static partial Regex FeatParen();
    [GeneratedRegex(@"\s+(feat\.?|ft\.?|featuring)\s.*$", RegexOptions.IgnoreCase)] private static partial Regex FeatTail();
    [GeneratedRegex(@"[^\p{L}\p{N}]+")] private static partial Regex NonAlnum();
    [GeneratedRegex(@"\s*(;|,|&|/|\s+x\s+|\s+(feat\.?|ft\.?|featuring|with)\s+)\s*", RegexOptions.IgnoreCase)] private static partial Regex ArtistSplit();
    [GeneratedRegex(@"[(\[][^)\]]*[)\]]")] private static partial Regex Edition();
    [GeneratedRegex(@"/Audio/([0-9a-fA-F]{32})/")] private static partial Regex JellyfinItem();

    public static string NormTitle(string s) => NonAlnum().Replace(FeatTail().Replace(FeatParen().Replace(Composed(s), ""), "").ToLowerInvariant(), " ").Trim();

    /// <summary>An accent written as two characters (e and its accent, as a Mac names files) as the one letter it is.</summary>
    static string Composed(string s) { try { return s.Normalize(NormalizationForm.FormC); } catch (ArgumentException) { return s; } }   // (half a character: a broken file name)

    /// <summary>The title a song is known by: a title of signs only ("???", an emoji) is those signs, not nothing (all of an artist's were taken for one song).</summary>
    static string TitleOrSigns(string title) => NormTitle(title) is { Length: > 0 } n ? n : Composed(title).Trim().ToLowerInvariant();

    /// <summary>Just the lead artist, lower-case, with a leading "The" dropped ("The Black Eyed Peas" = "Black Eyed Peas").</summary>
    /// <summary>The main credit, lower case, no punctuation. Remembered per spelling (a library has a few thousand), as Home asks for it for every song.</summary>
    public static string PrimaryArtist(string s)
    {
        if (s.Length == 0) return "";
        if (primaryArtists.TryGetValue(s, out var known)) return known;
        var p = PrimaryArtistOf(s);
        // ConcurrentDictionary.Count takes every lock, which made this hot call slow (a 20,000 play log spent most of its scoring time here); a plain counter is enough for the cap
        if (Volatile.Read(ref primaryCount) < 50_000 && primaryArtists.TryAdd(s, p)) Interlocked.Increment(ref primaryCount);
        return p;
    }
    static readonly System.Collections.Concurrent.ConcurrentDictionary<string, string> primaryArtists = new();
    static int primaryCount;
    static string PrimaryArtistOf(string s)
    {
        var first = ArtistSplit().Split(s).FirstOrDefault(p => !string.IsNullOrWhiteSpace(p)) ?? "";
        var a = string.Join(' ', NonAlnum().Replace(Composed(first).ToLowerInvariant(), " ").Split(' ', StringSplitOptions.RemoveEmptyEntries));
        return a.StartsWith("the ") && a.Length > 4 ? a[4..] : a;
    }

    public static string MatchKey(string title, string artist) => TitleOrSigns(title) + "|" + PrimaryArtist(artist);

    /// <summary>
    /// An imported song and a file that is the same song under a longer or shorter title (owner, 6 Nov: Spotify's "…" is the
    /// "Scatman" that was downloaded, "…" is "No Coke"): the artist the same once spacing and "&amp;"/"+"…" - ", or one the other's start by whole words (two at least).
    /// </summary>
    public static bool SameSongLoosely(string title, string artist, Track t)
    {
        static string A(string s) { var a = NonAlnum().Replace(s.ToLowerInvariant().Replace("&", " ").Replace("+", " ").Replace(" and ", " "), ""); return a.StartsWith("the") && a.Length > 3 ? a[3..] : a; }
        static string Core(string s) => NormTitle(Bracketed().Replace(s.Split(" - ")[0], " "));
        if (A(artist) != A(t.Artist) && A(artist) != A(t.AlbumArtist)) return false;
        // another mix, vocal or live recording is not this song (owner, 12 Nov: "…" stood in for "Dreamer"); a radio edit,
        // a 7" mix or a remaster is
        if (Recording(title) != Recording(t.Title)) return false;
        var x = Core(title); var y = Core(t.Title);
        if (x.Length == 0 || y.Length == 0) return false;
        if (x == y) return true;
        var (shorter, longer) = x.Length <= y.Length ? (x, y) : (y, x);
        return shorter.Contains(' ') && longer.StartsWith(shorter + " ", StringComparison.Ordinal);
    }

    [GeneratedRegex(@"[(\[][^)\]]*[)\]]")] private static partial Regex Bracketed();
    [GeneratedRegex(@"[(\[]([^)\]]*)[)\]]")] private static partial Regex BracketedPart();
    [GeneratedRegex(@"\b(?:mix|remix|vocal|dub|live|acoustic|instrumental|club|extended|rework|bootleg|vip|unplugged|demo|karaoke|a ?cappella|acapella|reprise|re-?original|re-?recorded|version)\b", RegexOptions.IgnoreCase)]
    private static partial Regex OtherRecording();
    [GeneratedRegex(@"^\s*(?:\d{4}\s+)?(?:(?:digital(?:ly)?\s+)?remaster(?:ed)?(?:\s+version)?|(?:radio|single|album|original|short|video)\s+(?:edit|mix|version)|7\s*(?:''|""|”|-?\s*inch)\s*(?:single\s+)?(?:mix|edit|version)?|mono|stereo|explicit|clean|edit)(?:\s+\d{4})?\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex PlainNote();

    /// <summary>Which recording a title names, from its bracketed and " - " parts: "" for the song itself (a radio edit, a 7" mix, a remaster count as
    /// that), else those parts ("janice robinson vocal" for "Dreamer (Janice Robinson Vocal)" and "Dreamer - Janice Robinson Vocal" alike).</summary>
    public static string Recording(string title)
    {
        var parts = new List<string>();
        foreach (Match m in BracketedPart().Matches(title)) parts.Add(m.Groups[1].Value);
        var dash = title.IndexOf(" - ", StringComparison.Ordinal);
        if (dash > 0) parts.AddRange(BracketedPart().Replace(title[(dash + 3)..], " ").Split(" - "));
        var tags = parts.Where(p => OtherRecording().IsMatch(p) && !PlainNote().IsMatch(p)).Select(NormTitle).Where(p => p.Length > 0).Distinct().Order();
        return string.Join("/", tags);
    }

    [GeneratedRegex(@"\b(?:greatest\s+hits|best\s+of|the\s+singles|singles\s+\d|collection|anthology|essential|ultimate|hits\s+hits|anthems|now\s+that'?s\s+what|the\s+very\s+best|gold(?:\s+collection)?$|\d+\s+(?:golden\s+)?(?:greats|hits)|classics|story|produced\s+by|presents\s+the\s+best)\b|[(\[]\s*(?:cd|disc)\s*\d+\s*[)\]]", RegexOptions.IgnoreCase)]
    private static partial Regex CompilationName();

    /// <summary>A best-of or various-artists compilation ("Their Law: The Singles 1990-2005 [CD1]", "Greatest Hits", "Now That's What I Call Music!"):
    /// where one copy of a song is meant, the copy on its own album is chosen over it (owner, 13 Nov: Voodoo People showed the singles collection's cover).</summary>
    public static bool IsCompilation(Track t) =>
        PrimaryArtist(t.AlbumArtist) is "various artists" or "various" or "va" || CompilationName().IsMatch(t.Album);

    /// <summary>The copy to use when two files are the same song: the one on its own album over one on a compilation, else the first.</summary>
    public static bool Prefer(Track candidate, Track current) => IsCompilation(current) && !IsCompilation(candidate);

    /// <summary>An album name that is a best-of or a compilation ("Greatest Hits", "Now That's What I Call Music!").</summary>
    public static bool IsCompilationName(string album) => CompilationName().IsMatch(album);

    /// <summary>The song whatever the version: its title without what is in brackets or after " - ", and its lead artist ("Dreamer", "…" and "Dreamer (Janice Robinson Vocal)" by Livin' Joy are one song). Autoplay plays one version of a song (owner, 12 Nov: it played all three in a row).</summary>
    public static string SongKey(string title, string artist)
    {
        var core = NormTitle(Bracketed().Replace(title.Split(" - ")[0], " "));
        return (core.Length > 0 ? core : TitleOrSigns(title)) + "|" + PrimaryArtist(artist);
    }

    /// <summary>
    /// What a queue calls one song (4j7, 25 Dec): its title without brackets, without what follows " - ", and without a version written plainly behind it
    /// ("Dreamer Extended Mix"), whoever it is credited to: a remix often stands under the remixer's name, so <see cref="SongKey(string, string)"/> took it for
    /// another song and it was played right after the song itself. Two different songs with one title are held apart too, which costs a queue nothing.
    /// Only for what plays next: search, albums and "other versions" go by SongKey.
    /// </summary>
    public static string TuneKey(string title)
    {
        var core = SongKey(title, ""); core = core[..core.LastIndexOf('|')];
        var bare = VersionTail().Replace(core, "");
        return bare.Length > 0 ? bare : core;
    }
    /// <summary>One piece on an album, whatever its version (4j7): as <see cref="TuneKey(string)"/>, but only what names a version is left out. "Symphony No. 5 - I. Allegro"
    /// and "- II. Andante", "Part 1" and "Part 2" and a book's chapters are pieces of their own, and each has to follow the one before it.</summary>
    public static string PieceKey(string title)
    {
        var left = BracketedPart().Replace(FeatHere().Replace(title.Replace(" – ", " - ").Replace(" — ", " - "), ""), m => VersionNote(m.Groups[1].Value) ? " " : m.Value).Split(" - ");
        var core = NormTitle(string.Join(" ", left.Where((p, i) => i == 0 || !VersionNote(p))));
        var bare = VersionTail().Replace(core, "");
        return bare.Length > 0 ? bare : core.Length > 0 ? core : TitleOrSigns(title);
    }
    /// <summary>What a bracket or the words after " - " say of a version. "Live and Let Die" in a medley, "Club Tropicana" and a "Reprise" are pieces, not notes.</summary>
    static bool VersionNote(string part) => PlainNote().IsMatch(part) || PieceNote().IsMatch(part);
    [GeneratedRegex(@"\s+(?:feat\.?|ft\.?|featuring)\s[^(\[]*?(?=\s*[(\[]|\s-\s|$)", RegexOptions.IgnoreCase)] private static partial Regex FeatHere();
    /// <summary>Titles an album gives to several pieces: two interludes are not one song.</summary>
    public static bool NoNameOfItsOwn(string pieceKey) => PlainPiece().IsMatch(pieceKey);
    [GeneratedRegex(@"^(?:intro|outro|interlude|skit|prelude|untitled|hidden track|track \d+)$")] private static partial Regex PlainPiece();
    [GeneratedRegex(@"\b(?:re?mix(?:ed)?|dub|acoustic|instrumental|extended|rework|bootleg|vip|unplugged|demo|karaoke|a ?cappella|acapella|re-?original|re-?recorded|version|edit|sped[ -]up|slowed|nightcore)\b|\bvocal\s*$|^\s*(?:original|club)\s*$|^\s*live(?:\s+(?:version|session|\d.*))?\s*$|\blive\s+(?:at|in|from|on)\b|\blive\s*$", RegexOptions.IgnoreCase)] private static partial Regex PieceNote();

    public static string TuneKey(Track t) => tuneKeys.GetValue(t, x => TuneKey(x.Title));
    static readonly System.Runtime.CompilerServices.ConditionalWeakTable<Track, string> tuneKeys = new();
    [GeneratedRegex(@"(?:\s+(?:extended|radio|club|original|single|album|short|video|vocal|dance|house|main|full|long|\d+|inch|dub|mix|remix|instrumental|acoustic))*\s+(?:mix|remix|edit|dub|version|instrumental|acoustic|rework|bootleg|vip)$")]
    private static partial Regex VersionTail();

    /// <summary>The artist whose folder the file is in ("…/The Free/The Free - Lover On The Line.flac" -> "free"), as <see cref="PrimaryArtist"/> spells it,
    /// or "": a download filed under its artist whose tag names a compilation ("90's Eurodance") is still that artist's song (owner, 7 Nov).</summary>
    public static string FolderArtist(Track t)
    {
        var parts = (t.FilePath ?? "").Replace('\\', '/').Split('/', StringSplitOptions.RemoveEmptyEntries);
        return parts.Length < 2 ? "" : PrimaryArtist(parts[^2]);
    }
    /// <summary>Worked out once per song and remembered (a song never changes; `with` makes a new one): Home asked for it tens of thousands of times each
    /// time it opened, and with the owner's 11,000 songs that alone was most of the 1-2 s Home took.</summary>
    public static string MatchKey(Track t) => matchKeys.GetValue(t, x => MatchKey(x.Title, x.Artist));
    static readonly System.Runtime.CompilerServices.ConditionalWeakTable<Track, string> matchKeys = new();
    /// <summary><see cref="SongKey(string, string)"/> of a song, worked out once (the engine asks it of every song in the library on every pick).</summary>
    public static string SongKey(Track t) => songKeys.GetValue(t, x => SongKey(x.Title, x.Artist));
    static readonly System.Runtime.CompilerServices.ConditionalWeakTable<Track, string> songKeys = new();
    public static string AlbumNorm(string album) => new(Edition().Replace(Composed(album).ToLowerInvariant(), "").Where(char.IsLetterOrDigit).ToArray());
    /// <summary>What makes two albums of one artist the same one in the lists (4w3, 28 Dec): <see cref="AlbumNorm"/>, and also without an edition written behind a colon or
    /// a dash ("Thriller - Special Edition"), "- Single" and "- EP", and a ripper's "CD" at the end. A name of signs only ("+", "( love, )") is those signs: it was nothing,
    /// so all of an artist's were one album. The phone's albumGroup is the same.</summary>
    public static string AlbumGroup(string album)
    {
        var s = Edition().Replace(Composed(album).ToLowerInvariant(), "").Trim();
        for (var i = 0; i < 3 && AlbumTail().Match(s) is { Success: true, Index: > 0 } m; i++) s = s[..m.Index].TrimEnd();
        var norm = new string(s.Where(char.IsLetterOrDigit).ToArray());
        return norm.Length > 0 ? norm : new(Composed(album).ToLowerInvariant().Where(c => !char.IsWhiteSpace(c)).ToArray());
    }
    [GeneratedRegex(@"\s*[-–—:,]\s*(?:the\s+)?(?:\d+(?:st|nd|rd|th)\s+anniversary\s*(?:(?:special|limited|super|deluxe|expanded|collector['’]?s|remastered|anniversary|bonus track)\s*)*|(?:(?:special|limited|super|deluxe|expanded|collector['’]?s|remastered|anniversary|bonus track)\s*)+)(?:edition|version)?$|\s*[-–—]\s*(?:single|ep)$|\s+(?:cds|cdm|cd)$")] private static partial Regex AlbumTail();
    public static string MergeKey(Track t) => MatchKey(t) + "|" + AlbumNorm(t.Album);

    public static string? JellyfinIdIn(string path) { var m = JellyfinItem().Match(path); return m.Success ? m.Groups[1].Value : null; }

    /// <summary>The same file seen through different sources (the NAS share and Jellyfin's view of it): last three path
    /// segments, decoded and lower-cased.</summary>
    public static string? FileKey(Track t)
    {
        var p = t.Source switch { TrackSource.Jellyfin => t.FilePath, TrackSource.Nas => t.Path, _ => null };
        if (string.IsNullOrWhiteSpace(p)) return null;
        string decoded;
        try { decoded = Uri.UnescapeDataString(p); } catch { decoded = p; }
        var segs = decoded.Replace('\\', '/').Split('/', StringSplitOptions.RemoveEmptyEntries);
        return segs.Length < 2 ? null : string.Join('/', segs.TakeLast(3)).ToLowerInvariant();
    }

    // ---- search: "scream and shout will i am" finds "Scream & Shout" by will.i.am ----

    public static IReadOnlyList<string> SearchWords(string query) =>
        Fold(query).Split(' ').Select(w => new string(w.Where(char.IsLetterOrDigit).ToArray())).Where(w => w.Length > 0).ToList();

    public static bool SearchHit(IReadOnlyList<string> words, params string[] fields)
    {
        if (words.Count == 0) return false;
        var hay = new string(Fold(string.Join(' ', fields)).Where(char.IsLetterOrDigit).ToArray());
        return words.All(hay.Contains);
    }

    /// <summary>
    /// Typo-tolerant version of <see cref="SearchHit"/>: every query word must be inside the text, or within a couple of typos of a word in it
    /// ("beyonse" finds Beyoncé, "metalica" Metallica, "daft pnuk" Daft Punk; transposed letters count as one typo). Short words (3 letters or fewer)
    /// stay exact, 4 to 7 letters allow one typo, 8 or more allow two. Meant as the fallback when nothing matches exactly.
    /// </summary>
    public static bool FuzzyHit(IReadOnlyList<string> words, params string[] fields)
    {
        if (words.Count == 0) return false;
        var folded = Fold(string.Join(' ', fields));
        var hay = LettersOnly(folded);
        List<string>? tokens = null;
        foreach (var w in words)
        {
            if (hay.Contains(w)) continue;
            var tol = TyposFor(w);
            if (tol == 0) return false;
            if (tokens is null) { tokens = []; foreach (var x in folded.Split(' ', StringSplitOptions.RemoveEmptyEntries)) if (LettersOnly(x) is { Length: > 0 } l) tokens.Add(l); }
            var ok = false;
            foreach (var t in tokens)
            {
                if (Near(w, t, tol)) { ok = true; break; }
            }
            if (!ok) return false;
        }
        return true;
    }

    static int TyposFor(string w) => w.Length <= 3 ? 0 : w.Length <= 7 ? 1 : 2;
    /// <summary>The whole word, or its start (a word still being typed: "metalic" against "metallica"), within [tol] typos.</summary>
    static bool Near(string w, string t, int tol) => Math.Abs(t.Length - w.Length) <= tol + 2
        && (Typos(w, t, tol) <= tol || (t.Length > w.Length && Typos(w, t.AsSpan(0, w.Length), tol) <= tol));

    /// <summary><see cref="FuzzyHit"/> for a song, album or artist whose words are kept for searching: nothing is taken apart again (4i2, 24 Dec).</summary>
    public static bool FuzzyHit(IReadOnlyList<string> words, SearchRank.Doc d)
    {
        if (words.Count == 0) return false;
        foreach (var w in words)
        {
            if (d.All.Contains(w, StringComparison.Ordinal)) continue;
            var tol = TyposFor(w);
            if (tol == 0 || !(Any(d.Title) || Any(d.Artist) || Any(d.Album))) return false;
            bool Any(string[] tokens) { foreach (var t in tokens) if (Near(w, t, tol)) return true; return false; }
        }
        return true;
    }

    /// <summary>
    /// "Did you mean ...?": for a search that only matched with typos, the words of the results that are closest to what was typed
    /// (the most common spelling wins). Returns the corrected words joined, or "" when no word needed correcting.
    /// </summary>
    public static string Suggest(IReadOnlyList<string> words, IEnumerable<string[]> results)
    {
        var sample = results.Take(300).Select(f => Fold(string.Join(' ', f)).Split(' ', StringSplitOptions.RemoveEmptyEntries)
            .Select(x => new string(x.Where(char.IsLetterOrDigit).ToArray())).Where(x => x.Length > 0).Distinct().ToList()).ToList();
        var outWords = new List<string>(words.Count); var changed = false;
        foreach (var w in words)
        {
            var tol = w.Length <= 3 ? 0 : w.Length <= 7 ? 1 : 2;
            if (tol == 0 || sample.Any(toks => toks.Contains(w))) { outWords.Add(w); continue; }
            var best = ""; var bestCount = 0; var bestDist = int.MaxValue;
            var counts = new Dictionary<string, int>();
            foreach (var toks in sample)
                foreach (var t in toks)
                {
                    if (Math.Abs(t.Length - w.Length) > tol + 2) continue;
                    var d = Typos(w, t, tol);
                    if (d > tol && t.Length > w.Length) d = Typos(w, t[..w.Length], tol);
                    if (d > tol) continue;
                    counts[t] = counts.GetValueOrDefault(t) + 1;
                    var c = counts[t];
                    if (c > bestCount || (c == bestCount && d < bestDist)) { best = t; bestCount = c; bestDist = d; }
                }
            if (best.Length > 0) { outWords.Add(best); changed = true; } else outWords.Add(w);
        }
        return changed ? string.Join(' ', outWords) : "";
    }

    /// <summary>Edit distance counting a swap of two neighbouring letters as one change; gives up (returns more than <paramref name="max"/>) early.</summary>
    private static int Typos(ReadOnlySpan<char> a, ReadOnlySpan<char> b, int max)
    {
        if (Math.Abs(a.Length - b.Length) > max) return max + 1;
        var n = b.Length + 1; Span<int> all = n <= 64 ? stackalloc int[3 * n] : new int[3 * n]; all.Clear();
        var prev2 = all[..n]; var prev = all[n..(2 * n)]; var cur = all[(2 * n)..];
        for (var j = 0; j <= b.Length; j++) prev[j] = j;
        for (var i = 1; i <= a.Length; i++)
        {
            cur[0] = i; var best = cur[0];
            for (var j = 1; j <= b.Length; j++)
            {
                var cost = a[i - 1] == b[j - 1] ? 0 : 1;
                var v = Math.Min(Math.Min(prev[j] + 1, cur[j - 1] + 1), prev[j - 1] + cost);
                if (i > 1 && j > 1 && a[i - 1] == b[j - 2] && a[i - 2] == b[j - 1]) v = Math.Min(v, prev2[j - 2] + 1);
                cur[j] = v; if (v < best) best = v;
            }
            if (best > max) return max + 1;
            var free = prev2; prev2 = prev; prev = cur; cur = free;
        }
        return prev[b.Length];
    }

    static string LettersOnly(string s)
    {
        var n = 0; foreach (var c in s) if (char.IsLetterOrDigit(c)) n++;
        return n == s.Length ? s : string.Create(n, s, static (to, from) => { var i = 0; foreach (var c in from) if (char.IsLetterOrDigit(c)) to[i++] = c; });
    }

    private static string Fold(string s)
    {
        // (plain letters have no accents to take apart: most names, and a search with a typo asks this of every song; 4i2)
        if (System.Text.Ascii.IsValid(s)) { s = s.ToLowerInvariant(); return s.AsSpan().IndexOfAny('&', '+') < 0 ? s : s.Replace("&", " and ").Replace("+", " and "); }
        var d = s.ToLowerInvariant().Replace("&", " and ").Replace("+", " and ").Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(d.Length);
        foreach (var c in d) if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark) sb.Append(c);
        return sb.ToString();
    }

    public static string SortKey(string s)
    {
        var t = s.Trim();
        foreach (var a in new[] { "the ", "a ", "an " }) if (t.StartsWith(a, StringComparison.OrdinalIgnoreCase)) return t[a.Length..].ToLowerInvariant();
        return t.ToLowerInvariant();
    }
}

/// <summary>How a song's source is named on screen. A song that was just downloaded is played straight from the user's server (the file mover) while
/// Jellyfin has not scanned it yet; that is called a "new download", and it turns into a normal Jellyfin song at the next library scan. The same words are
/// used on the phone (Android: SourceLabel).</summary>
public static class SourceLabel
{
    /// <summary>The badge in song lists.</summary>
    public const string NewDownload = "Streaming";
    /// <summary>The source line in Now Playing and the Info panel for a new download.</summary>
    public const string StreamingFromNewDownload = "Streaming";
    // the source by its name again (owner, 5 Dec: "…")
    public static string Short(TrackSource s) => s switch { TrackSource.Nas => "NAS", TrackSource.Cloud => NewDownload, _ => s.ToString() };
    public const string StreamingHint = "A song you just downloaded, played straight from your server while it is filed into the library. After the next Jellyfin scan it becomes a normal library song.";
    /// <summary>The source named in the full-screen player's pill and the Info panel: "Streaming" for a new download, or the plain source.</summary>
    public static string PlayingFrom(TrackSource s) => s == TrackSource.Cloud ? StreamingFromNewDownload : Short(s);
    /// <summary>The small line above the full-screen player: "Playing from NAS", or for a new download the same words as its pill (no "Playing from Streaming from ...").</summary>
    public static string PlayingFromLine(TrackSource s) => s == TrackSource.Cloud ? StreamingFromNewDownload : "Playing from " + Short(s);
}
