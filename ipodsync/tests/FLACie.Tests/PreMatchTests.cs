using FLACie.Core;
using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

// Home's recommended songs matched ahead overnight (9 Dec): only the ones the library lacks, each once, Home's order, YouTube-safe count.
public class PreMatchTests
{
    static CatalogSong C(string title, string artist = "Artist") => new(artist, title, "Album", null, 200_000, 1, 1);

    [Fact]
    public void Only_songs_the_library_lacks_each_once_in_order()
    {
        var picked = PreMatchService.Pick([C("A"), C("B"), C("a"), C("C"), C(""), C("D")], c => c.Title == "C", 10);
        Assert.Equal(["A", "B", "D"], picked.Select(c => c.Title));
    }

    [Fact]
    public void At_most_the_night_s_share_and_only_in_the_small_hours()
    {
        Assert.Equal(PreMatchService.PerNight, PreMatchService.Pick(Enumerable.Range(0, 100).Select(i => C("S" + i)), _ => false, PreMatchService.PerNight).Count);
        Assert.True(PreMatchService.Night(3));
        Assert.False(PreMatchService.Night(20));
        Assert.False(PreMatchService.Night(6));
    }
}
