using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

/// <summary>Tap timings outlive a deploy (owner, 11 Dec ~23:15: "Hello" took ~10 s, and the container log that said why was gone after the redeploy).</summary>
public class TapTimingLogTests
{
    [Fact]
    public void Lines_are_kept_in_a_file_with_the_time()
    {
        var f = Path.Combine(Path.GetTempPath(), "tap-" + Guid.NewGuid().ToString("N") + ".log");
        TapTimingLog.Append(f, "link 120 ms for A - B (yt)", new DateTime(2026, 12, 11, 23, 15, 0));
        TapTimingLog.Append(f, "link 9800 ms for Adele - Hello (none)", new DateTime(2026, 12, 11, 23, 16, 0));
        var lines = File.ReadAllLines(f);
        Assert.Equal(2, lines.Length);
        Assert.StartsWith("2026-12-11 23:16:00", lines[1]);
        Assert.Contains("Adele - Hello", lines[1]);
        File.Delete(f);
    }

    [Fact]
    public void The_file_keeps_its_newest_half_when_it_grows_past_the_cap()
    {
        var f = Path.Combine(Path.GetTempPath(), "tap-" + Guid.NewGuid().ToString("N") + ".log");
        for (var i = 0; i < 400; i++) TapTimingLog.Append(f, "line " + i, DateTime.Now, maxBytes: 4000);
        Assert.True(new FileInfo(f).Length <= 4000);
        Assert.Contains("line 399", File.ReadAllText(f));
        File.Delete(f);
    }
}
