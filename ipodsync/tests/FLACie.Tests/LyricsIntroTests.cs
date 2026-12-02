using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Item 31: a long intro gets a "♪" line lit from the start, so timed lyrics never look stuck before the singing.</summary>
public class LyricsIntroTests
{
    [Fact]
    public void A_first_line_half_a_minute_in_gets_an_intro_line_at_zero()
    {
        var l = LyricsService.Parse("[00:31.00]Oh baby all\n[00:35.00]Second line", "LRCLIB")!;
        Assert.Equal(0, l.Lines[0].TimeMs);
        Assert.Equal("", l.Lines[0].Text);
        Assert.Equal("Oh baby all", l.Lines[1].Text);
    }

    [Fact]
    public void A_song_that_starts_singing_at_once_gets_none()
    {
        var l = LyricsService.Parse("[00:01.50]Straight in\n[00:04.00]Next", "LRCLIB")!;
        Assert.Equal("Straight in", l.Lines[0].Text);
    }

    [Fact]
    public void Plain_lyrics_get_none() => Assert.Equal("Just words", LyricsService.Parse("Just words\nMore", "LRCLIB")!.Lines[0].Text);
}
