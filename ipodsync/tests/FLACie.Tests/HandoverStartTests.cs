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
}
