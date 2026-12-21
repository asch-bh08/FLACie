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
    // owner, 21 Dec (3l4: "…"): Haddaway, What Is Love (7" Mix): 6 of 74 lines agreed, but only ~90 s of the song was
    // heard, about 14 of its lines; 6 of those 14 in time is right timing, not wrong. Only the lines in the stretch heard count.
    [Fact] public void Only_the_lines_in_the_stretch_heard_count() => Assert.False(LyricsSync.Mismatch(new LyricsSync.Result(-200, 6, 74), heardWords: 81, linesHeard: 14));
    [Fact] public void One_line_of_the_fifteen_heard_is_still_wrong() => Assert.True(LyricsSync.Mismatch(new LyricsSync.Result(-200, 1, 51), heardWords: 54, linesHeard: 15));
}
