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
    /// <summary>30 Dec, 4z0: four lines sung twice in a verse, ten seconds apart, and the rest of the song hardly heard: its timing is right all the same.</summary>
    [Theory, InlineData(400, true), InlineData(25_000, false)]
    public void A_verse_sung_twice_keeps_its_own_times(long late, bool right)
    {
        string[] twice = ["Lanterns when we cross the river", "Silver engines in the station", "Nobody in the valley moves like us", "Call me on the kitchen telephone", "Already on the road and singing"];
        var own = Own.Concat(twice.Concat(twice).Select((x, i) => new LyricLine(80_000 + i * 2_500, x))).ToList();
        var heard = own.Where(x => x.TimeMs is >= 80_000 or 10_000).Select(x => x with { TimeMs = x.TimeMs + late }).ToList();
        Assert.Equal(right, LyricsSync.SoundsRight(own, heard));
    }

    [Fact] public void A_line_sung_over_and_over_proves_nothing()
    {
        var same = Enumerable.Range(0, 20).Select(i => new LyricLine(i * 4_000, "Dancing all the night away")).ToList();
        Assert.False(LyricsSync.SoundsRight(same, [.. same.Select(x => x with { TimeMs = x.TimeMs + 300 })]));
    }
    [Fact] public void Lyrics_without_times_are_never_right() => Assert.False(LyricsSync.SoundsRight([.. Own.Select(x => x with { TimeMs = -1 })], Misheard(0)));

    // 4p6: a remix's lyrics that could not be lined up showed what was heard, misheard words and all, in place of the song's own
    static readonly LyricLine[] Song = [new(1000, "See the river running down"), new(5000, "Carry all my sorrow home"), new(9000, "Every light is burning low"), new(13000, "Nobody can hear me now"),
        new(17000, "Dancing on the empty floor"), new(21000, "Never coming back again")];
    [Fact] public void Misheard_lines_are_shown_in_the_songs_own_words_at_the_times_heard()
    {
        LyricLine[] heard = [new(31000, "See the river run in town"), new(35000, "Carry on my sorrow home"), new(38000, "Tickets please gentlemen"), new(40000, "Every light is burning slow"), new(44000, "Nobody can hear me know"),
            new(47000, "Dancing on an empty floor"), new(52000, "Never coming back a gain")];
        var got = LyricsSync.InOwnWords(Song, heard)!;
        Assert.Equal(Song.Select(x => x.Text), got.Select(x => x.Text)); Assert.Equal([31000L, 35000, 40000, 44000, 47000, 52000], got.Select(x => x.TimeMs));
    }
    [Fact] public void Words_that_are_not_the_songs_are_not_shown() =>
        Assert.Null(LyricsSync.InOwnWords(Song, [.. Enumerable.Range(0, 12).Select(i => new LyricLine(i * 3000, i < 2 ? Song[i].Text : "Thank you for watching this video"))]));
}
