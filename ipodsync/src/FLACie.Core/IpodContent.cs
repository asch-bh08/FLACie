namespace FLACie.Core;

/// <summary>One level of the library as the iPod shows it: its title, rows and kind, plus the songs or groups the rows stand for (so an id like "t:3" can be resolved).</summary>
public sealed record IpodLevel(string Title, IReadOnlyList<IpodRow> Rows, IpodKind Kind, IReadOnlyList<Track>? Tracks = null, IReadOnlyList<Group>? Groups = null);

/// <summary>Something to play: this list from this index, or all of it shuffled.</summary>
public sealed record IpodPlay(IReadOnlyList<Track> List, int Index, bool Shuffle);

/// <summary>
/// The library side of the iPod menus (the wheel iPods and the touch iPods share it): Artists, Albums, Songs, Genres, Playlists, Cover Flow, and what a press on one of their rows
/// opens or plays. Pure and unit-tested. Row ids: "t:N" a song of the level (or "t:shuffle"), "a:N" an artist, "b:N" an album, "g:N" a genre, "p:N" a playlist, "c:N" a Cover Flow album.
/// </summary>
public static class IpodContent
{
    public static string Count(int n) => n == 1 ? "1 song" : n + " songs";

    public static string Time(double seconds)
    {
        var t = TimeSpan.FromSeconds(Math.Max(0, seconds));
        return t.TotalHours >= 1 ? $"{(int)t.TotalHours}:{t.Minutes:00}:{t.Seconds:00}" : $"{(int)t.TotalMinutes}:{t.Seconds:00}";
    }

    public static IReadOnlyList<IpodRow> SongRows(IReadOnlyList<Track> ts)
    {
        var rows = new List<IpodRow>(ts.Count + 1);
        if (ts.Count > 1) rows.Add(new IpodRow("Shuffle", "t:shuffle", false, ArtKey: ts.Select(t => t.ArtKey).FirstOrDefault(a => a is not null), Detail: Count(ts.Count)));
        for (var i = 0; i < ts.Count; i++)
        {
            var t = ts[i];
            rows.Add(new IpodRow(t.Title, "t:" + i, false, ArtKey: t.ArtKey, Sub: t.Artist, Detail: string.Join("  ·  ", new[] { t.Album, Time(t.DurationMs / 1000.0) }.Where(x => x.Length > 0))));
        }
        return rows;
    }

    public static IReadOnlyList<IpodRow> GroupRows(IReadOnlyList<Group> gs, string prefix, bool artistSub) =>
        gs.Select((g, i) => new IpodRow(g.Name, prefix + i, ArtKey: g.ArtKey, Sub: artistSub ? g.Tracks.FirstOrDefault()?.Artist : null, Detail: Count(g.Tracks.Count))).ToList();

    public static IReadOnlyList<Group> Genres(Library lib) => lib.Songs.GroupBy(t => string.IsNullOrWhiteSpace(t.Genre) ? "Unknown" : t.Genre.Trim(), StringComparer.OrdinalIgnoreCase)
        .OrderBy(g => g.Key, StringComparer.OrdinalIgnoreCase).Select(g => new Group(g.Key, g.ToList(), g.Select(t => t.ArtKey).FirstOrDefault(a => a is not null))).ToList();

    /// <summary>The Playlists menu: the lists FLACie keeps by itself first, as an iPod's own smart playlists were (liked songs, the newest songs, the last played; an
    /// empty one is left out), then the person's playlists.</summary>
    public static IReadOnlyList<Group> PlaylistGroups(UserSession s)
    {
        var made = new List<Group>();
        void Add(string name, IEnumerable<Track> songs)
        {
            var ts = songs.DistinctBy(t => t.Path).Take(SmartMost).ToList();
            if (ts.Count > 0) made.Add(Of(name, ts));
        }
        Add("Liked songs", s.Resolve(s.Favorites));
        Add("Recently added", s.Library.Songs.Where(t => t.AddedMs > 0).OrderByDescending(t => t.AddedMs));
        Add("Recently played", s.Resolve(s.History.OrderByDescending(h => h.At).Take(4 * SmartMost).Select(h => new PlaylistEntry(h.Path, h.Title, h.Artist)).ToList()));
        made.AddRange(s.Playlists.Select(p => Of(p.Name, s.Resolve(p.Entries))));
        return made;
        static Group Of(string name, IReadOnlyList<Track> ts) => new(name, ts, ts.Select(t => t.ArtKey).FirstOrDefault(a => a is not null));
    }
    public const int SmartMost = 100;

    /// <summary>The lyrics on Now Playing: the line sung at <paramref name="posMs"/> (-1 before the first, and always for lyrics without times).</summary>
    public static int LyricAt(Lyrics l, double posMs)
    {
        if (!l.Synced) return -1;
        var at = -1;
        for (var i = 0; i < l.Lines.Count && l.Lines[i].TimeMs <= posMs; i++) at = i;
        return at;
    }

    /// <summary>The big letter shown while the wheel runs through a long list: a name's first letter, "#" for a digit; null when there is none.</summary>
    public static string? Letter(string label)
    {
        foreach (var c in label) { if (char.IsLetter(c)) return char.ToUpperInvariant(c).ToString(); if (char.IsDigit(c)) return "#"; }
        return null;
    }

