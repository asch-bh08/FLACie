package com.ipodemu.library

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Owner, 20-21 Dec, 3k3 / 3k6: lyrics the song doesn't follow (FLACie Web listened and found almost no line in time) show as plain words. */
class LyricsWrongTimingTest {
    @Test fun wrong_timing_shows_plain() = assertFalse(LyricsTiming.showTimed(synced = true, serverSaysWrong = true))
    @Test fun checked_or_unchecked_timing_shows_timed() = assertTrue(LyricsTiming.showTimed(synced = true, serverSaysWrong = false))
    @Test fun plain_stays_plain() = assertFalse(LyricsTiming.showTimed(synced = false, serverSaysWrong = false))
}
