using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

// a remix with no lyrics of its own shows the original song's (9 Dec)
public class LyricsOriginalTests
{
    [Theory]
    [InlineData("FANCY (HOODTRAP/JERK/JUGG REMIX)", "FANCY")]
    [InlineData("If (Kaytranada Remix)", "If")]
    [InlineData("Levels - Skrillex Remix", "Levels")]
    [InlineData("Too Sweet (Sped Up) [Remix]", "Too Sweet")]
    public void A_remix_title_gives_the_original(string title, string original) => Assert.Equal(original, LyricsService.OriginalTitle(title));

    [Theory]
    [InlineData("Too Sweet")]
    [InlineData("(Don't Fear) The Reaper")]
    [InlineData("Hold On, We're Going Home (feat. Majid Jordan)")]
    public void A_song_that_is_not_a_version_has_none(string title) => Assert.Null(LyricsService.OriginalTitle(title));
}
