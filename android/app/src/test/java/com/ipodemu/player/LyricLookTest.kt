package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** The lyrics' brightness ladder (owner, 9 Dec: Apple Music's look), the same as the web's .ls-lyrics.synced rules. */
class LyricLookTest {
    @Test fun sung_line_is_full_and_the_next_two_fade_out() {
        assertEquals(1f, LyricLook.alpha(true, 5, 5))
        assertTrue(LyricLook.alpha(true, 6, 5) > LyricLook.alpha(true, 7, 5))
        assertTrue(LyricLook.alpha(true, 7, 5) > LyricLook.alpha(true, 9, 5))
    }
    @Test fun sung_lines_are_dimmest() {
        assertTrue(LyricLook.alpha(true, 2, 5) < LyricLook.alpha(true, 9, 5))
    }
    @Test fun before_the_first_line_all_wait_evenly_and_plain_lyrics_stay_readable() {
        assertEquals(LyricLook.alpha(true, 0, -1), LyricLook.alpha(true, 3, -1))
        assertTrue(LyricLook.alpha(false, 0, -1) > .7f)
    }

    // "Flow" (owner's pick, 10 Dec night; the web's .ls-lyrics.synced:has(li.cur) rules): each line dimmer and softer the further it is
    @Test fun flow_ladder_matches_the_web() {
        val ladder = listOf(5 to 1f, 6 to .4f, 7 to .26f, 8 to .16f, 12 to .16f, 4 to .22f, 3 to .08f, 0 to .08f)
        for ((i, a) in ladder) assertEquals("line $i", a, LyricLook.alpha(true, i, 5), 1e-4f)
        val soft = listOf(5 to 0f, 6 to .4f, 7 to 1.2f, 8 to 2.2f, 4 to 1.6f, 3 to 3f)
        for ((i, b) in soft) assertEquals("line $i", b, LyricLook.blur(true, i, 5), 1e-4f)
    }
    @Test fun nothing_is_soft_before_the_first_line_or_without_timings() {
        assertEquals(0f, LyricLook.blur(true, 3, -1), 0f)
        assertEquals(0f, LyricLook.blur(false, 3, 1), 0f)
    }

    @Test fun theSungLineStandsOutMoreAndTheNextIsSlightlyDimmer() {
        // owner, 18 Dec (2e8): "pretty hard to tell which line is actually playing, highlight it a little more and dim the second closest (only slightly)"
        assertEquals(.4f, LyricLook.alpha(true, 6, 5), 0.001f)
        assertEquals(.26f, LyricLook.alpha(true, 7, 5), 0.001f)
        assertTrue(LyricLook.glow(true, 5, 5) && !LyricLook.glow(true, 6, 5) && !LyricLook.glow(false, 5, 5))
        // the web draws the same steps
        val css = java.io.File("../../ipodsync/src/FLACie.Server/wwwroot/living-sleeve.css").readText()
        assertTrue(css.contains("li.cur + li { opacity: .4;") && css.contains("li.cur + li + li { opacity: .26;"))
    }
}
