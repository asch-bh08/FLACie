using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Which songs Autoplay takes for one song (4j7, 24 Dec).</summary>
public class SongVersionsTests
{
    static Track Song(string title, string artist, string genre = "Dance") => new(title + artist, title, artist, "Album", artist, 1, 1, 200_000, 1995, null, 0, TrackSource.Jellyfin, Genre: genre);

    [Theory]
    [InlineData("Dreamer (Extended Mix)", "Livin' Joy")]
    [InlineData("Dreamer Extended Mix", "Livin' Joy")]
    [InlineData("Dreamer - Radio Edit", "Livin' Joy")]
    [InlineData("Dreamer Club Mix", "Livin' Joy")]
    [InlineData("Dreamer 12 Inch Version", "Livin' Joy")]
    [InlineData("Dreamer (Live)", "Livin' Joy")]
    [InlineData("Dreamer", "Livin' Joy")]
    [InlineData("Dreamer (Junior Remix)", "Junior")]
    [InlineData("Dreamer", "Junior & Livin' Joy")]
    [InlineData("Dreamer Remix", "Livin' Joy feat. Junior")]
    public void A_version_of_a_song_is_that_song(string title, string artist) => Assert.True(new SongVersions([Song("Dreamer", "Livin' Joy")]).Has(title, artist));

    [Theory]
    [InlineData("Dreamer", "Supertramp")]
    [InlineData("Dreamers", "Livin' Joy")]
    [InlineData("Don't Stop Movin'", "Livin' Joy")]
    public void Another_song_is_not(string title, string artist) => Assert.False(new SongVersions([Song("Dreamer", "Livin' Joy")]).Has(title, artist));

    [Fact]
    public void A_title_that_is_only_such_words_stays_itself()
    {
        Assert.Equal("remix", SongVersions.Base("Remix").Title); Assert.Equal("live", SongVersions.Base("Live").Title); Assert.Equal("in the mix", SongVersions.Base("In the Mix").Title);
        Assert.False(new SongVersions([Song("Remix", "A")]).Has("Dub", "A"));
    }
}
