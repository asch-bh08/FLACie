namespace FLACie.Core;

/// <summary>
/// Radio stations for any search (owner, 10 Dec night: "…"; mockup Radio.dc.html): endless mixes built from
/// every playlist found for it on Spotify, Deezer and SoundCloud. Not live internet radio.
///   Stations: the search's own ("GTA Radio", every list), then one for each theme two or more lists share ("GTA 6", "…": the
///   query's words in a list's name and the word after them), most lists first.
///   Songs: pooled with no repeats (one version of a song), the ones most lists share first (a theme's core), each list's own order breaking ties
///   round-robin so no one list takes over; the library's songs a step ahead, as they play at once.
/// Ported to Kotlin (library/RadioStations.kt) so the phone builds the same stations.
/// </summary>
public static class RadioStations
{
    public sealed record Station(string Id, string Name, int Lists, IReadOnlyList<WebTrack> Songs);

    /// <summary>The stations for a search, the search's own first; none when fewer than [minLists] lists with songs were found.</summary>
    public static List<Station> For(string query, IEnumerable<WebPlaylist> lists, Func<string, string, bool> inLibrary, int max = 5, int minLists = 2)
    {
        var q = SearchRank.Words(query);
        var withSongs = lists.Where(l => l.Tracks.Count > 0).GroupBy(l => l.Source + ":" + l.Id).Select(g => g.First()).ToList();
        if (q.Length == 0 || withSongs.Count < minLists) return [];
        var caps = Caps(withSongs);
        var title = Title(query, caps);
        var res = new List<Station> { new("radio:" + string.Join('-', q), title + " Radio", withSongs.Count, Pool(withSongs, inLibrary)) };
        // themes: the query's words in the list's name and the one word after them ("gta 6 radio stations" -> "gta 6")
        var themes = withSongs.Select(l => (Theme: Theme(q, l.Name), List: l)).Where(x => x.Theme is not null)
            .GroupBy(x => string.Join(' ', x.Theme!)).Where(g => g.Count() >= 2).OrderByDescending(g => g.Count()).ThenBy(g => g.Key, StringComparer.Ordinal);
        foreach (var g in themes)
        {
            if (res.Count >= max) break;
            var name = Title(string.Join(' ', g.First().Theme!), caps);
            res.Add(new("radio:" + g.Key.Replace(' ', '-'), name + " Radio", g.Count(), Pool(g.Select(x => x.List).ToList(), inLibrary)));
        }
        return res;
    }

    /// <summary>The words of [name] from the query's words through one more, when the name has the query's words in a row; else null.</summary>
    static string[]? Theme(string[] q, string name)
    {
        var w = SearchRank.Words(name);
        for (var i = 0; i + q.Length < w.Length; i++)
        {
            var hit = true;
            for (var j = 0; j < q.Length && hit; j++) hit = w[i + j] == q[j];
            if (!hit) continue;
            var next = w[i + q.Length];
            // "gta radio", "gta playlist", "gta songs": the list is the search's own station, not a theme
            if (Filler.Contains(next)) return null;
            return [.. w[i..(i + q.Length + 1)]];
        }
        return null;
    }
    static readonly HashSet<string> Filler = ["radio", "playlist", "playlists", "songs", "music", "mix", "soundtrack", "ost", "all", "best", "the", "and", "of", "hits", "station", "stations", "full", "complete", "official", "vibes", "tracks", "in", "for", "by"];

    /// <summary>Songs for a station's cover collage: one per artist first (main artist), then the rest in order, [n] at most.</summary>
    public static List<WebTrack> CoverPicks(IReadOnlyList<WebTrack> songs, int n)
    {
        var artists = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var res = songs.Where(w => artists.Add(Matching.PrimaryArtist(w.Artist))).Take(n).ToList();
        foreach (var w in songs) { if (res.Count >= n) break; if (!res.Contains(w)) res.Add(w); }
        return res;
    }

    /// <summary>Every song of the lists once: the most shared first, then round-robin through the lists' own orders. Owning a song never moves it
    /// up (owner, 13 Dec: a station is never steered by the library); [inLibrary] is kept for callers and ignored here.</summary>
    public static List<WebTrack> Pool(IReadOnlyList<WebPlaylist> lists, Func<string, string, bool> inLibrary)
    {
        var seen = new Dictionary<string, (WebTrack T, int Count, int Turn, bool Mine)>();
        var longest = lists.Count == 0 ? 0 : lists.Max(l => l.Tracks.Count);
        var turn = 0;
        for (var i = 0; i < longest; i++)
            foreach (var l in lists)
            {
                if (i >= l.Tracks.Count) continue;
                var t = l.Tracks[i];
                if (t.Title.Length == 0 || SpeedPolicy.IsLong(t.DurationMs)) continue;   // (24 Dec: a recording of an hour of a station stood in a mix as one song)
                var k = Matching.SongKey(t.Title, t.Artist);
                if (seen.TryGetValue(k, out var had)) { seen[k] = had with { Count = had.Count + 1 }; continue; }
                seen[k] = (t, 1, turn++, inLibrary(t.Title, t.Artist));
            }
        // shared by more lists counts most
        return seen.Values.OrderByDescending(v => v.Count).ThenBy(v => v.Turn).Select(v => v.T).ToList();
    }

