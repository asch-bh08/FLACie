using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

// owner, 13 Dec: "why did it have to make the radio station? they should be instant": a station made once is shown at once after that
// (even a little old, refreshed behind it) and survives a restart of the server.
public class StationCacheTests
{
    static readonly DateTime T0 = new(2026, 12, 13, 10, 0, 0, DateTimeKind.Utc);
    static IReadOnlyList<RadioStations.Station> One(string name) => [new("radio:" + name, name + " Radio", 3, [new WebTrack("Song", "Artist", 1000)])];

    [Fact]
    public void a_new_station_is_fresh_then_stale_then_gone()
    {
        var c = new StationCache();
        c.Put("gta 6", One("GTA 6"), T0);
        Assert.Equal((true, true), (c.Get("gta 6", T0.AddHours(5)).List is not null, c.Get("gta 6", T0.AddHours(5)).Fresh));
        var stale = c.Get("gta 6", T0.AddDays(3));
        Assert.NotNull(stale.List);
        Assert.False(stale.Fresh);
        Assert.Null(c.Get("gta 6", T0.AddDays(15)).List);
        Assert.Null(c.Get("other", T0).List);
    }

    [Fact]
    public void stations_survive_a_restart_through_the_file()
    {
        var file = Path.Combine(Path.GetTempPath(), "flacie-stations-" + Guid.NewGuid().ToString("N") + ".json");
        try
        {
            var c = new StationCache(file);
            c.Put("gta 6", One("GTA 6"), T0);
            var again = new StationCache(file);
            var got = again.Get("gta 6", T0.AddHours(1));
            Assert.True(got.Fresh);
            Assert.Equal("GTA 6 Radio", got.List![0].Name);
            Assert.Equal("Song", got.List[0].Songs[0].Title);
        }
        finally { File.Delete(file); }
    }

    [Fact]
    public void an_empty_answer_is_never_kept()
    {
        var c = new StationCache();
        c.Put("nothing", [], T0);
        Assert.Null(c.Get("nothing", T0).List);
    }
}
