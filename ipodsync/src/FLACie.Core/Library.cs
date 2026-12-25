namespace FLACie.Core;

/// <summary>A user's merged library, built the same way as the Android app (Library.rebuild): Jellyfin first, then NAS
/// songs Jellyfin doesn't already have (by file, or the same song on the same album), with no duplicates.</summary>
public sealed class Library
{
    public IReadOnlyList<Track> Songs { get; }
    /// <summary>Every file the library was built from, the second copy of a song included (<see cref="Songs"/> shows one copy of the same recording):
    /// what a rebuild starts from, so a hidden copy (perhaps the only one with tags, 3b6) is not lost at the next change.</summary>
    public IReadOnlyList<Track> All { get; }
    public IReadOnlyList<Group> Albums { get; }
    public IReadOnlyList<Group> Artists { get; }
    readonly Dictionary<string, Track> byPath;
    readonly Dictionary<string, Track> byMatch;
    readonly Dictionary<string, Track> byJellyfinId;
    readonly Dictionary<string, Track> byOrigTitle = new();
    // the other copies of a song the library has more than once (only those songs, so a big library pays nothing for this)
    readonly Dictionary<string, List<Track>> moreCopies = new();

    public static readonly Library Empty = new([]);

    public Library(IReadOnlyList<Track> tracks)
    {
        All = tracks;
        Songs = tracks.OrderBy(t => Matching.SortKey(t.Title)).ToList();
        byPath = new(); byMatch = new(); byJellyfinId = new(StringComparer.OrdinalIgnoreCase);
        foreach (var t in tracks)
        {
            byPath.TryAdd(t.Path, t);
            // one copy per song for lookups by name: the album copy over a best-of's (Matching.Prefer)
            var mk = Matching.MatchKey(t);
            if (byMatch.TryGetValue(mk, out var first)) { if (!moreCopies.TryGetValue(mk, out var more)) moreCopies[mk] = more = [first]; more.Add(t); }
            if (!byMatch.TryGetValue(mk, out var had) || Matching.Prefer(t, had)) byMatch[mk] = t;
            if (t.JellyfinId is { } id) byJellyfinId.TryAdd(id, t);
            if (t.OrigTitle.Length > 0) byOrigTitle.TryAdd(Matching.NormTitle(t.OrigTitle), t);
        }
        // the same recording twice (an album copy and a best-of's of the same length): one in the song lists, the main one
        foreach (var t in tracks) if (byMatch.TryGetValue(Matching.MatchKey(t), out var main) && main.Path != t.Path && SameRecording(t, main)) dupes.Add(t.Path);
        if (dupes.Count > 0) Songs = Songs.Where(t => !dupes.Contains(t.Path)).ToList();
        Albums = tracks.GroupBy(t => t.AlbumKey)
            .Select(g => { var l = g.OrderBy(t => t.DiscNo).ThenBy(t => t.TrackNo).ThenBy(t => Matching.SortKey(t.Title)).ToList(); return new Group(l[0].Album.Length > 0 ? l[0].Album : "Unknown Album", l, l.Select(t => t.ArtKey).FirstOrDefault(k => k is not null)); })
            .OrderBy(g => Matching.SortKey(g.Name)).ToList();
        // "Various Artists", "VA", "Unknown Artist" and blank are never an artist (owner, 11 Dec: "LOL" at a Various Artists card with a
        // Terry Wogan cover): a compilation's songs are under their own track artist, and a song with no real artist is under none
        // (asked once per distinct name, not per song: a library has a few thousand names and tens of thousands of songs)
        var noName = new Dictionary<string, bool>();
        bool None(string n) { if (!noName.TryGetValue(n, out var b)) noName[n] = b = DjText.NoName(n); return b; }
        string Of(Track t) => !None(t.AlbumArtist) ? t.AlbumArtist : t.Artist;
        Artists = tracks.Select(t => (t, a: Of(t))).Where(x => !None(x.a)).GroupBy(x => x.a, x => x.t)
            .Select(g => new Group(g.Key, g.OrderBy(t => t.Album).ThenBy(t => t.DiscNo).ThenBy(t => t.TrackNo).ToList(), g.Select(t => t.ArtKey).FirstOrDefault(k => k is not null)))
            .OrderBy(g => Matching.SortKey(g.Name)).ToList();
    }

