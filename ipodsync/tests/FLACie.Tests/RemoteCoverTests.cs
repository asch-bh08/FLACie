using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Owner, 13 Dec (1b3): "3 differnt cover arts" for one song. Another device's song shows the cover this library shows for it, not Jellyfin's own picture.</summary>
public class RemoteCoverTests
{
    static ConnectSession Playing(string? item) => new("s", "Phone", "FLACie", "me", false, true, item, "Impossible (Radio Edit)", "Captain Hollywood Project", 0, 254_400, false, [], "jfCompilationPicture");

    [Fact] public void A_song_in_the_library_shows_the_librarys_cover()
    {
        var lib = new Library([new Track("/p/x", "Impossible (Radio Edit)", "Captain Hollywood Project", "Impossible", "Captain Hollywood Project", 2, 1, 254_400, 1993, "exChosen", 0, TrackSource.Jellyfin, JellyfinId: "877e7bb10eec5eef416c403ebb265f65")]);
        Assert.Equal("exChosen", ConnectCover.For(Playing("877e7bb10eec5eef416c403ebb265f65"), lib));
    }

    [Fact] public void A_song_the_library_does_not_have_keeps_jellyfins() =>
        Assert.Equal("jfCompilationPicture", ConnectCover.For(Playing("00000000000000000000000000000000"), new Library([])));
}
