using FLACie.Core;
using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

public class LyricsAheadTests
{
    static Track T(string path, string title, string artist) => new(path, title, artist, "Alb", artist, 1, 1, 200_000, 2024, null, 0, TrackSource.Jellyfin);

    static readonly IReadOnlyList<Track> Songs =
    [
        T("/music/Iggy Azalea/Fancy.flac", "Fancy", "Iggy Azalea"),
        T("/music/Lady Gaga/Lady Gaga - Just Dance (Hoodtrap Remix).mp3", "Just Dance (Hoodtrap Remix)", "Lady Gaga"),
    ];

    [Fact]
    public void Finds_the_download_by_its_file_name_whatever_the_folder()
    {
        var t = LyricsAhead.Match(Songs, "", "", @"D:\downloads\Lady Gaga - Just Dance (Hoodtrap Remix).mp3");
        Assert.Equal("Just Dance (Hoodtrap Remix)", t?.Title);
    }

    [Fact]
    public void Else_by_title_and_artist_ignoring_case_and_punctuation()
    {
        Assert.Equal("Fancy", LyricsAhead.Match(Songs, "iggy azalea", "FANCY!", null)?.Title);
        Assert.Equal("Just Dance (Hoodtrap Remix)", LyricsAhead.Match(Songs, "Lady Gaga", "Just Dance - Hoodtrap Remix", "/elsewhere/other.mp3")?.Title);
    }

    [Fact]
    public void Not_there_yet_is_null()
    {
        Assert.Null(LyricsAhead.Match(Songs, "Sia", "Chandelier", "/music/Sia/Chandelier.flac"));
        Assert.Null(LyricsAhead.Match(Songs, "Iggy Azalea", "", null));
    }
}
