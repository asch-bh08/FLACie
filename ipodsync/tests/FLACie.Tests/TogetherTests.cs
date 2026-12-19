using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>The Together page (owner, 18 Dec, 2h0: "B do a together page and make it avaibe to invite people to live radios and jams"): invites wait
/// there until joined or put away; "Not now" on the drop-in notice only stops it dropping in again.</summary>
public class TogetherTests
{
    [Fact]
    public void Not_now_keeps_the_invite_waiting_on_Together_but_stops_the_notice()
    {
        var b = new InviteBook();
        var i = b.Send("dad", "Dad", "me", "jam", "g1", "Sunday jam", 1000);
        Assert.Equal(i.Id, b.Notice("me", 2000)?.Id);
        Assert.True(b.Seen("me", i.Id));
        Assert.Null(b.Notice("me", 2000));
        Assert.Single(b.For("me", 2000));
        Assert.Equal(1, b.Waiting("me", 2000));
    }

    [Fact]
    public void Put_away_is_gone_from_Together()
    {
        var b = new InviteBook();
        var i = b.Send("dad", "Dad", "me", "station", "s1", "Backroad", 1000);
        Assert.True(b.Dismiss("me", i.Id));
        Assert.Empty(b.For("me", 2000));
        Assert.Equal(0, b.Waiting("me", 2000));
    }

    [Fact]
    public void The_same_invite_sent_again_drops_in_again()
    {
        var b = new InviteBook();
        var i = b.Send("dad", "Dad", "me", "jam", "g1", "Sunday jam", 1000);
        b.Seen("me", i.Id);
        var again = b.Send("dad", "Dad", "me", "jam", "g1", "Sunday jam", 5000);
        Assert.Equal(again.Id, b.Notice("me", 6000)?.Id);
    }
}
