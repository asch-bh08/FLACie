using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Owner, 20-21 Dec, 3k3 / 3k6: "…" (DJ BoBo, Love Is All Around) and "…" (Heads Will Roll,
/// A-Trak club mix: heard by ear, 1 of 51 lines agreed, yet shown timed). Lyrics whose lines the song plainly doesn't follow are shown as plain words
/// (no moving highlight), never highlighted at the wrong moments.</summary>
public class LyricsMismatchTests
{
    [Fact] public void One_line_of_fifty_one_agreeing_with_plenty_heard_is_the_wrong_timing() => Assert.True(LyricsSync.Mismatch(new LyricsSync.Result(-200, 1, 51), heardWords: 54));
    [Fact] public void A_sure_offset_is_not_a_mismatch() => Assert.False(LyricsSync.Mismatch(new LyricsSync.Result(700, 20, 40), 120));
    [Fact] public void Too_few_words_heard_says_nothing() => Assert.False(LyricsSync.Mismatch(new LyricsSync.Result(0, 0, 40), 12));
    [Fact] public void Too_few_lines_says_nothing() => Assert.False(LyricsSync.Mismatch(new LyricsSync.Result(0, 0, 5), 80));
}
