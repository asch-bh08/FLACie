using FLACie.Core;
using Xunit;

public class RecogniseRoundsTests
{
    static RecogniseRounds.Go Guess(params (string p, int s)[] h) => new(null, h.Select(x => new RecogniseRounds.Hit(x.p, x.s, 10)).ToList(), true);

    [Fact] public void AWeakOneOffGuessIsNotTheAnswerAndItListensAgain()
    {
        var one = new[] { Guess(("random", 24)) };
        Assert.Null(RecogniseRounds.Settle(one).Found);
        Assert.Empty(RecogniseRounds.Settle(one).Guesses);
        Assert.True(RecogniseRounds.More(one));
    }

    [Fact] public void TheSameTopGuessTwiceIsFound()
    {
        var two = new[] { Guess(("song", 30), ("other", 20)), Guess(("song", 41)) };
        Assert.Equal("song", RecogniseRounds.Settle(two).Found!.Path);
        Assert.False(RecogniseRounds.More(two));
    }

    [Fact] public void ASureGoStopsIt()
    {
        var goes = new[] { Guess(("x", 20)), new RecogniseRounds.Go(new("jf:abc", 98, 102), [], true) };
        Assert.Equal("jf:abc", RecogniseRounds.Settle(goes).Found!.Path);
        Assert.False(RecogniseRounds.More(goes));
    }

    [Fact] public void AfterThreeGoesTheLikelyGuessesShowSurestFirst()
    {
        var three = new[] { Guess(("a", 50), ("b", 36)), Guess(("c", 60), ("a", 55)), Guess(("d", 12)) };
        Assert.False(RecogniseRounds.More(three));
        Assert.Equal(new[] { "c", "a", "b" }, RecogniseRounds.Settle(three).Guesses.Select(h => h.Path));
    }
}
