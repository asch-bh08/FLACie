using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

// owner, 12 Dec: "for repeat on web where's the counter like mobile": the times round since repeat-one was switched on, and the plays in all
public class RepeatRoundsTests
{
    static PlayedEntry P(string path, long at) => new(path, "t", "a", at);

    [Fact]
    public void Rounds_count_the_plays_since_repeat_was_switched_on_and_start_at_one()
    {
        var h = new[] { P("a", 5_000), P("b", 4_000), P("a", 3_000), P("a", 1_000) };   // newest first, as the history is kept
        Assert.Equal(1, RepeatRounds.Round(h, "a", since: 6_000));
        Assert.Equal(2, RepeatRounds.Round(h, "a", since: 2_000));
        Assert.Equal(3, RepeatRounds.Round(h, "a", since: 0));
        Assert.Equal(3, RepeatRounds.Total(h, "a"));
        Assert.Equal(0, RepeatRounds.Total(h, "c"));
    }

    [Fact]
    public void The_beads_show_the_last_eight_rounds()
    {
        Assert.Equal([1, 2, 3], RepeatRounds.Beads(3));
        Assert.Equal([5, 6, 7, 8, 9, 10, 11, 12], RepeatRounds.Beads(12));
    }

    // a repeat-one round is always another play, even of a short song (a start of the same song within a minute is otherwise taken as the same start)
    [Fact]
    public void A_loop_is_recorded_even_within_a_minute_of_the_start()
    {
        var s = new UserSession("jellyfin", new JellyfinAccount("http://jf.test", "u1", "Dad", "tok"), null);
        var t = new Track("p1", "Song", "Artist", "Album", "Artist", 0, 0, 3_000, 0, null, 0, TrackSource.Cloud);
        s.RecordPlay(t);
        s.RecordPlay(t);
        Assert.Equal(1, RepeatRounds.Total(s.History, "p1"));
        s.RecordPlay(t, again: true);
        Assert.Equal(2, RepeatRounds.Total(s.History, "p1"));
    }
}
