using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

/// <summary>3v1: a Jellyfin that is away for a while is not a library of broken files.</summary>
public class UnreadSongsTests
{
    static readonly DateTime Now = new(2026, 12, 22, 12, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void Many_in_a_row_stop_the_pass_and_are_asked_again_the_same_day()
    {
        var u = new UnreadSongs();
        for (var i = 1; i < UnreadSongs.InARow; i++) Assert.False(u.Add("s" + i, Now));
        Assert.True(u.Add("last", Now));
        Assert.True(u.Resting("s1", Now.AddHours(1)));                              // the next pass goes past them, so twenty broken files hold nothing up
        Assert.False(u.Resting("s1", Now.AddHours(4))); Assert.False(u.Resting("last", Now.AddHours(4)));
        Assert.False(u.Add("other", Now));                                           // counted from the start again
    }

    [Fact]
    public void A_broken_file_among_good_ones_is_left_alone_for_a_week()
    {
        var u = new UnreadSongs();
        for (var i = 0; i < 100; i++) { Assert.False(u.Add("bad" + i, Now)); u.Read(); }
        Assert.True(u.Resting("bad0", Now.AddDays(6))); Assert.False(u.Resting("bad0", Now.AddDays(8)));
        Assert.False(u.Resting("never tried", Now));
    }
}