    /// <summary>
    /// The same songs, without holding in memory twice what [others] (this account's library before, and the other accounts') hold already: a song just
    /// like theirs is theirs, and the names a library repeats (artist, album, genre) are kept once. Of four people with 13,000 songs each more one took 33 MB; now
    /// the others take 3 (their search words are shared too, SearchOnce).
    /// </summary>
    public static List<Track> Share(IReadOnlyList<Track> tracks, IReadOnlyList<Library> others)
    {
        var names = new Dictionary<string, string>();
        string One(string s) { if (names.TryGetValue(s, out var had)) return had; return names[s] = s; }
        var res = new List<Track>(tracks.Count);
        foreach (var t in tracks)
        {
            Track? same = null;
            foreach (var o in others) if (o.ByPath(t.Path) is { } h && h == t) { same = h; break; }
            res.Add(same ?? t with { Artist = One(t.Artist), Album = One(t.Album), AlbumArtist = One(t.AlbumArtist), Genre = One(t.Genre) });
        }
        return res;
    }

    public Track? ByPath(string path) => byPath.GetValueOrDefault(path);
    public Track? ByJellyfinId(string id) => byJellyfinId.GetValueOrDefault(id);

    /// <summary>A playlist or favourite entry: the exact file, else this library's copy of the same song.</summary>
    public Track? Resolve(string path, string title, string artist) =>
        ByPath(path) ?? (Matching.JellyfinIdIn(path) is { } id ? ByJellyfinId(id) : null) ?? byMatch.GetValueOrDefault(Matching.MatchKey(title, artist))
        ?? (byOrigTitle.GetValueOrDefault(Matching.NormTitle(title)) is { } o && (artist.Length == 0 || Matching.PrimaryArtist(artist) == Matching.PrimaryArtist(o.Artist)) ? o : null); // saved under the file name it showed before TrackTitles

    public IReadOnlyList<Group> RecentAlbums(int n = 24) => (recentAlbums ??= Albums.OrderByDescending(g => g.Tracks.Max(t => t.AddedMs)).ToArray()).Take(n).ToList();
    // a library never changes once made (a change makes a new one), so what pages ask of the whole of it at every redraw is worked out once (3y8, 22 Dec)
    /// <summary>The songs, the newest first (60).</summary>
    public IReadOnlyList<Track> NewestSongs => newest ??= Songs.OrderByDescending(t => t.AddedMs).Take(60).ToArray();
    /// <summary>The artists with the most songs (24).</summary>
    public IReadOnlyList<Group> BiggestArtists => biggest ??= Artists.OrderByDescending(g => g.Tracks.Count).Take(24).ToArray();
    /// <summary>Every genre by itself (a tag can hold several), the commonest first.</summary>
    public IReadOnlyList<string> GenreNames => genreNames ??= Songs.SelectMany(t => GenreParts.Of(t.Genre)).GroupBy(g => g, StringComparer.OrdinalIgnoreCase).OrderByDescending(g => g.Count()).Select(g => g.Key).ToArray();
    /// <summary>The artist of this name, capitals or not; of two spellings the first.</summary>
    public Group? ArtistNamed(string name) => (artistByName ??= FirstBy(Artists, g => g.Name, StringComparer.OrdinalIgnoreCase)).GetValueOrDefault(name);
    /// <summary>The album with this <see cref="Track.AlbumKey"/>. Pages went through every album for it, for each song they drew (3y8, 23 Dec).</summary>
    public Group? AlbumOf(string albumKey) => (albumByKey ??= FirstBy(Albums, g => g.Tracks[0].AlbumKey, StringComparer.OrdinalIgnoreCase)).GetValueOrDefault(albumKey);
    static Dictionary<string, Group> FirstBy(IReadOnlyList<Group> groups, Func<Group, string> key, StringComparer how) { var d = new Dictionary<string, Group>(groups.Count, how); foreach (var g in groups) d.TryAdd(key(g), g); return d; }
    Dictionary<string, Group>? artistByName, albumByKey;
    Group[]? recentAlbums, biggest; Track[]? newest; string[]? genreNames;

