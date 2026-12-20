using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Owner, 20 Dec, 3h2: "…". A second after the group unpauses, each player checks where it
/// is against where the group is, and seeks back into line when it is off by more than a little.</summary>
public class JamDriftTests
{
    [Fact] public void In_line_within_the_tolerance_is_left_alone() => Assert.Null(JamDrift.Fix(expectedMs: 61_000, actualMs: 60_900, toleranceMs: 150));
    [Fact] public void Behind_by_half_a_second_seeks_to_the_group() => Assert.Equal(61_000, JamDrift.Fix(61_000, 60_500, 150));
    [Fact] public void Ahead_by_half_a_second_seeks_back_to_the_group() => Assert.Equal(61_000, JamDrift.Fix(61_000, 61_500, 150));
    [Fact] public void Where_the_group_is_now_counts_the_time_since_the_unpause() => Assert.Equal(61_200, JamDrift.Expected(groupPosMs: 60_000, whenMs: 1_000, nowMs: 2_200));
    [Fact] public void Before_the_unpause_instant_the_group_is_still_at_its_position() => Assert.Equal(60_000, JamDrift.Expected(60_000, 5_000, 4_000));
}
