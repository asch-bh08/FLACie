using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Song info's version line (owner, 10 Dec: "real info like year etc, remix etc"): what a title says about the recording.</summary>
public class SongVersionTests
{
    [Theory]
    [InlineData("Titanium (David Guetta Remix)", "Remix by David Guetta")]
    [InlineData("Titanium [Alesso Remix]", "Remix by Alesso")]
    [InlineData("Levels - Skrillex Remix", "Remix by Skrillex")]
    [InlineData("Strobe (Extended Mix)", "Extended mix")]
    [InlineData("Strobe - Radio Edit", "Radio edit")]
    [InlineData("Bohemian Rhapsody (Remastered 2011)", "Remastered 2011")]
    [InlineData("Bohemian Rhapsody - 2011 Remaster", "Remastered 2011")]
    [InlineData("Yellow (Live at Glastonbury)", "Live at Glastonbury")]
    [InlineData("Wonderwall (Acoustic Version)", "Acoustic version")]
    [InlineData("Sandstorm (Original Mix)", "Original mix")]
    [InlineData("Kill Everybody (Noisia VIP)", "VIP by Noisia")]
    [InlineData("Heat Waves (Slowed + Reverb)", "Slowed + reverb")]
    [InlineData("Lose Yourself (Instrumental)", "Instrumental")]
    public void A_version_in_the_title_is_named(string title, string want) => Assert.Equal(want, SongVersion.Of(title, "").Version);

    [Theory]
    [InlineData("Scatman (Ski-ba-bop-ba-dop-bop)")]
    [InlineData("Plain Song")]
    [InlineData("Don't Stop Me Now")]
    public void A_title_with_no_version_has_none(string title) => Assert.Equal("", SongVersion.Of(title, "").Version);

    [Theory]
    [InlineData("Stay (feat. Justin Bieber)", "Kid LAROI", "Justin Bieber")]
    [InlineData("Stay [ft. Justin Bieber] (Remix)", "Kid LAROI", "Justin Bieber")]
    [InlineData("Stay", "The Kid LAROI feat. Justin Bieber", "Justin Bieber")]
    [InlineData("Stay", "The Kid LAROI", "")]
    public void Featured_artists_come_from_the_title_or_the_artist(string title, string artist, string want) => Assert.Equal(want, SongVersion.Of(title, artist).Featuring);

    [Fact]
    public void A_remix_with_a_guest_has_both() =>
        Assert.Equal(("Remix by Tiësto", "Ava Max"), (SongVersion.Of("Sweet But Psycho (feat. Ava Max) [Tiësto Remix]", "").Version, SongVersion.Of("Sweet But Psycho (feat. Ava Max) [Tiësto Remix]", "").Featuring));
}
