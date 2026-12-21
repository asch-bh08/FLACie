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
    // DJ BoBo, Love Is All Around (3k3, still off on 21 Dec): Whisper heard 4 of the ~14 lines in its 90 s agree at -9.85 s; judged by all 71 lines
    // that was "not sure" and the lyrics were left 10 s out. Sure is judged by the lines heard too.
    [Fact] public void Four_of_fourteen_heard_lines_moves_the_lyrics() => Assert.Equal(-9850, LyricsSync.Use(new LyricsSync.Result(-9850, 4, 71), linesHeard: 14));
    [Fact] public void Four_of_seventy_with_no_count_heard_stays_put() => Assert.Equal(0, LyricsSync.Use(new LyricsSync.Result(-9850, 4, 71)));
}
