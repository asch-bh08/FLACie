package com.ipodemu.player

import com.ipodemu.library.SungLine
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

/** Lyrics word by word (3t1, 22 Dec), the same sums as the web's flacie.js lyricTick and lyrics-words.css. */
class LyricFillTest {
    private val w = longArrayOf(1000, 1300, 1400, 1800)

    @Test fun a_word_fills_from_its_start_to_its_end() {
        assertEquals(0f, LyricFill.part(w, 0, 1000, false), 0f)
        assertEquals(.5f, LyricFill.part(w, 0, 1150, false), 1e-4f)
        assertEquals(1f, LyricFill.part(w, 0, 1350, false), 0f)
        assertEquals(0f, LyricFill.part(w, 1, 1350, false), 0f)
        assertEquals("no motion: at once", 1f, LyricFill.part(w, 0, 1010, true), 0f)
    }
    @Test fun words_are_split_at_spaces_only() = assertEquals(listOf(0..4, 6..12), LyricFill.ranges("Don't stop-it"))
    @Test fun times_that_do_not_fit_the_words_are_not_used() {
        assertNotNull(SungLine(1000, "Hold on", w).words)
        assertNull(SungLine(1000, "Hold on now", w).words)
        assertNull(SungLine(1000, "", longArrayOf()).words)
        assertNull(SungLine(1000, "Hold on", null).words)
    }
    @Test fun the_other_lines_wait_evenly_and_nothing_is_soft() {
        for (i in 6..12) assertEquals(.29f, LyricLook.alpha(true, i, 5, true), 0f)
        for (i in 0..4) assertEquals(.4f, LyricLook.alpha(true, i, 5, true), 0f)
        assertEquals(1f, LyricLook.alpha(true, 5, 5, true), 0f)
        for (i in 0..12) assertEquals(0f, LyricLook.blur(true, i, 5, true), 0f)
        // songs without word times keep their look
        assertEquals(.26f, LyricLook.alpha(true, 7, 5), 1e-4f)
    }
}
