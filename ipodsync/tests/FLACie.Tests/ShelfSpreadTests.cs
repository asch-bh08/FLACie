using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Owner, 11 Dec: 7 of Discover's first 10 were from The Fame Monster. A shelf has one song per album and two per artist, interleaved.</summary>
public class ShelfSpreadTests
{
    [Fact]
    public void one_per_album_two_per_artist_and_no_artist_twice_in_a_row()
    {
        var items = new List<(string Artist, string Album, string Title)>();
        for (var i = 0; i < 7; i++) items.Add(("Lady Gaga", "The Fame Monster", "G" + i));
        items.Add(("Lady Gaga", "Born This Way", "B1")); items.Add(("Lady Gaga", "Joanne", "J1"));
        for (var i = 0; i < 4; i++) items.Add(("Artist " + i, "Album " + i, "S" + i));
        var shelf = HomeBuilder.Spread(items, x => x.Artist, x => x.Album, 10);
        Assert.Equal(2, shelf.Count(x => x.Artist == "Lady Gaga"));
        Assert.Single(shelf, x => x.Album == "The Fame Monster");
        Assert.Equal(6, shelf.Count);
        for (var i = 1; i < shelf.Count; i++) Assert.NotEqual(shelf[i - 1].Artist, shelf[i].Artist);
        Assert.Equal("G0", shelf[0].Title);
    }
}
