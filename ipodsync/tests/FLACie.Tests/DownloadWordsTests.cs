using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

public class DownloadWordsTests
{
    [Theory]
    [InlineData(DownloadStage.Searching, "Searching Soulseek for a Hi-Res copy…", "Looking for it")]
    [InlineData(DownloadStage.Searching, "Waiting for YouTube's turn…", "Looking for it")]
    [InlineData(DownloadStage.Downloading, "Downloading 80%…", "Downloading 80%")]
    [InlineData(DownloadStage.Downloading, "Getting it from SoundCloud…", "Downloading")]
    [InlineData(DownloadStage.Importing, "Filing into the library…", "Adding it to your library")]
    [InlineData(DownloadStage.Done, "“Good For You” is ready to play (Hi-Res 24-bit / 44.1 kHz)", "“Good For You” is ready to play (Hi-Res 24-bit / 44.1 kHz)")]
    [InlineData(DownloadStage.Failed, "SoundCloud failed: ERROR: [soundcloud] 253876172: This video is DRM protected", "Couldn't get this song")]
    [InlineData(DownloadStage.Failed, DownloadWords.DiskFull, DownloadWords.ServerFull)]
    public void Non_admins_see_the_songs_state_only(DownloadStage stage, string said, string shown) => Assert.Equal(shown, DownloadWords.For(stage, said, admin: false));

    [Fact]
    public void Admins_see_FLACies_words_without_the_trailing_dots() =>
        Assert.Equal("Searching Soulseek for a Hi-Res copy", DownloadWords.For(DownloadStage.Searching, "Searching Soulseek for a Hi-Res copy…", admin: true));
}
