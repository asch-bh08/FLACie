using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>3y8, 23 Dec: an artist or album looked up in the library's index is the one a walk through all of them finds.</summary>
public class LibraryIndexTests
{
    static readonly Library Lib = new(BigLibraryBench.Tracks(4000));

    [Fact]
    public void The_index_answers_as_the_walk_did()
    {
        foreach (var g in Lib.Albums)
        {
            var key = g.Tracks[0].AlbumKey;
            Assert.Same(Lib.Albums.First(a => string.Equals(a.Tracks[0].AlbumKey, key, StringComparison.OrdinalIgnoreCase)), Lib.AlbumOf(key));
            Assert.Same(Lib.AlbumOf(key), Lib.AlbumOf(key.ToUpperInvariant()));
        }
        foreach (var a in Lib.Artists) Assert.Same(a, Lib.ArtistNamed(a.Name.ToUpperInvariant()));
    }

    [Fact]
    public void What_is_not_there_is_nothing()
    {
        Assert.Null(Lib.AlbumOf("nobody|nothing")); Assert.Null(Lib.ArtistNamed("Nobody")); Assert.Null(Lib.ArtistNamed(""));
        var none = new Library([]); Assert.Null(none.AlbumOf("a|b")); Assert.Null(none.ArtistNamed("a"));
    }
}
