using FLACie.Core;
using Xunit;

// owner, 18 Dec (2c9): the radio still drops for them, but every deploy wiped the server's log, so nothing of those listens was left to read.
// The radio's own lines (joined, ran dry, ended) go to a small file in the data folder as well, which keeps only the newest.
public class RollingNotesTests
{
    [Fact]
    public void Lines_are_kept_with_the_time_and_survive_a_new_copy()
    {
        var dir = Directory.CreateTempSubdirectory().FullName; var f = Path.Combine(dir, "radio-log.txt");
        new RollingNotes(f).Add("KISS joined");
        new RollingNotes(f).Add("KISS ran dry, 27 s in");
        var lines = File.ReadAllLines(f);
        Assert.Equal(2, lines.Length);
        Assert.EndsWith("KISS joined", lines[0]);
        Assert.Matches(@"^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d ", lines[1]);
    }

    [Fact]
    public void Only_the_newest_are_kept()
    {
        var dir = Directory.CreateTempSubdirectory().FullName; var f = Path.Combine(dir, "radio-log.txt");
        var n = new RollingNotes(f, keep: 10);
        for (var i = 0; i < 25; i++) n.Add("line " + i);
        var lines = File.ReadAllLines(f);
        Assert.InRange(lines.Length, 10, 20);
        Assert.EndsWith("line 24", lines[^1]);
        Assert.DoesNotContain(lines, l => l.EndsWith(" line 0"));
    }
}