    /// <summary>Songs matching every word of the query (punctuation-blind), best first.</summary>
    /// <summary>The library's results for [q]; two or more words are also tried joined, after them (owner, 30 Nov: "bubble gum" missed "Bubblegum Bitch").</summary>
    public (IReadOnlyList<Track> Songs, IReadOnlyList<Group> Albums, IReadOnlyList<Group> Artists) Search(string q, Func<Track, int>? boost = null)
    {
        // one page asks for the same search again and again, and once more at every redraw: the answer is kept with who asked ([boost] is one and the same for as long
        // as that person's hearts and ratings are, UserSession.SearchBoost; 4i2, 24 Dec)
        lock (asked) { var at = asked.FindIndex(a => a.Q == q && a.Boost == boost); if (at >= 0) return asked[at].Answer; }
        var now = SearchNow(q, boost);
        lock (asked) { if (asked.Count >= FoundKept) asked.RemoveAt(0); asked.Add((q, boost, now)); }
        return now;
    }
    readonly List<(string Q, Func<Track, int>? Boost, (IReadOnlyList<Track> Songs, IReadOnlyList<Group> Albums, IReadOnlyList<Group> Artists) Answer)> asked = [];

    (IReadOnlyList<Track> Songs, IReadOnlyList<Group> Albums, IReadOnlyList<Group> Artists) SearchNow(string q, Func<Track, int>? boost)
    {
        var r = SearchOnce(q, boost);
        var words = SearchRank.Words(q);
        if (words.Length < 2) return r;
        var j = SearchOnce(string.Concat(words), boost);
        static IReadOnlyList<T> Merge<T>(IReadOnlyList<T> a, IReadOnlyList<T> b, int max) => a.Concat(b.Where(x => !a.Contains(x))).Take(max).ToList();
        return (Merge(r.Songs, j.Songs, 100), Merge(r.Albums, j.Albums, 24), Merge(r.Artists, j.Artists, 12));
    }

    (IReadOnlyList<Track> Songs, IReadOnlyList<Group> Albums, IReadOnlyList<Group> Artists) SearchOnce(string q, Func<Track, int>? boost = null)
    {
        var typed = string.Join(' ', SearchRank.Words(q));
        if (typed.Length == 0) return ([], [], []);
        var (songs, albums, artists) = HitsOf(typed);
        return (
            OneVersion(OneCopy(SearchRank.Best(songs, 100, boost == null ? null : i => boost(Songs[i])).Select(i => Songs[i]))),
            SearchRank.Best(albums, 24).Select(i => Albums[i]).ToList(),
            SearchRank.Best(artists, 12).Select(i => Artists[i]).ToList());
    }

    /// <summary>When nothing matches: what is a couple of typos away, and what was probably meant. The whole library is read for it, so the last answer is kept
    /// (it was read again at every redraw of the page, half a second for 30,000 songs; 4i2, 24 Dec).</summary>
    public (IReadOnlyList<Track> Songs, IReadOnlyList<Group> Albums, IReadOnlyList<Group> Artists, string Meant) SearchClose(IReadOnlyList<string> words)
    {
        var typed = string.Join(' ', words);
        if (close is { } had && had.Typed == typed) return had.Answer;
        var (songWords, albumWords, artistWords) = Docs();
        var songs = Enumerable.Range(0, songWords.Length).AsParallel().AsOrdered().WithDegreeOfParallelism(Math.Clamp(Environment.ProcessorCount, 1, 4)).Where(i => Matching.FuzzyHit(words, songWords[i])).Take(100).Select(i => Songs[i]).ToList();
        var albums = Albums.Where((_, i) => Matching.FuzzyHit(words, albumWords[i])).Take(24).ToList();
        var artists = Artists.Where((_, i) => Matching.FuzzyHit(words, artistWords[i])).Take(12).ToList();
        var answer = (songs, albums, artists, Matching.Suggest(words, songs.Select(t => new[] { t.Title, t.Artist, t.Album }).Concat(artists.Select(g => new[] { g.Name }))));
        close = new(typed, answer); return answer;
    }
    sealed record Close(string Typed, (IReadOnlyList<Track> Songs, IReadOnlyList<Group> Albums, IReadOnlyList<Group> Artists, string Meant) Answer);
    volatile Close? close;

