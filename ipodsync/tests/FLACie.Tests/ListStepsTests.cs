using FLACie.Core;
using Xunit;

/// <summary>Lists inside a page open a bit at a time (owner, 14 Dec: "show more show even more show all, based on how long the list is").</summary>
public class ListStepsTests
{
    [Theory]
    [InlineData(0, 0)]
    [InlineData(3, 3)]
    [InlineData(4, 4)]
    [InlineData(5, 3)]
    [InlineData(40, 3)]
    public void A_short_list_shows_whole_and_a_longer_one_starts_at_three(int total, int first) => Assert.Equal(first, ListSteps.First(total));

    [Fact]
    public void Forty_songs_go_more_then_even_more_then_all()
    {
        var shown = ListSteps.First(40);
        Assert.Equal((6, "Show more"), ListSteps.Next(shown, 40));
        Assert.Equal((12, "Show even more"), ListSteps.Next(6, 40));
        Assert.Equal((24, "Show even more"), ListSteps.Next(12, 40));
        Assert.Equal((40, "Show all 40"), ListSteps.Next(24, 40));
    }

    [Fact]
    public void A_longer_list_gets_more_steps()
    {
        var steps = 0;
        for (var shown = ListSteps.First(400); shown < 400; shown = ListSteps.Next(shown, 400).Count) steps++;
        Assert.True(steps > 4, $"{steps} steps");
        var small = 0;
        for (var shown = ListSteps.First(12); shown < 12; shown = ListSteps.Next(shown, 12).Count) small++;
        Assert.Equal(2, small);
    }

    [Fact]
    public void A_step_that_would_leave_two_or_fewer_is_show_all() => Assert.Equal((12, "Show all 12"), ListSteps.Next(6, 12));

    [Fact]
    public void Nothing_more_once_all_show() => Assert.Null(ListSteps.Label(40, 40));
}
