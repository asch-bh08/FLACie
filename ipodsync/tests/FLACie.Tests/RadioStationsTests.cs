using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Radio stations for any search (owner, 10 Dec night): stations from the playlists found, songs pooled with no repeats.</summary>
public class RadioStationsTests
{
    static WebPlaylist L(string name, params string[] songs) =>
        new("spotify", name.GetHashCode().ToString(), name, WebPlaylistKind.Other, "", songs.Select(s => new WebTrack(s, "A " + s)).ToList());
    static readonly Func<string, string, bool> None = (_, _) => false;

    [Fact]
    public void the_search_gets_its_own_station_and_one_for_each_shared_theme()
    {
        var lists = new[]
        {
            L("GTA 6 Radio", "a", "b"), L("gta 6 soundtrack", "b", "c"), L("GTA San Andreas radio stations", "d"), L("gta san andreas", "e"),
            L("GTA Vice City", "f"), L("GTA playlist", "g"),
        };
        var st = RadioStations.For("gta", lists, None);
        Assert.Equal(["GTA Radio", "GTA 6 Radio", "GTA San Radio"], st.Select(s => s.Name));
        Assert.Equal(6, st[0].Lists);
        Assert.Equal(2, st[1].Lists);
    }

    [Fact]
    public void too_few_lists_make_no_station()
    {
        Assert.Empty(RadioStations.For("gta", [L("GTA 6 Radio", "a")], None));
        Assert.Empty(RadioStations.For("gta", [L("GTA 6 Radio", "a"), L("empty")], None));
    }

    [Fact]
    public void songs_come_once_the_most_shared_first_then_round_robin()
    {
        var pool = RadioStations.Pool([L("x", "a", "b", "c"), L("y", "d", "b", "e")], None);
        Assert.Equal(["b", "a", "d", "c", "e"], pool.Select(t => t.Title));
    }

    /// <summary>24 Dec (3w4): an hour of a station, recorded and put in somebody's playlist, stood in a mix as one song.</summary>
    [Fact]
    public void a_long_recording_is_never_a_song_of_a_mix()
    {
        WebPlaylist list(string id) => new("soundcloud", id, "dance " + id, WebPlaylistKind.Other, "", [new("Dance station, one hour", "Somebody", 3_600_000), new("A song", "B", 200_000), new("No length known", "C")]);
        Assert.Equal(["A song", "No length known"], RadioStations.For("dance", [list("1"), list("2")], None)[0].Songs.Select(t => t.Title));
        Track own(string title, long ms) => new("/" + title, title, "Dance Act", "Al", "Dance Act", 1, 1, ms, 0, null, 0, TrackSource.Jellyfin);
        Assert.Equal(["Short"], RadioStations.FromLibrary("dance", [own("Short", 200_000), own("Whole show", 3_600_000)])!.Songs.Select(t => t.Title));
    }

    [Fact]
    // owner, 13 Dec: "…": owning a song never moves it up a station
    public void owning_a_song_never_moves_it_up_the_station()
    {
        var pool = RadioStations.Pool([L("x", "a", "b"), L("y", "c", "d")], (t, _) => t == "d");
        Assert.Equal(["a", "c", "b", "d"], pool.Select(t => t.Title));
    }

    [Fact]
    public void another_version_of_a_song_is_the_same_song()
    {
        var pool = RadioStations.Pool([new WebPlaylist("deezer", "1", "x", WebPlaylistKind.Other, "", [new("Dreamer", "Livin' Joy"), new("Dreamer (7\" Mix)", "Livin' Joy")])], None);
        Assert.Single(pool);
    }

    static Track Lib(string title, string artist) => new("/lib/" + title, title, artist, "Al", artist, 1, 1, 200_000, 2000, null, 0, TrackSource.Jellyfin);

    [Fact]
    public void a_station_plays_the_library_file_where_there_is_one_and_streams_the_rest()
    {
        var songs = new List<WebTrack> { new("One", "X", 180_000), new("Two & Three", "Y Z", 0), new("Four", "W") };
        var q = RadioStations.Queue(songs, (t, a) => t == "Four" ? Lib(t, a) : null, onlyMine: false);
        Assert.Equal(3, q.Count);
        Assert.Equal("/api/stream?artist=X&title=One&dur=180", q[0].Path);
        Assert.Equal(TrackSource.Cloud, q[0].Source);
        Assert.Equal(180_000, q[0].DurationMs);
        Assert.Equal("/api/stream?artist=Y%20Z&title=Two%20%26%20Three&dur=0", q[1].Path);
        Assert.Equal("/lib/Four", q[2].Path);
    }

    [Fact]
    public void only_songs_i_have_leaves_the_streams_out()
    {
        var songs = new List<WebTrack> { new("One", "X"), new("Four", "W") };
        var q = RadioStations.Queue(songs, (t, a) => t == "Four" ? Lib(t, a) : null, onlyMine: true);
        Assert.Equal(["/lib/Four"], q.Select(t => t.Path));
    }

    [Fact]
    public void the_station_id_names_its_search()
    {
        Assert.Equal("gta 6", RadioStations.SeedOf("radio:gta-6"));
        Assert.Equal("", RadioStations.SeedOf("nope"));
    }

    [Fact]
    public void with_no_outside_lists_a_station_comes_from_the_library()
    {
        Track T(string title, string artist, string genre) => new("/l/" + title, title, artist, "Al", artist, 1, 1, 1000, 2000, null, 0, TrackSource.Jellyfin, Genre: genre);
        var lib = new[] { T("a", "Drake", "Hip-Hop"), T("b", "Other", "Rock"), T("c", "Future", "Hip-Hop"), T("d", "Drake", "R&B") };
        var hh = RadioStations.FromLibrary("hip hop", lib);
        Assert.NotNull(hh);
        Assert.Equal("Hip Hop Radio", hh!.Name);
        Assert.Equal("radio:hip-hop", hh.Id);
        Assert.Equal(["a", "c"], hh.Songs.Select(x => x.Title).OrderBy(x => x));
        var dr = RadioStations.FromLibrary("drake", lib)!;
        Assert.Equal(["a", "d"], dr.Songs.Select(x => x.Title).OrderBy(x => x));
        Assert.Null(RadioStations.FromLibrary("jazz", lib));
    }

    // owner, 13 Dec: a station's cover is a collage of its songs' covers: four different artists where it has them
    [Fact]
    public void A_station_cover_takes_songs_of_four_different_artists()
    {
        var songs = new List<WebTrack> { new("a1", "A"), new("a2", "A"), new("b1", "B"), new("c1", "C"), new("c2", "C"), new("d1", "D"), new("e1", "E") };
        Assert.Equal(["a1", "b1", "c1", "d1"], RadioStations.CoverPicks(songs, 4).Select(w => w.Title));
        Assert.Equal(["a1", "a2"], RadioStations.CoverPicks([new("a1", "A"), new("a2", "A")], 4).Select(w => w.Title));   // too few artists: fill from the rest
    }
}