    /// <summary>The row a fast spin lands on: the first one of the next letter (or of the one before), the last or first row when there is none. A leading "The" does not
    /// count, as the lists are sorted without it.</summary>
    public static int NextLetter(IReadOnlyList<IpodRow> rows, int at, int dir)
    {
        if (rows.Count == 0) return -1;
        string? Of(int i) => rows[i].Id == "t:shuffle" ? null : Letter(rows[i].Label.StartsWith("The ", StringComparison.OrdinalIgnoreCase) ? rows[i].Label[4..] : rows[i].Label);
        var was = Of(Math.Clamp(at, 0, rows.Count - 1)); var i = Math.Clamp(at, 0, rows.Count - 1);
        if (dir > 0) { while (i < rows.Count - 1 && Of(i) == was) i++; return i; }
        while (i > 0 && Of(i) == was) i--;                                     // the end of the letter before
        if (Of(i) is null) return i;
        for (var to = Of(i); i > 0 && Of(i - 1) == to; ) i--;                   // and its first
        return i;
    }

    /// <summary>The stations of the 5th nano's Radio: one of each genre in the library.</summary>
    public static IpodLevel Radio(Library lib)
    {
        var gs = Genres(lib);
        return new("Radio", gs.Count == 0 ? [new IpodRow("No Stations", "m:none", false)] : gs.Select((g, i) => new IpodRow(g.Name, "r:" + i, false, (88.1 + i * 1.6).ToString("0.0", System.Globalization.CultureInfo.InvariantCulture))).ToList(), IpodKind.Names, null, gs);
    }

    static IpodLevel Groups(string title, IReadOnlyList<Group> gs, string prefix, bool artistSub, IpodKind kind) =>
        new(title, gs.Count == 0 ? [new IpodRow("None", "m:none", false)] : GroupRows(gs, prefix, artistSub), gs.Count == 0 && kind == IpodKind.CoverFlow ? IpodKind.Menu : kind, null, gs);

    /// <summary>The level a library menu id opens ("m:songs", "m:artists", ...), or null when the id is not a library one.</summary>
    public static IpodLevel? Level(string id, Library lib, Func<IReadOnlyList<Group>> playlists) => id switch
    {
        "m:songs" => new IpodLevel("Songs", SongRows(lib.Songs), IpodKind.Songs, lib.Songs),
        "m:artists" => Groups("Artists", lib.Artists, "a:", false, IpodKind.Artists),
        "m:albums" => Groups("Albums", lib.Albums, "b:", true, IpodKind.Albums),
        "m:genres" => Groups("Genres", Genres(lib), "g:", false, IpodKind.Names),
        "m:pl" => Groups("Playlists", playlists(), "p:", false, IpodKind.Names),
        "m:cover" => Groups("Cover Flow", lib.Albums, "c:", true, IpodKind.CoverFlow),
        _ => null,
    };

    /// <summary>What a press on a row of <paramref name="current"/> does: a deeper level, or songs to play. Both null when the id means nothing here.</summary>
    public static (IpodLevel? Next, IpodPlay? Play) Open(string id, IpodLevel current)
    {
        if (id.StartsWith("t:") && current.Tracks is { } ts)
        {
            if (id == "t:shuffle") return (null, new IpodPlay(ts, 0, true));
            if (int.TryParse(id.AsSpan(2), out var i) && i >= 0 && i < ts.Count) return (null, new IpodPlay(ts, i, false));
            return (null, null);
        }
        if (id.Length > 2 && current.Groups is { } gs && int.TryParse(id.AsSpan(2), out var gi) && gi >= 0 && gi < gs.Count)
        {
            var g = gs[gi];
            if (id.StartsWith("r:")) return (null, new IpodPlay(g.Tracks, 0, true));
            if (id.StartsWith("a:"))
            {
                var albums = g.Tracks.GroupBy(t => t.Album).Select(x => new Group(string.IsNullOrEmpty(x.Key) ? "Unknown Album" : x.Key, x.ToList(), x.Select(t => t.ArtKey).FirstOrDefault(a => a is not null))).ToList();
                if (albums.Count <= 1) return (new IpodLevel(g.Name, SongRows(g.Tracks), IpodKind.Songs, g.Tracks), null);
                // "All Songs" first (the artist itself), then each album: ids b:0, b:1 ... line up with this list
                var list = new List<Group> { g }; list.AddRange(albums);
                var rows = new List<IpodRow> { new("All Songs", "b:0", ArtKey: g.ArtKey, Detail: Count(g.Tracks.Count)) };
                for (var k = 0; k < albums.Count; k++) rows.Add(new IpodRow(albums[k].Name, "b:" + (k + 1), ArtKey: albums[k].ArtKey, Detail: Count(albums[k].Tracks.Count)));
                return (new IpodLevel(g.Name, rows, IpodKind.Albums, null, list), null);
            }
            if (id.StartsWith("b:") || id.StartsWith("g:") || id.StartsWith("p:") || id.StartsWith("c:"))
                return (new IpodLevel(g.Name, SongRows(g.Tracks), IpodKind.Songs, g.Tracks), null);
        }
        return (null, null);
    }
}
