namespace FLACie.Core;

/// <summary>
/// How the search page lays out what it found (owner, 25 Nov: "…" showed playlists and downloads before the song the library has). The
/// song asked for comes first; the catalog ("…") comes last, and when the library already has the song asked for, the catalog's
/// copies of it (remixes, live takes, karaoke, other singers' covers) are folded under one small line instead of filling rows.
/// The phone has the same rules in SearchLayout.kt.
/// </summary>
public static class SearchLayout
{
    /// <summary>The covers a list is shown with: one from each of its first albums, up to four (a song's own picture where it has no album), so four songs
    /// of one album are not the same cover four times.</summary>
    public static List<string> Covers(IEnumerable<Track> tracks) =>
        tracks.Where(t => t.ArtKey is not null).DistinctBy(t => t.Album.Length > 0 ? t.AlbumKey : t.ArtKey).Select(t => t.ArtKey!).Distinct().Take(4).ToList();

    /// <summary>A playlist's one picture, the same on every page that shows it (4n1: Library, Playlists and its own page each chose their own): its covers as a
    /// square of four, two or three going round again and never beside themselves; one album stays its one cover, and none is an empty list.</summary>
    public static IReadOnlyList<string> Picture(IEnumerable<Track> tracks) => Covers(tracks) switch
    {
        [var a, var b] => [a, b, b, a],
        [var a, var b, var c] => [a, b, c, a],
        var all => all,
    };

    /// <summary>The song whatever the version and whoever sings it: "Heads Will Roll", "Heads Will Roll (A-Trak Remix)" and
    /// "Heads Will Roll - Live" are one.</summary>
    public static string TitleCore(string title) => Matching.SongKey(title, "").Split('|')[0];

    /// <summary>
    /// The Top result from the catalog (owner, 1 Dec: "…"): the first catalog song named
    /// exactly what was typed, when the library's best song is not. The order: the library's exact name, the catalog's exact name, then the
    /// library's partial match. The phone's SearchLayout.catalogTop is the same.
    /// </summary>
    public static int? CatalogTop(string query, string? libraryBest, IReadOnlyList<string> catalogTitles, bool libraryBestIsOwn = false, IReadOnlyList<string>? catalogArtists = null,
        string? libraryArtist = null)
    {
        var typed = Matching.SearchWords(query);
        if (typed.Count == 0) return null;
        if (libraryBest is not null && Matching.SearchWords(TitleCore(libraryBest)).SequenceEqual(typed))
        {
            // owner, 12 Dec ("…"): being in the library never decides. The library's song named exactly so stays on top when it
            // is yours (played, rated, a favourite) or by the artist of the best-known song of that name (the catalog's first one, most popular first);
            // an unknown cover named the same gives way to the version people mean
            if (libraryBestIsOwn || libraryArtist is null || catalogArtists is null) return null;
            var firstExact = Enumerable.Range(0, Math.Min(catalogTitles.Count, catalogArtists.Count)).FirstOrDefault(i => Matching.SearchWords(TitleCore(catalogTitles[i])).SequenceEqual(typed), -1);
            if (firstExact < 0 || SameArtist(libraryArtist, catalogArtists[firstExact])) return null;
            return firstExact;
        }
        // owner, 13 Dec ("…"): the library's song asked for, by the artist the search names, is the Top result
        if (libraryBest is not null && libraryArtist is not null && AskedSong(query, libraryBest) is not null && NamesArtist(typed, libraryArtist)) return null;
        // a remix, live take, edit or sped-up copy is the Top result only when the search asks for one: an uploader's remix named like the song
        // ("Love is all around-Dj bobo (Jk Donado Remix)") is not the song
        var askVersion = typed.Any(w => VersionWords.Contains(w));
        bool Ok(int i) => askVersion || !IsVersion(catalogTitles[i]);
        // owner, 4 Dec ("bubble gum" put Clairo's "Bubble Gum" to download above their own offline "Bubblegum Bitch"): your own song (a favourite,
        // rated or played) whose name starts with what was typed, its words joined or not, stays the Top result
        if (libraryBest is not null && libraryBestIsOwn && NamedLike(query, libraryBest)) return null;
        for (var i = 0; i < catalogTitles.Count; i++) if (Ok(i) && Matching.SearchWords(TitleCore(catalogTitles[i])).SequenceEqual(typed)) return i;
        // nothing in the library: the catalog's best song is the Top result (owner, 11 Dec 22:10: "…")
        // first the song whose artist the search names ("…": Florence's, not a string quartet's cover)
        if (libraryBest is null && catalogArtists is not null)
            for (var i = 0; i < Math.Min(catalogTitles.Count, catalogArtists.Count); i++)
                if (Ok(i) && Matching.SearchWords(catalogArtists[i]).Any(w => w.Length > 2 && typed.Contains(w))) return i;
        if (libraryBest is not null || catalogTitles.Count == 0) return null;
        var first = Enumerable.Range(0, catalogTitles.Count).FirstOrDefault(Ok, -1);
        return first >= 0 ? first : 0;
    }

