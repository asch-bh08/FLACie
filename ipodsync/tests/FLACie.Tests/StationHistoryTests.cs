using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>"Was on" (4l9): what a station had on before, as it named it, and never a song the listener has still to hear.</summary>
public class StationHistoryTests
{
    static readonly DateTime T0 = new(2026, 12, 31, 12, 0, 0, DateTimeKind.Utc);
    static DateTime At(double s) => T0.AddSeconds(s);
    static string Raws(IEnumerable<StationHistory.Entry> l) => string.Join(",", l.Select(x => x.Raw));

    [Fact]
    public void What_was_on_is_what_was_named_and_over_for_this_listener()
    {
        var h = new StationHistory();
        Assert.Empty(h.Was("s", At(0), At(0)));
        h.Named("s", "a", "", At(0)); h.Named("s", "a", "", At(100));
        Assert.Equal("a", h.On("s")!.Raw); Assert.Empty(h.Was("s", At(110), At(110)));   // (on now: not "was")
        h.Named("s", "b", "", At(200));
        // a second listener's connection, some seconds behind, names the one just over once more: nothing changes
        h.Named("s", "a", "", At(206)); Assert.Equal("b", h.On("s")!.Raw);
        h.Quiet("s", At(400)); Assert.Null(h.On("s"));
        h.Named("s", "c", "", At(600));
        Assert.Equal("b,a", Raws(h.Was("s", At(610), At(610))));
        Assert.Equal(At(400), h.Was("s", At(610), At(610))[0].Until);   // (the adverts are not counted as the song)
        // someone twenty seconds behind has not heard the end of "b" yet
        Assert.Equal("a", Raws(h.Was("s", At(390), At(410))));
        Assert.Empty(h.Was("other", At(610), At(610)));
        // days are not kept
        Assert.Empty(h.Was("s", At(4 * 3600), At(4 * 3600)));
    }

    [Fact]
    public void A_list_not_asked_for_an_hour_does_not_make_a_song_an_hour_long()
    {
        var h = new StationHistory();
        h.Named("s", "a", "", At(0), live: false); h.Named("s", "b", "", At(3600), live: false);
        Assert.Equal(At(0), h.Was("s", At(3601), At(3601)).Single().Until);
        Assert.Equal("60", ((int)(At(3601) - h.Was("s", At(3601), At(3601)).Single().Until).TotalMinutes).ToString());
        Assert.Equal("1 hour ago", StationHistory.AgoWords(60)); Assert.Equal("4 minutes ago", StationHistory.AgoWords(4));
    }
}
