using FLACie.Core;
using FLACie.Server.Dj;
using Xunit;

namespace FLACie.Tests;

/// <summary>The DJ invites people (owner, 17 Dec, 2c6 and 2c7: "if i say invirte dan to this station and then it asked did u mean dad").</summary>
public class DjInviteTests
{
    static readonly Person Dad = new("id-dad", "Dad"), Mum = new("id-mum", "Mum"), Sam = new("id-sam", "Sam Jones");
    static DjAskUnderstandTests.User OnBackroads() => new() { Others = [Dad, Mum, Sam], Where = new("station", "backroads", "Backroads", 0) };

    [Fact] public async Task A_name_it_knows_is_invited_at_once()
    {
        var u = OnBackroads(); var dj = new DjAskEngine();
        var a = await dj.AnswerAsync(u, "invite dad to this station", null, []);
        Assert.Equal(Dad, Assert.Single(u.Invited).To);
        Assert.Equal("backroads", u.Invited[0].At.What);
        Assert.Contains("Dad", a.Say); Assert.Contains("Backroads", a.Say);
    }

    [Theory]
    [InlineData("yes")]
    [InlineData("yeah")]
    [InlineData("dad")]
    public async Task A_misheard_name_is_asked_about_first(string reply)
    {
        var u = OnBackroads(); var dj = new DjAskEngine();
        var a = await dj.AnswerAsync(u, "invite dan to this station", null, []);
        Assert.Contains("Did you mean Dad?", a.Say);
        Assert.Empty(u.Invited);
        var b = await dj.AnswerAsync(u, reply, null, []);
        Assert.Equal(Dad, Assert.Single(u.Invited).To);
        Assert.Contains("Dad", b.Say);
    }

    [Fact] public async Task No_means_nobody_is_invited()
    {
        var u = OnBackroads(); var dj = new DjAskEngine();
        await dj.AnswerAsync(u, "invite dan to the station", null, []);
        await dj.AnswerAsync(u, "no", null, []);
        Assert.Empty(u.Invited);
    }

    [Fact] public async Task Two_at_once_and_to_the_jam()
    {
        var u = OnBackroads(); u.Where = new("jam", "g1", "Alex's Jam", 0); var dj = new DjAskEngine();
        var a = await dj.AnswerAsync(u, "invite mum and sam to the jam", null, []);
        Assert.Equal([Mum, Sam], u.Invited.Select(x => x.To));
        Assert.Contains("Jam", a.Say);
    }

    [Fact] public async Task Everyone_is_asked_about_first()
    {
        var u = OnBackroads(); var dj = new DjAskEngine();
        var a = await dj.AnswerAsync(u, "invite everyone", null, []);
        Assert.Contains("all 3", a.Say, StringComparison.OrdinalIgnoreCase);
        await dj.AnswerAsync(u, "yes", null, []);
        Assert.Equal(3, u.Invited.Count);
    }

    [Fact] public async Task Not_on_anything_says_so()
    {
        var u = OnBackroads(); u.Where = null; var dj = new DjAskEngine();
        var a = await dj.AnswerAsync(u, "invite dad", null, []);
        Assert.Empty(u.Invited);
        Assert.Contains("not in a Jam or on a live station", a.Say);
    }

    [Fact] public async Task Nobody_by_that_name()
    {
        var u = OnBackroads(); var dj = new DjAskEngine();
        var a = await dj.AnswerAsync(u, "invite bartholomew to this station", null, []);
        Assert.Empty(u.Invited);
        Assert.Contains("nobody called Bartholomew", a.Say);
    }
}