    sealed record Found((int At, int Score)[] Songs, (int At, int Score)[] Albums, (int At, int Score)[] Artists)
    { public void Deconstruct(out (int At, int Score)[] songs, out (int At, int Score)[] albums, out (int At, int Score)[] artists) => (songs, albums, artists) = (Songs, Albums, Artists); }
    // the last searches' matches, the newest at the end: one search page asks for the same words three times, and again once it is live (3g1, 22 Dec)
    readonly List<(string Typed, Found Found)> found = [];
    const int FoundKept = 12;

    Found HitsOf(string typed)
    {
        lock (found) { var at = found.FindIndex(f => f.Typed == typed); if (at >= 0) { var had = found[at]; found.RemoveAt(at); found.Add(had); return had.Found; } }
        Docs();
        static (int, int)[] In(SearchRank.Doc[] docs, string typed) => SearchRank.Hits(docs, d => d, typed);
        var now = new Found(In(songDocs, typed), In(albumDocs, typed), In(artistDocs, typed));
        lock (found) { if (found.Count >= FoundKept) found.RemoveAt(0); found.Add((typed, now)); }
        return now;
    }
    /// <summary>The words of every song, album and artist, in the library's order; made once.</summary>
    (SearchRank.Doc[] Songs, SearchRank.Doc[] Albums, SearchRank.Doc[] Artists) Docs()
    {
        if (songDocs is null)
        {
            var names = new Dictionary<string, (string[], string)>();
            songDocs = Songs.Select(t => docOf.GetValue(t, x => new SearchRank.Doc(x.Title, x.Artist, x.Album, names))).ToArray();
        }
        albumDocs ??= Albums.Select(g => new SearchRank.Doc(g.Name, g.Tracks[0].AlbumArtist.Length > 0 ? g.Tracks[0].AlbumArtist : g.Tracks[0].Artist, "")).ToArray();
        artistDocs ??= Artists.Select(g => new SearchRank.Doc(g.Name, "", "")).ToArray();
        return (songDocs, albumDocs, artistDocs);
    }
    SearchRank.Doc[]? songDocs, albumDocs, artistDocs;
    // a song's words for searching stay with the song: a library built again after a sync, and another account with the same song, use them as they are
    static readonly System.Runtime.CompilerServices.ConditionalWeakTable<Track, SearchRank.Doc> docOf = new();

    /// <summary>Everything the first search would otherwise stop to work out (about a second for 13,000 songs on the server), done ahead in the background.</summary>
    public void WarmSearch() { if (Interlocked.Exchange(ref warmed, 1) == 1) return; _ = SearchOnce("a"); if (Songs.Count > 0) _ = OtherVersions(Songs[0]); }

    /// <summary>The songs of a genre, or by an artist with [name] in theirs: what a radio station of that name starts from. Looked up once a library and name.</summary>
    public IReadOnlyList<Track> Around(string name)
    {
        lock (around)
        {
            if (around.TryGetValue(name, out var had)) return had;
            if (around.Count >= 24) around.Clear();
            return around[name] = Songs.Where(t => t.Genre.Equals(name, StringComparison.OrdinalIgnoreCase) || t.Artist.Contains(name, StringComparison.OrdinalIgnoreCase)).ToList();
        }
    }
    readonly Dictionary<string, IReadOnlyList<Track>> around = [];

