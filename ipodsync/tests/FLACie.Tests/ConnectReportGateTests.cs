using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Owner, 20 Dec, 3k1: the phone playing didn't show on the web. A player reports what it plays to the server by plain requests: it goes on
/// reporting while its live link (the socket that brings commands) is down, as on a weak signal, so the other devices still see it.</summary>
public class ConnectReportGateTests
{
    [Fact] public void Reports_while_the_live_link_is_down() => Assert.True(Handover.ShouldReport(started: true, linkUp: false));
    [Fact] public void Reports_while_the_live_link_is_up() => Assert.True(Handover.ShouldReport(true, true));
    [Fact] public void Not_before_it_was_started() => Assert.False(Handover.ShouldReport(false, false));
}
