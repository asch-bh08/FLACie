using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// Owner, 21 Dec (3n0): lyrics showed "…" and "…" as words.
public class LyricsTagTests
{
    [Fact]
    public void End_tags_and_word_timings_are_not_words()
    {
        var l = LyricsService.Parse("[02:37.10][end:02:39.046] (I can't <02:37.50>forget you, get you now)\n[02:40.00][end:02:40.289]", "lrclib")!;
        Assert.Equal("(I can't forget you, get you now)", l.Lines.First(x => x.Text.Length > 0).Text);
        Assert.DoesNotContain(l.Lines, x => x.Text.Contains("end:") || x.Text.Contains('<'));
    }
}
