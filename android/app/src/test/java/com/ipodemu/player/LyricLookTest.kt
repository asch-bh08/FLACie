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
}
