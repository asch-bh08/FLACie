package com.ipodemu.library

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Owner, 20-21 Dec, 3k3 / 3k6: lyrics the song doesn't follow (FLACie Web listened and found almost no line in time) show as plain words. */
class LyricsWrongTimingTest {
    @Test fun wrong_timing_shows_plain() = assertFalse(LyricsTiming.showTimed(synced = true, serverSaysWrong = true))
    @Test fun checked_or_unchecked_timing_shows_timed() = assertTrue(LyricsTiming.showTimed(synced = true, serverSaysWrong = false))
    @Test fun plain_stays_plain() = assertFalse(LyricsTiming.showTimed(synced = false, serverSaysWrong = false))

    private val plain = Lyrics(listOf(LyricLine(-1, "Not a broken heart"), LyricLine(-1, "Let the dream come true")), false, "LRCLIB")
    private fun said(json: String) = LyricsProvider.heard(org.json.JSONObject(json), plain)

    /** 4x2, 1 Jan: on the phone words without times stood still for the whole song; the web had them move at the times the server heard. */
    @Test fun words_without_times_move_at_the_times_heard() {
        val x = said("""{"checked":true,"offset":0,"made":true,"lines":[{"t":7000,"text":"Not a broken heart"},{"t":12000,"text":"Let the dream come true"}]}""")
        val l = LyricsTiming.shown(plain, x, 0L)
        assertTrue(l.synced); org.junit.Assert.assertEquals(listOf(7000L, 12000L), l.lines.map { it.timeMs })
        assertTrue(LyricsTiming.movable(plain, x))
        val kept = LyricsTiming.readTiming(LyricsTiming.writeTiming(x!!, plain.lines), plain.lines)
        org.junit.Assert.assertEquals(2, kept?.lines?.size)
    }
    /** The phone's copy had no times, FLACie Web's had, and was heard to follow the song: its answer was dropped, and the words stood still (S10, 1 Jan). */
    @Test fun words_without_times_take_the_servers_own_lines() {
        val x = said("""{"checked":true,"offset":300,"wrong":false,"lines":[{"t":7000,"text":"Not a broken heart"},{"t":12000,"text":"Let the dream come true"}]}""")
        val l = LyricsTiming.shown(plain, x, 0L)
        assertTrue(l.synced); org.junit.Assert.assertEquals(listOf(7300L, 12300L), l.lines.map { it.timeMs })
    }
    @Test fun nothing_heard_yet_stays_plain() {
        org.junit.Assert.assertNull(said("""{"checked":false,"offset":0,"lines":[]}"""))
        org.junit.Assert.assertNull(said("""{"checked":true,"offset":300,"wrong":true,"lines":[{"t":7000,"text":"Not a broken heart"}]}"""))
        assertFalse(LyricsTiming.shown(plain, null, 0L).synced)
    }
}