    /// <summary>Every song with its keys (<see cref="Matching.MatchKey(Track)"/>, <see cref="Matching.SongKey(Track)"/>) and its lead artist, made once a library: the engine reads all of them for every pick.</summary>
    internal (Track Song, string Key, string SongKey, string Artist)[] Keyed => keyed ??= Songs.Select(t => (t, Matching.MatchKey(t), Matching.SongKey(t), Matching.PrimaryArtist(t.Artist))).ToArray();
    (Track, string, string, string)[]? keyed;

    /// <summary>The genres and the artists with the most songs, the biggest first: Radio's mixes. Counted once a library (every draw of Radio counted all songs twice, 3g1, 22 Dec).</summary>
    public IReadOnlyList<string> TopGenres => topGenres ??= Biggest(Songs.Select(t => t.Genre));
    public IReadOnlyList<string> TopArtists => topArtists ??= Biggest(Songs.Select(t => t.Artist));
    static string[] Biggest(IEnumerable<string> names) => names.Where(n => n.Length > 0).GroupBy(n => n, StringComparer.OrdinalIgnoreCase).OrderByDescending(g => g.Count()).Select(g => g.Key).Take(60).ToArray();
    string[]? topGenres, topArtists;

    int warmed;   // every page asks for this as it opens: once a library is enough (it ranked all 14,000 songs again on each page, 3y7)

    /// <summary>Every other copy and version of the song (same song whatever the mix or edit, same lead artist: <see cref="Matching.SongKey"/>)
    /// besides [t]: "…" and "Dreamer (Janice Robinson Vocal)" are versions of "Dreamer".</summary>
    public IReadOnlyList<Track> OtherVersions(Track t)
    {
        copies ??= Songs.GroupBy(Matching.SongKey).Where(g => g.Count() > 1).ToDictionary(g => g.Key, g => g.ToList());
        return copies.TryGetValue(Matching.SongKey(t), out var all) ? all.Where(x => x.Path != t.Path).ToList() : [];
    }
    Dictionary<string, List<Track>>? copies;

    /// <summary>What another copy of a song is, so two rows of "Voodoo People" can be told apart (owner, 13 Nov): its real name from the catalog
    /// (<see cref="VersionNames"/>), else its length ("…", "…"); null for the main copy (<see cref="Find"/>), a song with one copy,
    /// or a second copy of the same recording (<see cref="IsDuplicate"/>).</summary>
    public string? VersionNote(Track t)
    {
        // (only copies with the very same title need a name; a mix or a vocal version already says what it is)
        if (!OtherVersions(t).Any(o => Matching.MatchKey(o) == Matching.MatchKey(t)) || Find(t.Title, t.Artist) is not { } main || main.Path == t.Path || SameRecording(t, main)) return null;
        if (VersionNames.Lookup?.Invoke(t.Path) is { Length: > 0 } name) return name;
        if (t.DurationMs <= 0 || main.DurationMs <= 0) return null;
        var len = TimeSpan.FromMilliseconds(t.DurationMs);
        return $"{(int)len.TotalMinutes}:{len.Seconds:00} {(t.DurationMs < main.DurationMs ? "edit" : "version")}";
    }

    /// <summary>The title to show: the song's own, with what version it is when the library has other copies ("Voodoo People (05 Edit)").</summary>
    public string DisplayTitle(Track t) => VersionNote(t) is { } v ? $"{t.Title} ({v})" : t.Title;

    /// <summary>A second copy of the main copy's recording (the same length within 5 s): hidden from the song lists and search (its album keeps it)
    /// (owner, 13 Nov: "…").</summary>
    public bool IsDuplicate(Track t) => dupes.Contains(t.Path);
    readonly HashSet<string> dupes = [];
    static bool SameRecording(Track a, Track b) => a.DurationMs > 0 && b.DurationMs > 0 && Math.Abs(a.DurationMs - b.DurationMs) <= 5000;

