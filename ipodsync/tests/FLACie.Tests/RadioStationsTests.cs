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

    [Fact]
    public void the_librarys_songs_come_a_step_ahead()
    {
        var pool = RadioStations.Pool([L("x", "a", "b"), L("y", "c", "d")], (t, _) => t == "d");
        Assert.Equal("d", pool[0].Title);
    }

    [Fact]
    public void another_version_of_a_song_is_the_same_song()
    {
        var pool = RadioStations.Pool([new WebPlaylist("deezer", "1", "x", WebPlaylistKind.Other, "", [new("Dreamer", "Livin' Joy"), new("Dreamer (7\" Mix)", "Livin' Joy")])], None);
        Assert.Single(pool);
    }
}
