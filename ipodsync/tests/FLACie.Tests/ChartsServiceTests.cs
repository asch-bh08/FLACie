using FLACie.Core;
using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

public class ChartsServiceTests
{
    static List<CatalogSong> Songs(int n) => Enumerable.Range(1, n).Select(i => new CatalogSong("A" + i, "S" + i, "", null, 0, 0, 0)).ToList();

    [Fact]
    public async Task Songs_nobody_has_do_not_take_the_places_of_the_next_on_the_chart()
    {
        var asked = new List<string>();
        Task<bool> Fetch(CatalogSong c) { asked.Add(c.Title); return Task.FromResult(c.Title is not ("S1" or "S2")); }
        Assert.Equal((2, false), await ChartsService.TakeAsync(Songs(50), 2, () => true, Fetch));
        Assert.Equal(["S1", "S2", "S3", "S4"], asked);
    }

    [Fact]
    public async Task It_stops_after_three_tries_for_each_place_or_when_the_storage_is_full()
    {
        var asked = 0;
        Assert.Equal((0, false), await ChartsService.TakeAsync(Songs(50), 2, () => true, _ => { asked++; return Task.FromResult(false); }));
        Assert.Equal(6, asked);
        Assert.Equal((1, true), await ChartsService.TakeAsync(Songs(50), 5, () => asked < 7, _ => { asked++; return Task.FromResult(true); }));
        Assert.Equal((0, false), await ChartsService.TakeAsync(Songs(5), 0, () => true, _ => Task.FromResult(true)));
    }
}