    /// <summary>A song's versions found by one search show as one row, the plain version (no mix or edit in its title) where the best ranked of them
    /// was; the others open under it (owner, 13 Nov: "…").</summary>
    static List<Track> OneVersion(List<Track> ranked)
    {
        var keyed = ranked.Select(t => (Song: t, Key: Matching.SongKey(t.Title, t.Artist))).ToList();
        var groups = keyed.GroupBy(x => x.Key, x => x.Song).ToDictionary(g => g.Key, g => g.ToList());
        var shown = new HashSet<string>(); var res = new List<Track>();
        foreach (var (t, k) in keyed)
        {
            var g = groups[k];
            if (g.Count == 1) { res.Add(t); continue; }
            if (!shown.Add(k)) continue;
            res.Add(g.FirstOrDefault(x => Matching.Recording(x.Title).Length == 0 && Matching.NormTitle(x.Title) == k.Split('|')[0]) ?? g.FirstOrDefault(x => Matching.Recording(x.Title).Length == 0) ?? t);
        }
        return res;
    }

    /// <summary>A song that is both on its own album and on a compilation shows once, as the album copy, where the better ranked of the two was.</summary>
    List<Track> OneCopy(IEnumerable<Track> ranked)
    {
        // (each hit's key once: it was worked out for every pair of a hundred hits, ten thousand times a search; 4i2, 24 Dec)
        var list = ranked.Select(t => (Song: t, Key: Matching.MatchKey(t))).ToList(); var same = list.ToLookup(x => x.Key, x => x.Song);
        var shown = new HashSet<string>(); var res = new List<Track>();
        foreach (var (t, k) in list)
        {
            var copies = same[k].ToList();
            if (copies.Count > 1 && copies.Any(c => !Matching.IsCompilation(c)) && copies.Any(Matching.IsCompilation))
            {
                if (!shown.Add(k)) continue;
                res.Add(byMatch.TryGetValue(k, out var pick) && copies.Contains(pick) ? pick : copies.First(c => !Matching.IsCompilation(c)));
            }
            else res.Add(t);
        }
        return res;
    }

    /// <summary>This library's copy of a song by title and artist (the same song on another release counts), or null.</summary>
    public Track? Find(string title, string artist) => byMatch.GetValueOrDefault(Matching.MatchKey(title, artist));

    /// <summary>Of this library's copies of a song, the one whose tags say the most (album, year, genre, track number), or null. A song's Info fills what
    /// its own file lacks from it (3b6, owner 19 Dec: "…"): a file with no tags and a tagged one of the same song,
    /// in whichever order the library lists them.</summary>
    public Track? BestTagged(string title, string artist)
    {
        var mk = Matching.MatchKey(title, artist);
        if (!moreCopies.TryGetValue(mk, out var copies)) return byMatch.GetValueOrDefault(mk);
        static int Said(Track t) => (t.Album.Length > 0 ? 1 : 0) + (t.Year > 0 ? 1 : 0) + (t.Genre.Length > 0 ? 1 : 0) + (t.TrackNo > 0 ? 1 : 0);
        var main = byMatch[mk];
        return copies.Aggregate(main, (best, t) => Said(t) > Said(best) ? t : best);
    }

    /// <summary>A playlist's songs, in its order: by path, else the first song that is the same one by title and artist. The songs are gone through once, and only when a
    /// path is not found (3y8, 22 Dec: it was the whole library for every such entry).</summary>
    public static IEnumerable<Track> SongsOf(Playlist p, Func<string, Track?> byPath, IReadOnlyList<Track> songs)
    {
        Dictionary<string, Track>? byKey = null;
        foreach (var e in p.Entries)
        {
            var t = byPath(e.Path);
            if (t is null)
            {
                if (byKey is null) { byKey = []; foreach (var x in songs) byKey.TryAdd(Matching.MatchKey(x), x); }
                t = byKey.GetValueOrDefault(Matching.MatchKey(e.Title, e.Artist));
            }
            if (t is not null) yield return t;
        }
    }