    /// <summary>A station's songs as the player's queue: the library's file where it has the song (it plays at once, in lossless), the rest streamed
    /// through this server (/api/stream finds each one as it comes up); [onlyMine]: the library's songs alone ("Only songs I have").</summary>
    public static List<Track> Queue(IEnumerable<WebTrack> songs, Func<string, string, Track?> find, bool onlyMine)
    {
        var res = new List<Track>();
        var now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        foreach (var w in songs)
        {
            if (find(w.Title, w.Artist) is { } mine) { res.Add(mine); continue; }
            if (onlyMine) continue;
            var path = $"{StreamLabel.Prefix}artist={Uri.EscapeDataString(w.Artist)}&title={Uri.EscapeDataString(w.Title)}&dur={w.DurationMs / 1000}";
            res.Add(new Track(path, w.Title, w.Artist, "", w.Artist, 0, 0, w.DurationMs, 0, null, now, TrackSource.Cloud));
        }
        return res;
    }

    /// <summary>A station from the library alone (no outside lists found, or none asked): the songs whose artist, genre or album has every word
    /// of the search (hyphens and "&amp;" as spaces), mixed so no artist plays twice in a row where it can be helped; null when none match.</summary>
    public static Station? FromLibrary(string query, IEnumerable<Track> songs, int take = 300)
    {
        static string[] W(string x) => SearchRank.Words(x.Replace('-', ' ').Replace('&', ' '));
        var known = wordsOf.GetValue(songs, _ => new());
        var q = W(query);
        if (q.Length == 0) return null;
        bool Has(string field) { if (field.Length == 0) return false; var f = known.GetOrAdd(field, W); return q.All(w => f.Contains(w)); }
        var hits = songs.Where(t => !SpeedPolicy.IsLong(t.DurationMs)).Where(t => Has(t.Artist) || Has(t.AlbumArtist) || Has(t.Genre) || Has(t.Album)).ToList();
        if (hits.Count == 0) return null;
        // a steady mix: the same order for the same search and library, the artists taking turns
        var mixed = hits.GroupBy(t => t.Artist).Select(g => g.OrderBy(t => (uint)Matching.SongKey(t.Title, t.Artist).GetHashCode()).ToList())
            .OrderByDescending(g => g.Count).ToList();
        var res = new List<WebTrack>();
        for (var i = 0; res.Count < take && mixed.Any(g => i < g.Count); i++)
            foreach (var g in mixed) if (i < g.Count && res.Count < take) res.Add(new WebTrack(g[i].Title, g[i].Artist, g[i].DurationMs));
        return new Station("radio:" + string.Join('-', q), Title(string.Join(' ', q), []) + " Radio", 0, res);
    }

    // each name's words, worked out once for a library's songs and gone with them: every station went through every song's names again (3g1, 22 Dec)
    static readonly System.Runtime.CompilerServices.ConditionalWeakTable<object, System.Collections.Concurrent.ConcurrentDictionary<string, string[]>> wordsOf = new();

    /// <summary>The search a station was made for, from its id ("radio:gta-6" -> "gta 6").</summary>
    public static string SeedOf(string id) => id.StartsWith("radio:", StringComparison.Ordinal) ? id[6..].Replace('-', ' ') : "";

    /// <summary>Short words the list names spell in capitals ("GTA", "UK"): a station name keeps them so; any other word just gets a capital first letter ("San").</summary>
    static HashSet<string> Caps(IEnumerable<WebPlaylist> lists) => lists.SelectMany(l => l.Name.Split(' ', StringSplitOptions.RemoveEmptyEntries))
        .Where(w => w.Length is >= 2 and <= 4 && w.All(char.IsLetter) && w.All(char.IsUpper)).ToHashSet();
    static string Title(string words, HashSet<string> caps) => string.Join(' ', words.Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries)
        .Select(w => caps.Contains(w.ToUpperInvariant()) ? w.ToUpperInvariant() : Cap(w)));
    static string Cap(string w) => w.Length == 0 ? w : w.All(c => !char.IsLetter(c) || char.IsUpper(c)) ? w : char.ToUpperInvariant(w[0]) + w[1..];
}
