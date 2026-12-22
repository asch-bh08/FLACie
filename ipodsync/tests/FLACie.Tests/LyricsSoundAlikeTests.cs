using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>3l3: a loud remix's words are misheard, so none agree with its lyrics though the times are right. How the lines sound decides then.</summary>
public class LyricsSoundAlikeTests
{
    static readonly List<LyricLine> Own =
    [
        new(10_000, "Paper lanterns on the water"), new(15_000, "Every window has a candle"), new(21_000, "Nobody remembers winter"), new(28_000, "Copper bells above the harbour"),
        new(36_000, "Yesterday was only thunder"), new(45_000, "Follow me across the meadow"), new(55_000, "Seven sailors sleeping under"),
    ];
    static List<LyricLine> Misheard(long late) =>
        [new(10_400 + late, "Paper lantern on the daughter"), new(21_300 + late, "No body remember winner"), new(35_500 + late, "Yes today was only under"), new(45_800 + late, "Hollow me across a meadow"), new(60_000 + late, "Oh oh oh oh")];

    [Fact] public void Misheard_words_at_the_right_times_keep_the_real_lyrics() => Assert.True(LyricsSync.SoundsRight(Own, Misheard(0)));
    [Fact] public void The_same_words_sung_twenty_seconds_later_do_not() => Assert.False(LyricsSync.SoundsRight(Own, Misheard(20_000)));
    [Fact] public void Other_words_do_not() =>
        Assert.False(LyricsSync.SoundsRight(Own, [new(10_000, "Hey hey hey"), new(15_000, "Something else entirely now"), new(21_000, "Quick brown foxes jump"), new(28_000, "I should go")]));
    [Fact] public void A_line_sung_over_and_over_proves_nothing()
    {
        var same = Enumerable.Range(0, 20).Select(i => new LyricLine(i * 4_000, "Dancing all the night away")).ToList();
        Assert.False(LyricsSync.SoundsRight(same, [.. same.Select(x => x with { TimeMs = x.TimeMs + 300 })]));
    }
    [Fact] public void Lyrics_without_times_are_never_right() => Assert.False(LyricsSync.SoundsRight([.. Own.Select(x => x with { TimeMs = -1 })], Misheard(0)));
}
