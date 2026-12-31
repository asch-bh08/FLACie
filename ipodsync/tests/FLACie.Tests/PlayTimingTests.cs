using System.Collections.Concurrent;
using Xunit;
using FLACie.Server;

namespace FLACie.Tests;

public class PlayTimingTests
{
    [Fact]
    public void A_press_says_how_long_and_what_it_waited_for_once()
    {
        long at = 1000;
        var p = new PlayTiming(() => at);
        p.Begin("finding the song"); p.End();
        p.Begin("Jellyfin"); at += 300;
        p.Begin("the swapped song's new id"); at += 50;
        p.Begin("Jellyfin"); at += 100;   // still open when the first bytes go out
        Assert.Equal("Play: first bytes after 450 ms for A - T; waited for Jellyfin 400 ms, the swapped song's new id 50 ms", p.Line("A - T", 206));
        Assert.Null(p.Line("A - T", 206));
    }

    [Fact]
    public void A_press_that_failed_or_was_given_up_says_so()
    {
        long at = 0;
        var failed = new PlayTiming(() => at); at = 20;
        Assert.Equal("Play: failed (504) after 20 ms for A - T; waited for nothing", failed.Line("A - T", 504));
        var left = new PlayTiming(() => at); left.Begin("conversion to start"); at = 5020;
        Assert.Equal("Play: given up after 5000 ms for A - T; waited for conversion to start 5000 ms", left.Line("A - T", 200, gaveUp: true));
    }

    [Fact]
    public void Only_a_start_from_the_beginning_is_a_press_and_Safaris_two_asks_are_one()
    {
        var recent = new ConcurrentDictionary<string, long>();
        Assert.False(PlayTiming.IsPress(recent, "a", "bytes=5000-", 0));
        Assert.True(PlayTiming.IsPress(recent, "a", "bytes=0-1", 0));
        Assert.False(PlayTiming.IsPress(recent, "a", "bytes=0-", 200));
        Assert.True(PlayTiming.IsPress(recent, "b", "", 200));
        Assert.True(PlayTiming.IsPress(recent, "a", null, 4000));
    }
}
