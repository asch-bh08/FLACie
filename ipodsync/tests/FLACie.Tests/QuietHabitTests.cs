using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>How long to wait, on a station that doesn't mark its adverts, before its silence about the song is taken for an ad break (owner, 17 Dec,
/// 1z5 and 2a0: the song in the break started late, but a presenter between two songs must not be covered).</summary>
public class QuietHabitTests
{
    static QuietHabit After(params double[] secs) { var h = new QuietHabit(); foreach (var s in secs) h.Ended("a", s, song: false); return h; }

    [Fact] public void A_station_not_known_yet_gets_the_careful_wait() => Assert.Equal(25, After(180, 200).Wait("a"));
    [Fact] public void Where_every_quiet_past_a_few_seconds_is_a_break_the_song_starts_early() => Assert.Equal(8, After(180, 200, 3, 240, 4, 190).Wait("a"));
    [Fact] public void A_presenter_who_talks_for_a_dozen_seconds_is_waited_out() => Assert.Equal(16, After(180, 12, 200, 11, 240, 13, 190).Wait("a"));
    [Fact] public void A_station_that_talks_for_long_keeps_the_careful_wait() => Assert.Equal(25, After(180, 30, 200, 35, 240, 40, 22).Wait("a"));

    [Fact]
    public void A_long_quiet_with_a_song_in_it_was_no_break()
    {
        var h = new QuietHabit();
        foreach (var s in new double[] { 200, 210, 220, 230, 240 }) h.Ended("a", s, song: true);
        Assert.Equal(25, h.Wait("a"));
    }

    [Fact]
    public void A_quiet_nobody_was_there_to_hear_the_end_of_does_not_count()
    {
        Assert.Equal(25, After(5000, 6000, 7000, 8000, 9000).Wait("a"));
    }

    [Fact]
    public void What_was_learned_is_still_known_after_a_restart()
    {
        var f = Path.GetTempFileName();
        try
        {
            var h = new QuietHabit(f); foreach (var s in new double[] { 180, 200, 190, 210 }) h.Ended("a", s, song: false);
            Assert.Equal(8, new QuietHabit(f).Wait("a"));
            // (4k3) a damaged file is read from its good copy; with both damaged it starts again, carefully
            File.WriteAllText(f, "not json"); Assert.Equal(8, new QuietHabit(f).Wait("a"));
            File.WriteAllText(f, "not json"); File.WriteAllText(f + SafeFile.CopyEnd, "not json"); Assert.Equal(25, new QuietHabit(f).Wait("a"));
        }
        finally { foreach (var x in Directory.GetFiles(Path.GetDirectoryName(f)!, Path.GetFileName(f) + "*")) File.Delete(x); }
    }
}