    static readonly HashSet<string> VersionWords = new(StringComparer.OrdinalIgnoreCase)
        { "remix", "mix", "edit", "bootleg", "rework", "flip", "vip", "live", "cover", "acoustic", "instrumental", "karaoke", "nightcore", "sped", "slowed", "reverb", "remastered", "version", "rmx" };
    static readonly System.Text.RegularExpressions.Regex VersionLabel = new(
        @"[(\[\-]\s*[^()\[\]]*\b(remix|rmx|mix|edit|bootleg|rework|flip|vip|live|cover|acoustic|instrumental|karaoke|nightcore|sped\s*up|slowed)\b",
        System.Text.RegularExpressions.RegexOptions.IgnoreCase);

    /// <summary>The album a song first came out on, when the library's copy sits on a compilation ("25 Years - Greatest Hits"; owner, 13 Dec, 1d1b):
    /// the catalog's copy of the same recording, by the same artist, on an album that is not a compilation. Null when the library's album is its own,
    /// or none is known. Only what is shown; the file and its tags are never changed.</summary>
    public static string? OriginalAlbum(Track t, IEnumerable<CatalogSong> catalog)
    {
        if (!Matching.IsCompilation(t)) return null;
        var key = CopyKey(t.Title, t.Artist);
        return catalog.FirstOrDefault(c => c.Album.Length > 0 && CopyKey(c.Title, c.Artist) == key
            && !Matching.IsCompilation(t with { Album = c.Album, AlbumArtist = c.Artist }))?.Album;
    }

    /// <summary>A remix, live take, edit, cover or sped-up copy, by the label in its title.</summary>
    public static bool IsVersion(string title) => VersionLabel.IsMatch(title);

    /// <summary>Every word of the artist's name was typed ("dj bobo" names DJ BoBo).</summary>
    static bool NamesArtist(IReadOnlyList<string> typed, string artist)
    {
        var a = Matching.SearchWords(Matching.PrimaryArtist(artist));
        return a.Count > 0 && a.All(typed.Contains);
    }

    /// <summary>The searches to finish what is typed, Spotify's list under the box (owner, 12 Dec: "…"): past searches that start with it, then the best song's "title artist", the best artist, then the catalog's best songs; never what is
    /// typed itself, each once, at most [max]. The phone's SearchLayout.completions is the same.</summary>
    public static List<string> Completions(string query, IEnumerable<string> recent, IEnumerable<string> songs, IEnumerable<string> artists, IEnumerable<string> catalog, int max = 5)
    {
        var t = query.Trim();
        if (t.Length == 0) return [];
        var key = string.Join(' ', Matching.SearchWords(t));
        return recent.Where(x => x.StartsWith(t, StringComparison.OrdinalIgnoreCase)).Concat(songs.Take(1)).Concat(artists.Take(1)).Concat(catalog.Take(3))
            .Select(x => x.Trim().ToLowerInvariant()).Where(x => x.Length > 0 && string.Join(' ', Matching.SearchWords(x)) != key)
            .Distinct().Take(max).ToList();
    }

    /// <summary>The same artist, as a search would read it: "The Source" is "The Source feat. Candi Staton".</summary>
    static bool SameArtist(string a, string b)
    {
        var x = Matching.SearchWords(Matching.PrimaryArtist(a)); var y = Matching.SearchWords(Matching.PrimaryArtist(b));
        return x.Count > 0 && y.Count > 0 && (x.SequenceEqual(y) || string.Concat(y).StartsWith(string.Concat(x), StringComparison.Ordinal) || string.Concat(x).StartsWith(string.Concat(y), StringComparison.Ordinal));
    }

    /// <summary>The name starts with what was typed, spaces ignored: "bubble gum" names "Bubblegum Bitch", "golddust" names "Gold Dust".</summary>
    public static bool NamedLike(string query, string title)
    {
        var typed = string.Concat(Matching.SearchWords(query));
        return typed.Length > 0 && string.Concat(Matching.SearchWords(TitleCore(title))).StartsWith(typed, StringComparison.Ordinal);
    }

    /// <summary>The library's best song when it is the song asked for: every word of its name was typed (the artist may be typed too).
    /// "heads will roll" asks for Heads Will Roll; "heads" might mean another song, so nothing is folded for it.</summary>
    public static string? AskedSong(string query, string? bestTitle)
    {
        if (string.IsNullOrWhiteSpace(bestTitle)) return null;
        var typed = Matching.SearchWords(query).ToHashSet();
        var name = Matching.SearchWords(TitleCore(bestTitle));
        return name.Count > 0 && name.All(typed.Contains) ? bestTitle : null;
    }

