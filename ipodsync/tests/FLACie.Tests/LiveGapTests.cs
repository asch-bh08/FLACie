using Xunit;
using FLACie.Core;

namespace FLACie.Tests;

// Every silence on a station is written down with its cause (1h4, 25 Dec).
public class LiveGapTests
{
    static readonly DateTime Now = new(2026, 12, 25, 12, 0, 0, DateTimeKind.Utc), Up = Now.AddHours(-5);
    static (DateTime, DateTime) Pause(double ago, double secs) => (Now.AddSeconds(-ago - secs), Now.AddSeconds(-ago));

    [Fact] public void AStationThatStoppedIsNamed() => Assert.Equal("the station sent nothing for 20.0 s", LiveGap.Cause(11, Now, Up, [Pause(300, 40), Pause(0.5, 20)], true));
    [Fact] public void ALineThatWasHeldIsNamed() => Assert.StartsWith("the line to the listener", LiveGap.Cause(10, Now, Up, [], true));
    [Fact] public void AnOldPauseIsNotTheCause() => Assert.StartsWith("the line to the listener", LiveGap.Cause(3, Now, Up, [Pause(120, 30)], true));
    [Fact] public void APauseTooShortToBeHeardIsNotTheCause() => Assert.StartsWith("the line to the listener", LiveGap.Cause(12, Now, Up, [Pause(4, 2.5)], true));
    [Fact] public void ARestartIsNamed() => Assert.Equal("FLACie was started again", LiveGap.Cause(4, Now, Now.AddSeconds(-6), [], false));
    [Fact] public void NothingKnownIsSaid() => Assert.StartsWith("not known", LiveGap.Cause(4, Now, Up, [], false));

    [Fact]
    public async Task TheTapeKnowsWhenTheStationSentNothing()
    {
        var t = new LiveTape(16000, "audio/mpeg", _ => "");
        t.Add(new byte[100]); Assert.Empty(t.Pauses(DateTime.UtcNow));
        // still going on, then over
        Assert.Single(t.Pauses(DateTime.UtcNow.AddSeconds(5)));
        await Task.Delay(2200); t.Add(new byte[100]);
        var p = Assert.Single(t.Pauses(DateTime.UtcNow)); Assert.InRange((p.To - p.From).TotalSeconds, 2.0, 4.0);
    }
}
