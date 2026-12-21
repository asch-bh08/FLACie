using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Owner, 21 Dec (3l3: "…"): lyrics timed for another version of the song
/// (Heads Will Roll, the A-Trak club mix; a remix with a long intro) are lined up line by line to the words Whisper heard in the whole song, so
/// they move with it instead of showing as plain words.</summary>
public class LyricsFitTests
{
    static List<LyricsSync.Heard> Sing(params (long At, string Line)[] sung) =>
        [.. sung.SelectMany(x => x.Line.Split(' ').Select((w, i) => new LyricsSync.Heard(w, x.At + i * 300)))];

    static readonly List<LyricLine> Original =
    [
        new(10_000, "Off with your head"), new(14_000, "Dance till you're dead"), new(18_000, "Heads will roll on the floor"),
        new(22_000, "Glitter on the wet streets"), new(26_000, "Silver over everything"), new(30_000, "The river's all wet"),
        new(34_000, "You're all chrome"), new(38_000, "Dance till you're dead"),
    ];

    [Fact]
    public void A_remix_with_a_long_intro_and_a_repeat_gets_each_line_where_it_is_sung()
    {
        // the remix: 70 s of intro, the lines further apart, and the first two sung twice
        var heard = Sing((70_000, "off with your head"), (76_000, "dance till you're dead"), (82_000, "off with your head"), (88_000, "dance till you're dead"),
            (95_000, "heads will roll on the floor"), (101_000, "glitter on the wet streets"), (107_000, "silver over everything"),
            (113_000, "the river's all wet"), (119_000, "you're all chrome"), (125_000, "dance till you're dead"));
        var fit = LyricsSync.Fit(Original, heard);
        Assert.NotNull(fit);
        Assert.Equal(Original.Count, fit!.Count);
        Assert.Equal(70_000, fit[0].TimeMs);
        Assert.Equal(95_000, fit[2].TimeMs);
        Assert.Equal(125_000, fit[7].TimeMs);
        Assert.Equal(Original.Select(x => x.Text), fit.Select(x => x.Text));
        Assert.True(fit.Zip(fit.Skip(1)).All(p => p.First.TimeMs <= p.Second.TimeMs));
    }

    [Fact]
    public void A_line_Whisper_missed_sits_between_its_neighbours()
    {
        var heard = Sing((70_000, "off with your head"), (76_000, "dance till you're dead"), (82_000, "heads will roll on the floor"),
            (88_000, "glitter on the wet streets"), /* silver over everything: not heard */ (100_000, "the river's all wet"), (106_000, "you're all chrome"), (112_000, "dance till you're dead"));
        var fit = LyricsSync.Fit(Original, heard)!;
        Assert.InRange(fit[4].TimeMs, 88_001, 99_999);
    }

    [Fact]
    public void Words_that_are_not_these_lyrics_give_nothing() =>
        Assert.Null(LyricsSync.Fit(Original, Sing((5_000, "la la la something else entirely"), (20_000, "another song with other words"), (40_000, "nothing alike here at all"))));
}
