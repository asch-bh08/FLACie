using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Owner, 11 Dec ("LOL"): "Various Artists" showed as an artist with a compilation's cover. No-name credits are never an artist.</summary>
public class NoNameArtistTests
{
    static Track T(int n, string artist, string albumArtist) =>
        new($"/m/{n}.flac", $"Song {n}", artist, "Now 42", albumArtist, n, 1, 100_000, 2000, null, 0, TrackSource.Jellyfin, $"/m/{n}.flac", n.ToString("x32"));

    [Fact]
    public void various_artists_unknown_and_blank_are_never_an_artist_and_their_songs_go_under_the_track_artist()
    {
        var lib = new Library([
            T(1, "Terry Wogan", "Various Artists"), T(2, "Blur", "VA"), T(3, "Blur", "Various"),
            T(4, "Unknown Artist", ""), T(5, "", ""), T(6, "Oasis", "Oasis"),
        ]);
        Assert.Equal(["Blur", "Oasis", "Terry Wogan"], lib.Artists.Select(a => a.Name).Order().ToArray());
        Assert.Equal(2, lib.Artists.Single(a => a.Name == "Blur").Tracks.Count);
        // the songs themselves are all still there
        Assert.Equal(6, lib.Songs.Count);
    }
}
