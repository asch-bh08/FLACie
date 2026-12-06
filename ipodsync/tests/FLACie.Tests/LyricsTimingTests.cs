using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Owner, 6 Dec: Gold Dust's lyrics slightly out of sync, "can we add a check for this". LRCLIB has it timed two ways, 1.5 s apart.</summary>
public class LyricsTimingTests
{
    const string Single = "[00:00.66] It's like gold dust\n[00:02.96] You hear me coming through your speakers\n[00:05.10] Gold dust\n[00:08.00] Light it up\n[03:00.73] ";
    const string Compilation = "[00:02.16] It's like gold dust\n[00:04.26] You hear me coming through your spe-ea-kers\n[00:06.60] Gold dust\n[00:09.50] Light it up\n[03:03.02] ";

    static IReadOnlyList<LyricLine> L(string lrc) => LyricsService.Parse(lrc, "LRCLIB")!.Lines;

    [Fact]
    public void The_compilation_timing_is_found_1_5_s_later()
    {
        Assert.Equal(1500, LyricsTiming.Shift(L(Single), L(Compilation)));
        Assert.Equal(-1500, LyricsTiming.Shift(L(Compilation), L(Single)));
    }

    [Fact]
    public void Too_few_lines_in_common_is_no_answer()
    {
        Assert.Null(LyricsTiming.Shift(L(Single), L("[00:01.00]Something else\n[00:02.00]Entirely\n[00:03.00]It's like gold dust")));
    }

    [Fact]
    public void The_same_timing_is_not_offered_and_each_is_offered_once()
    {
        var alts = LyricsTiming.Alternatives(L(Single), [L(Single), L(Compilation), L(Compilation), L(Single.Replace("[00:0", "[00:1"))]);
        Assert.Equal([1500], alts.Take(1));
        Assert.DoesNotContain(0L, alts);
        Assert.Equal(alts.Count, alts.Distinct().Count());
    }

    [Fact]
    public void Lyrics_for_a_longer_edition_run_past_the_end()
    {
        Assert.True(LyricsTiming.RunsPastEnd(L("[00:01.00]a\n[00:02.00]b\n[03:40.00]last words"), 191_000));
        Assert.False(LyricsTiming.RunsPastEnd(L(Single), 191_000));   // the empty closing stamp is not a sung line
        Assert.False(LyricsTiming.RunsPastEnd(L(Single), 0));
    }

    [Fact]
    public void A_nudge_moves_half_a_second_and_stops_at_ten()
    {
        Assert.Equal(500, LyricsTiming.Step(0, lyricsEarly: true));
        Assert.Equal(-500, LyricsTiming.Step(0, lyricsEarly: false));
        Assert.Equal(10_000, LyricsTiming.Step(10_000, lyricsEarly: true));
        Assert.Equal("1.5 s later", LyricsTiming.Describe(1500));
        Assert.Equal("0.5 s earlier", LyricsTiming.Describe(-500));
        Assert.Equal("", LyricsTiming.Describe(0));
    }

    [Fact]
    public void Other_timings_survive_the_cache_file()
    {
        Assert.Equal([1500L, -200L], LyricsTiming.Read(LyricsTiming.Write([1500, -200])));
        Assert.Empty(LyricsTiming.Read(""));
    }
}
