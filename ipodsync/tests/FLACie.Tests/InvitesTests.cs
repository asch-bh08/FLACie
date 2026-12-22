using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Invites to a jam or a live station (owner, 17 Dec, 2c6): sent to one person at a time, seen until joined, dismissed or 12 hours old,
/// and a name said to the DJ found even when misheard ("Dan" for Dad).</summary>
public class InvitesTests
{
    static readonly Person Dad = new("id-dad", "Dad"), Mum = new("id-mum", "Mum"), Sam = new("id-sam", "Sam Jones");

    [Fact] public void An_invite_reaches_only_the_person_it_was_sent_to()
    {
        var book = new InviteBook(); var told = new List<string>(); book.Sent += told.Add;
        var inv = book.Send("id-me", "Alex", Dad.Id, "station", "backroads", "Backroads", at: 1_000);
        Assert.Equal(["id-dad"], told);
        Assert.Equal("Backroads", Assert.Single(book.For(Dad.Id, 2_000)).Name);
        Assert.Empty(book.For(Mum.Id, 2_000));
        Assert.Equal("Alex", inv.FromName);
    }

    [Fact] public void Sending_again_does_not_stack_and_dismissed_or_old_ones_go()
    {
        var book = new InviteBook();
        var a = book.Send("id-me", "Alex", Dad.Id, "jam", "g1", "Alex's Jam", at: 1_000);
        book.Send("id-me", "Alex", Dad.Id, "jam", "g1", "Alex's Jam", at: 2_000);
        Assert.Single(book.For(Dad.Id, 3_000));
        Assert.True(book.Dismiss(Dad.Id, book.For(Dad.Id, 3_000)[0].Id));
        Assert.Empty(book.For(Dad.Id, 3_000));
        book.Send("id-me", "Alex", Mum.Id, "station", "x", "X", at: 0);
        Assert.Empty(book.For(Mum.Id, InviteBook.LifeMs + 1));
        _ = a;
    }

    [Fact] public void Nobody_invites_themselves()
        => Assert.Throws<ArgumentException>(() => new InviteBook().Send("id-me", "Alex", "id-me", "jam", "g", "J", at: 0));

    [Theory]
    [InlineData("dad", "Dad", true)]
    [InlineData("Dad", "Dad", true)]
    [InlineData("dan", "Dad", false)]       // one letter off: asked first, "did you mean Dad?"
    [InlineData("mom", "Mum", false)]
    [InlineData("sam", "Sam Jones", true)]  // a first name is enough when only one person has it
    [InlineData("jones", "Sam Jones", true)]
    public void A_name_is_found_or_asked_about(string said, string expected, bool sure)
    {
        var m = People.Find(said, [Dad, Mum, Sam]);
        Assert.NotNull(m);
        Assert.Equal(expected, m!.Value.Person.Name);
        Assert.Equal(sure, m.Value.Sure);
    }

    [Fact] public void A_name_nobody_has_is_nobody()
        => Assert.Null(People.Find("bartholomew", [Dad, Mum, Sam]));

    [Fact] public async Task The_open_line_answers_when_an_invite_comes_and_never_misses_one()
    {
        var book = new InviteBook(); var long_ = TimeSpan.FromSeconds(20);
        var wait = book.WaitAsync(Dad.Id, "", () => 1, long_);
        Assert.False(wait.IsCompleted);
        var a = book.Send(Mum.Id, "Mum", Dad.Id, "jam", "g", "J", at: 1);
        Assert.Equal(a.Id, Assert.Single(await wait.WaitAsync(TimeSpan.FromSeconds(5))).Id);
        // one sent while the line is being opened (the clock is read between the two): heard at once
        Invite? b = null;
        var second = await book.WaitAsync(Dad.Id, a.Id, () => { b ??= book.Send(Mum.Id, "Mum", Dad.Id, "station", "s", "S", at: 2); return 3; }, long_).WaitAsync(TimeSpan.FromSeconds(5));
        Assert.Equal(b!.Id, second[0].Id);
        // nothing new: the list as it is, when the time is up
        Assert.Equal(2, (await book.WaitAsync(Dad.Id, b.Id, () => 3, TimeSpan.FromMilliseconds(50))).Count);
    }
}
