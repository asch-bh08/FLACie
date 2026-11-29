using FLACie.Core;
using Xunit;

// The Jam starts each player a little ahead of the group's position by what its own seek-and-play takes to arrive (owner, 29 Nov: "jams are slightly
// delayed, not in sync"): learned from each unpause, never wild.
public class JamLeadTests
{
    [Fact]
    public void The_first_unpause_leads_by_a_sensible_default() => Assert.InRange(JamLead.Default, 50, 300);

    [Fact]
    public void The_lead_moves_towards_three_quarters_of_what_seek_and_play_took()
    {
        var lead = JamLead.Default;
        for (var i = 0; i < 12; i++) lead = JamLead.Learn(lead, 400);
        Assert.InRange(lead, 280, 320);
    }

    [Fact]
    public void One_stalled_call_cannot_throw_the_lead_out()
    {
        var lead = JamLead.Learn(JamLead.Default, 30_000);
        Assert.True(lead <= JamLead.Max);
        Assert.True(JamLead.Learn(100, -5) >= 0);
    }

    [Fact]
    public void The_start_is_the_group_position_plus_how_late_plus_the_lead()
    {
        Assert.Equal(10_000 + 250 + 150, JamLead.Start(10_000, 250, 150));
        Assert.Equal(10_000 + 150, JamLead.Start(10_000, -40, 150));   // early is not late
    }
}
