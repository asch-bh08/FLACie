using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>4x8 (29 Dec): a list found online writes its songs as the library does, so the ones it has are known.</summary>
public class UploadNamesTests
{
    [Theory]
    [InlineData("Nova - Glass feat Mira", "Nova", "Glass (feat. Mira)")]
    [InlineData("Nova & The Tides - Low Sun", "Nova & The Tides", "Low Sun")]
    [InlineData("Nova - Nova - Summit ft. Ella Reed", "Nova", "Summit (feat. Ella Reed)")]
    [InlineData("Glass - Live", "Nova", "Glass - Live")]
    [InlineData("Orin - Glass", "Nova", "Orin - Glass")]
    [InlineData("Glass (feat. Mira)", "Nova", "Glass (feat. Mira)")]
    [InlineData("Little Feat", "Nova", "Little Feat")]
    public void The_artist_is_not_repeated_and_a_guest_stands_in_brackets(string upload, string artist, string title) =>
        Assert.Equal(new WebTrack(title, artist), WebTrack.FromUpload(upload, artist));

    [Fact]
    public void A_song_the_library_has_is_known_under_an_uploads_name()
    {
        var t = WebTrack.FromUpload("Nova - Glass feat Mira", "Nova");
        Assert.Equal(Matching.MatchKey("Glass", "Nova"), Matching.MatchKey(t.Title, t.Artist));
        Assert.NotEqual(Matching.MatchKey("Glass", "Nova"), Matching.MatchKey("Nova - Glass feat Mira", "Nova"));   // what went wrong
    }
}
