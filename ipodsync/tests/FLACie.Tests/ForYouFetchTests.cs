using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Which recommended songs are fetched on their own (owner, 1 Dec): the library's own songs never, each once, none that just failed, at most the cap.</summary>
public class ForYouFetchTests
{
    static CatalogSong S(string title, string artist = "A") => new(artist, title, "", null, 200_000, 1, 1);
    static readonly HashSet<string> None = [];

    [Fact]
    public void TakesTheRecommendedSongsTheLibraryLacksInOrderUpToTheCap()
    {
        var picks = ForYouFetch.Pick([S("One"), S("Two"), S("Three"), S("Four")], s => s.Title == "Two", None, _ => false, 2);
        Assert.Equal(["One", "Three"], picks.Select(p => p.Title));
    }

    [Fact]
    public void ASongTriedBeforeOrJustFailedIsSkipped()
    {
        var tried = new HashSet<string> { Matching.MatchKey("One", "A") };
        var picks = ForYouFetch.Pick([S("One"), S("Two"), S("Three")], _ => false, tried, s => s.Title == "Two", 10);
        Assert.Equal(["Three"], picks.Select(p => p.Title));
    }

    [Fact]
    public void TheSameSongOnTwoShelvesIsFetchedOnce()
    {
        var picks = ForYouFetch.Pick([S("One"), S("ONE"), S("One")], _ => false, None, _ => false, 10);
        Assert.Single(picks);
    }

    [Fact]
    public void ACapOfNothingFetchesNothing() => Assert.Empty(ForYouFetch.Pick([S("One")], _ => false, None, _ => false, 0));
}