    /// <summary>The catalog's songs split in two: the rows shown, and the copies of the song the library has (folded away).
    /// Without a song asked for, everything is shown.</summary>
    public static (List<T> Shown, List<T> Folded) FoldCopies<T>(IEnumerable<T> catalog, Func<T, string> titleOf, string? ownedTitle)
    {
        if (string.IsNullOrWhiteSpace(ownedTitle)) return (catalog.ToList(), []);
        var core = TitleCore(ownedTitle);
        List<T> shown = [], folded = [];
        foreach (var s in catalog) (TitleCore(titleOf(s)) == core ? folded : shown).Add(s);
        return (shown, folded);
    }

    /// <summary>One key for one recording (owner, 11 Dec ~23:10: "…"): the lead artist and the title with
    /// the labels that don't change the sound dropped (a remaster, "Album Version", "Explicit", a featured credit). A live take, a remix, an edit or a
    /// session keeps its label, so it is a song of its own in the results, as Spotify lists them.</summary>
    public static string CopyKey(string title, string artist)
    {
        var t = System.Text.RegularExpressions.Regex.Replace(title, @"\s*(\([^)]*\)|\[[^\]]*\]|\s-\s[^()\[\]]*$)",
            m => SameSound.IsMatch(m.Value.Trim().Trim('(', ')', '[', ']', '-', ' ')) ? "" : m.Value);
        return Matching.PrimaryArtist(artist) + "|" + Matching.NormTitle(t);
    }
    static readonly System.Text.RegularExpressions.Regex SameSound = new(
        @"^((\d{4}\s*)?(digital(ly)?\s*)?remaster(ed)?(\s*(version|\d{4}))?(\s*\d{4})?|(album|single|lp|original)\s*version|explicit|clean|mono|stereo|deluxe(\s*edition)?|bonus\s*track|(feat\.?|ft\.?|featuring|with)\s.*|from\s.*)$",
        System.Text.RegularExpressions.RegexOptions.IgnoreCase);

    /// <summary>What the Top result is: the best match of any kind (owner, 26 Nov: "…").</summary>
    public enum TopKind { None, Artist, Album, Playlist, Song }

    /// <summary>Picks the Top result. [songExact]: the best song is named exactly what was typed, so it wins over everything. Otherwise an artist named like
    /// the search, then an album, then a playlist named so, then the best song.</summary>
    public static TopKind PickTop(bool artist, bool album, bool playlist, bool song, bool songExact)
    {
        if (songExact && song) return TopKind.Song;
        if (artist) return TopKind.Artist;
        if (album) return TopKind.Album;
        if (playlist) return TopKind.Playlist;
        return song ? TopKind.Song : TopKind.None;
    }

    /// <summary>The rows between the Top result and the one Songs list, the most relevant kind first (owner, 11 Dec: "hierarchy", adapted to the
    /// query): an artist's albums, a song's other versions, an album's sister albums and its artist, a mood's or a playlist's playlists.
    /// Ids: "albums", "playlists", "artists", "versions".</summary>
    public static string[] KindOrder(TopKind top, bool mood) => mood ? ["playlists", "artists", "albums", "versions"] : top switch
    {
        TopKind.Artist => ["albums", "playlists", "artists", "versions"],
        TopKind.Song => ["versions", "albums", "artists", "playlists"],
        TopKind.Album => ["albums", "artists", "playlists", "versions"],
        _ => ["playlists", "artists", "albums", "versions"],
    };

    /// <summary>The width from which the Top result and the Playlists sit side by side, half each, with equal weight (owner, 26 Nov: "…"). Narrower than this, and on the phone, the Top result comes first, full width, then the rest.</summary>
    public const int SideBySideMinWidth = 900;
    public static bool SideBySide(int width) => width >= SideBySideMinWidth;

    /// <summary>A search's outside songs with those already on their way to the library ([coming]) that it names put first, each song once: a song being
    /// fetched is never "nothing found" (owner, 15 Dec).</summary>
    public static List<CatalogSong> OnTheirWay(string query, IEnumerable<CatalogSong> coming, IReadOnlyList<CatalogSong> found)
    {
        static string[] Words(string s) => System.Text.RegularExpressions.Regex.Split(s.ToLowerInvariant().Replace("'", "").Replace("’", ""), @"[^\p{L}\p{N}]+").Where(w => w.Length > 0).ToArray();
        var asked = Words(query);
        if (asked.Length == 0) return found.ToList();
        var mine = coming.Where(c => Words(c.Title + " " + c.Artist) is var have && asked.All(a => have.Any(h => h.StartsWith(a, StringComparison.Ordinal))))
            .DistinctBy(c => CopyKey(c.Title, c.Artist)).ToList();
        var keys = mine.Select(c => CopyKey(c.Title, c.Artist)).ToHashSet();
        return [.. mine, .. found.Where(f => !keys.Contains(CopyKey(f.Title, f.Artist)))];
    }
}
