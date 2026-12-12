using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Owner, 12 Dec ~23:59: "make sure no accoutn bans or crashes". 12 upgrade lanes searching 2 s apart got the account cut off by the Soulseek server.</summary>
public class SearchPaceTests
{
    static readonly DateTime T0 = new(2026, 12, 13, 0, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void background_searches_are_spaced_wider_than_a_tap()
    {
        Assert.True(SearchPace.GapMs(patient: true) >= 6_000);
        Assert.True(SearchPace.GapMs(patient: false) <= 2_000);
    }

    [Fact]
    public void a_refusal_rests_background_searches_and_the_rest_doubles_up_to_an_hour()
    {
        var p = new SearchPace();
        Assert.Null(p.RestingUntil(T0));
        p.Refused(T0);
        Assert.Equal(T0.AddMinutes(10), p.RestingUntil(T0.AddMinutes(1)));
        p.Refused(T0.AddMinutes(10));
        Assert.Equal(T0.AddMinutes(30), p.RestingUntil(T0.AddMinutes(11)));
        for (var i = 0; i < 6; i++) p.Refused(T0.AddHours(1 + i));
        Assert.Equal(T0.AddHours(6).AddMinutes(60), p.RestingUntil(T0.AddHours(6)));
        Assert.Null(p.RestingUntil(T0.AddHours(8)));
    }

    [Fact]
    public void a_good_search_resets_the_rest_to_ten_minutes()
    {
        var p = new SearchPace();
        p.Refused(T0); p.Refused(T0.AddMinutes(10)); p.Worked();
        p.Refused(T0.AddHours(2));
        Assert.Equal(T0.AddHours(2).AddMinutes(10), p.RestingUntil(T0.AddHours(2)));
    }

    [Theory]
    [InlineData("HTTP 409", true)]
    [InlineData("HTTP 502", true)]
    [InlineData("HTTP 503", true)]
    [InlineData("The server connection must be connected and logged in to perform a search (currently: Disconnected)", true)]
    [InlineData("HTTP 429", false)]
    [InlineData("HTTP 404", false)]
    public void what_counts_as_soulseek_refusing(string message, bool refused) => Assert.Equal(refused, SearchPace.IsRefusal(message));
}
