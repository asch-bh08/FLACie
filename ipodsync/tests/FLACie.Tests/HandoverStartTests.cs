using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Owner, 20 Dec, 3k1: "…". Taking the music over starts where the other device is NOW:
/// its last reported second plus the time since that report (and the time spent finding the songs), never the stale second.</summary>
public class HandoverStartTests
{
    [Fact] public void A_playing_device_has_moved_on_since_its_report() => Assert.Equal(70_000, Handover.StartAt(60_000, paused: false, asOfMs: 1_000, nowMs: 11_000, durationMs: 240_000));
    [Fact] public void A_paused_device_is_still_where_it_stopped() => Assert.Equal(60_000, Handover.StartAt(60_000, true, 1_000, 11_000, 240_000));
    [Fact] public void Never_past_the_end_of_the_song() => Assert.Equal(240_000, Handover.StartAt(235_000, false, 0, 30_000, 240_000));
    [Fact] public void An_unknown_length_is_not_a_limit() => Assert.Equal(90_000, Handover.StartAt(60_000, false, 0, 30_000, 0));

    // "Carry on" from Where you were, while that device still plays
    static ConnectSession On(string item, bool paused = false, string device = "phone-1", bool self = false) =>
        new("s1", "Phone", "FLACie", "Dad", self, true, item, "T", "A", 70_000, 240_000, paused, [], DeviceId: device);
    [Fact] public void Carrying_on_goes_from_where_the_device_is_now() => Assert.Equal(72_000, Handover.CarryOnAt(60_000, "a", true, On("a"), 1_000, 3_000));
    [Fact] public void An_older_moment_keeps_its_own_second() => Assert.Equal(60_000, Handover.CarryOnAt(60_000, "a", false, On("a"), 1_000, 3_000));
    [Fact] public void Another_song_on_the_device_keeps_the_moments_second() => Assert.Equal(60_000, Handover.CarryOnAt(60_000, "a", true, On("b"), 1_000, 3_000));
    [Fact] public void The_song_playing_there_is_the_one_that_plays_here()
    {
        Assert.Equal(1, Handover.Place(["x", "a", "b"], ["a", "b"], "b"));   // "x" isn't here: "b" is second now, not third
        Assert.Equal(1, Handover.Place(["a", "x", "b"], ["a", "b"], "x"));   // not here itself: the one after it
        Assert.Equal(0, Handover.Place(["a", "x"], ["a"], "x")); Assert.Equal(-1, Handover.Place(["x"], [], "x"));
    }
    [Fact] public void It_went_to_its_next_song_while_the_songs_were_found()
    {
        Assert.Equal("b", Handover.NowThere(On("a"), On("b"), ["a", "b"]).ItemId);
        Assert.Equal("a", Handover.NowThere(On("a"), On("x"), ["a", "b"]).ItemId); Assert.Equal("a", Handover.NowThere(On("a"), null, ["a"]).ItemId);
    }
    [Fact] public void A_press_says_what_it_wants() { Assert.Equal("Pause", Handover.Wanted(false)); Assert.Equal("Unpause", Handover.Wanted(true)); }
    [Fact] public void Only_that_device_and_only_while_it_plays()
    {
        Assert.NotNull(Handover.StillPlaying([On("a")], "phone-1"));
        Assert.Null(Handover.StillPlaying([On("a")], "tablet"));
        Assert.Null(Handover.StillPlaying([On("a", paused: true)], "phone-1"));
        Assert.Null(Handover.StillPlaying([On("a", self: true)], "phone-1"));
    }
}

/// <summary>24 Dec, 3k1: the strip's buttons answer at the press, and a device nobody has word of is not shown as playing (the phone's HandoverTouchTest).</summary>
public class HandoverTouchTests
{
    static ConnectSession On(long ms, bool paused = false, string? item = "a", bool self = false) =>
        new("s1", "PC", "FLACie", "Dad", self, true, item, "T", "A", ms, 240_000, paused, ["a"]);
    [Fact] public void An_old_report_does_not_undo_the_press() { var shown = On(60_000, true); Assert.Same(shown, Handover.Held(shown, On(60_500))); }
    [Fact] public void Nor_a_seek() { var shown = On(120_000); Assert.Same(shown, Handover.Held(shown, On(61_000))); }
    [Fact] public void The_devices_own_word_counts_once_it_agrees() { var read = On(121_000); Assert.Same(read, Handover.Held(On(120_000), read)); }
    [Fact] public void Another_song_is_news() { var read = On(0, item: "b"); Assert.Same(read, Handover.Held(On(60_000, true), read)); }
    [Fact] public void Without_word_it_stays_listed_but_not_playing()
    {
        var all = Handover.Unknown([On(1, self: true), On(1)]);
        Assert.Equal("a", all[0].ItemId); Assert.Null(all[1].ItemId); Assert.Equal("PC", all[1].Device);
    }
}
