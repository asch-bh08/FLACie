using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

public class TitleGuessTests
{
    [Fact]
    public void A_title_that_names_its_artist_with_by_is_read_both_ways()
    {
        var c = TitleGuess.Candidates("Matthew Ybarra 1", "Fancy by Iggy Azalea feat. Charli XCX");
        Assert.Equal(("Iggy Azalea", "Fancy"), c[0]);
    }

    [Fact]
    public void Artist_dash_title_in_the_title_tag_wins_over_an_uploader()
    {
        var c = TitleGuess.Candidates("SomeChannel", "Iggy Azalea - Fancy (Official Video) ft. Charli XCX");
        Assert.Equal(("Iggy Azalea", "Fancy"), c[0]);
    }

    [Fact]
    public void Video_noise_is_dropped_and_the_tags_kept_when_they_look_right()
    {
        var c = TitleGuess.Candidates("Iggy Azalea", "Fancy (Official Music Video) [HD]");
        Assert.Equal(("Iggy Azalea", "Fancy"), c[0]);
    }

    [Fact]
    public void A_remix_note_stays_part_of_the_title()
    {
        var c = TitleGuess.Candidates("2plut00", "Lady Gaga - Just Dance (Hoodtrap Remix)");
        Assert.Equal(("Lady Gaga", "Just Dance (Hoodtrap Remix)"), c[0]);
    }

    [Fact]
    public void Nothing_to_guess_gives_just_the_tags()
    {
        var c = TitleGuess.Candidates("Adele", "Hello");
        Assert.Equal([("Adele", "Hello")], c);
    }

    [Fact]
    public void No_candidate_repeats() =>
        Assert.Equal(TitleGuess.Candidates("Iggy Azalea", "Iggy Azalea - Fancy").Distinct().Count(), TitleGuess.Candidates("Iggy Azalea", "Iggy Azalea - Fancy").Count);
}
