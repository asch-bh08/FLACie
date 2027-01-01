using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>4u6: a song's one label, the same rule in every list (the phone's: SongLabelsTest.kt).</summary>
public class SongLabelsTests
{
    static Track Song(TrackSource source, string path = "x") => new(path, "A", "B", "", "B", 1, 1, 1000, 2000, null, 0, source);
    static readonly Track Stream = Song(TrackSource.Cloud, "/api/stream?t=A&a=B&fmt=AAC&kbps=131");
    static string Say(SongLabel? l) => l is null ? "-" : $"{l.Kind} {l.Mark} {l.Word}";

    [Theory]
    [InlineData(TrackSource.Jellyfin, "HI-RES", "hires jf Hi-Res")]
    [InlineData(TrackSource.Jellyfin, "FLAC", "lossless jf FLAC")]
    [InlineData(TrackSource.Jellyfin, "MP3", "lossy jf MP3")]
    [InlineData(TrackSource.Jellyfin, "", "lossless jf ")]
    [InlineData(TrackSource.Nas, "FLAC", "lossless nas FLAC")]
    public void A_library_song_says_where_it_is_and_its_quality(TrackSource source, string fmt, string want) => Assert.Equal(want, Say(SongLabels.Of(Song(source), fmt)));

    [Fact]
    public void A_song_that_is_not_in_the_library_has_no_library_mark_but_its_state()
    {
        Assert.Equal("cloud cloud Streaming", Say(SongLabels.Of(Stream, "")));
        Assert.Equal("cloud cloud Streaming", Say(SongLabels.Of(Song(TrackSource.Cloud), "FLAC")));
        Assert.Equal("cloud cloud Streaming", Say(SongLabels.Of(Song(TrackSource.Cloud), "HI-RES")));
        Assert.Equal("dl dl 43 %", Say(SongLabels.Of(Stream, "", new(DownloadTagState.Downloading, "Downloading 43%…"))));
        Assert.Equal("dl dl Downloading", Say(SongLabels.Of(Stream, "", new(DownloadTagState.Downloading, "Searching…"))));
    }

    [Fact]
    public void An_album_says_nothing_of_a_song_until_it_can_be_heard_and_a_plain_list_never()
    {
        Assert.Equal("-", Say(SongLabels.Of(Stream, "", album: true)));
        Assert.Equal("cloud cloud Streaming", Say(SongLabels.Of(Stream, "", heard: Stream.Path, album: true)));
        Assert.Equal("lossless nas FLAC", Say(SongLabels.Of(Song(TrackSource.Cloud), "FLAC", album: true)));
        Assert.Equal("-", Say(SongLabels.Of(Stream, "", plain: true)));
    }

    [Theory]
    [InlineData("Downloading 43%…", 43)] [InlineData("Downloading 55.4 %", 55)] [InlineData("Searching…", null)] [InlineData(null, null)] [InlineData("400%", null)]
    public void The_percent_comes_out_of_the_words(string? said, int? want) => Assert.Equal(want, DownloadTags.Percent(said));
}