    /// <summary>A song with this title whose credit is missing or the same artist spelled another way (a file with no artist tag), when the exact match finds nothing.</summary>
    Dictionary<string, List<Track>>? byNormTitle;
    public Track? FindLoose(string title, string artist)
    {
        // a playlist or chart asks for every song it lacks again at each redraw, and a miss is the dearest answer: kept for as long as this library is (3y8, 22 Dec)
        if (loose.TryGetValue((title, artist), out var known)) return known;
        var found = LookLoose(title, artist);
        if (loose.Count < 20_000) loose[(title, artist)] = found;
        return found;
    }
    readonly System.Collections.Concurrent.ConcurrentDictionary<(string, string), Track?> loose = new();
    Track? LookLoose(string title, string artist)
    {
        var nt = Matching.NormTitle(title); var pa = Matching.PrimaryArtist(artist);
        // the songs grouped by their cleaned title once, not every title cleaned again for each lookup: a playlist with songs not matched by path was slow
        // to open (owner, 1 Nov; the phone has the same index)
        byNormTitle ??= Songs.GroupBy(t => Matching.NormTitle(t.Title)).ToDictionary(g => g.Key, g => g.ToList());
        bool SameArtist(Track t)
        {
            var a = Matching.PrimaryArtist(t.Artist);
            return a.Length == 0 || a is "unknown artist" or "unknown" || (pa.Length > 0 && (a.Contains(pa) || pa.Contains(a) || Matching.FolderArtist(t) == pa));
        }
        if (nt.Length > 0 && (byNormTitle.GetValueOrDefault(nt) ?? []).FirstOrDefault(SameArtist) is { } hit) return hit;
        // then the song's own name on both sides: Spotify lists "More And More - Single Version", "Freed From Desire - Radio Edit", "Scatman
        // (ski-ba-bop-ba-dop-bop)" and the files downloaded for them are plain "More And More" (owner, 5 Nov: shown as not in the library after
        // downloading). A remix or live recording keeps its word, so it never stands in for the original
        var bt = Matching.NormTitle(WebCatalog.BaseTitle(title));
        byBaseTitle ??= Songs.GroupBy(t => Matching.NormTitle(WebCatalog.BaseTitle(t.Title))).ToDictionary(g => g.Key, g => g.ToList());
        return bt.Length == 0 ? null : (byBaseTitle.GetValueOrDefault(bt) ?? []).FirstOrDefault(SameArtist);
    }
    Dictionary<string, List<Track>>? byBaseTitle;

    /// <summary>Jellyfin songs, then NAS songs Jellyfin doesn't have, de-duplicated; a song [others] have is theirs (<see cref="Share"/>).</summary>
    public static Library Merge(IReadOnlyList<Track> jellyfin, IReadOnlyList<Track> nas, IReadOnlyList<Library>? others = null)
    {
        jellyfin = CoverVetting.Vet(jellyfin);   // an album picture only for songs that really belong to that album (AlbumId is shared by unrelated albums on a real Jellyfin)
        // a song downloaded from search keeps the cover it was found with, not the one inside the file (owner, 6 Nov)
        if (DownloadCovers.Current is { } dc) jellyfin = dc.Apply(jellyfin);
        // a song filed under a playlist's name shows its own album and cover (AlbumFixes; owner, 13 Nov)
        jellyfin = AlbumFixes.Apply(jellyfin); nas = AlbumFixes.Apply(nas);
        var acc = new List<Track>();
        var seen = new HashSet<string>();
        var anySong = new HashSet<string>();
        foreach (var t in jellyfin)
            if (seen.Add(Matching.MergeKey(t))) { acc.Add(t); anySong.Add(Matching.MatchKey(t)); }
        // NAS rows are checked against every Jellyfin file, not just the rows that survived Jellyfin's own de-dup
        var jfFiles = jellyfin.Select(Matching.FileKey).OfType<string>().ToHashSet();
        foreach (var t in nas)
        {
            if (Matching.FileKey(t) is { } fk && jfFiles.Contains(fk)) continue;
            var mk = Matching.MergeKey(t);
            if (seen.Contains(mk)) continue;
            if (Matching.AlbumNorm(t.Album).Length == 0 && anySong.Contains(Matching.MatchKey(t))) continue; // untagged copy of a song already here
            seen.Add(mk); anySong.Add(Matching.MatchKey(t)); acc.Add(t);
        }
        return new Library(others is null ? acc : Share(acc, others));   // (last: vetting and the fixes above make new songs of some)
    }
}
