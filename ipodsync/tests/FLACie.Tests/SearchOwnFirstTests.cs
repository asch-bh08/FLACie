using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Owner, 3 Dec: searching "golddust" put "Golddust" by Danny Brown above their own favourite (and offline) "Gold Dust" by DJ Fresh.</summary>
public class SearchOwnFirstTests
{
    static readonly (string title, string artist)[] Songs = [("Golddust", "Danny Brown"), ("Gold Dust", "DJ Fresh")];
    static SearchRank.Doc D((string title, string artist) s) => new(s.title, s.artist, "");

    [Fact] public void TheTitleTypedWithoutItsSpaceIsAsGoodAsTheWord() =>
        Assert.Equal(SearchRank.Score(new("golddust"), D(Songs[0]), false), SearchRank.Score(new("golddust"), D(Songs[1]), false));

    [Fact] public void YourOwnSongComesFirstAmongCloseMatches()
    {
        var r = SearchRank.Rank(Songs, D, "golddust", 10, boost: s => s.artist == "DJ Fresh" ? 30 : 0);
        Assert.Equal("DJ Fresh", r[0].artist);
    }

    [Fact] public void TheBoostNeverMakesAMatch() =>
        Assert.Single(SearchRank.Rank(new (string title, string artist)[] { ("Gold Dust", "DJ Fresh"), ("Kryptonite", "DJ Fresh") }, D, "gold dust", 10, boost: _ => 40));

    [Fact] public void TheBoostDoesNotLiftAWordStartAboveAnExactTitle()
    {
        var r = SearchRank.Rank(new (string title, string artist)[] { ("Golden Days", "Mine"), ("Gold", "Stranger") }, D, "gold", 10, boost: s => s.artist == "Mine" ? SearchRank.MaxBoost : 0);
        Assert.Equal("Stranger", r[0].artist);
    }
}
