using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

/// <summary>Queue item 13: GET /api/downloads gives a non-admin the song, how it went and when, never where it came from or where the file is.</summary>
public class DownloadsApiPrivacyTests
{
    static DownloadRecord Rec() => new()
    {
        Id = "a1", Label = "Artist - Song", Kind = "Search", Outcome = "done", Source = "soulseek", Message = "Saved", File = "Artist/Artist - Song.flac",
        Trail = [new TrailStep(DateTime.UtcNow, "soulseek", "found it", false)],
    };

    [Fact]
    public void An_admin_sees_the_source_the_file_and_the_trail()
    {
        var row = DownloadsApi.LogRow(Rec(), admin: true);
        Assert.Equal("soulseek", row.Source);
        Assert.Equal("Artist/Artist - Song.flac", row.File);
        Assert.Single(row.Trail);
    }

    [Fact]
    public void Someone_else_sees_the_song_and_its_outcome_but_no_source_file_or_trail()
    {
        var row = DownloadsApi.LogRow(Rec(), admin: false);
        Assert.Equal("Artist - Song", row.Label);
        Assert.Equal("done", row.Outcome);
        Assert.Null(row.Source);
        Assert.Null(row.File);
        Assert.Empty(row.Trail);
    }
}
