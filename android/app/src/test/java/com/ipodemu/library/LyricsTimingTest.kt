package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Owner, 6 Dec: Gold Dust's lyrics slightly out of sync, "…". LRCLIB has it timed two ways, 1.5 s apart. */
class LyricsTimingTest {
    private val single = "[00:00.66] It's like gold dust\n[00:02.96] You hear me coming through your speakers\n[00:05.10] Gold dust\n[00:08.00] Light it up\n[03:00.73] "
    private val compilation = "[00:02.16] It's like gold dust\n[00:04.26] You hear me coming through your spe-ea-kers\n[00:06.60] Gold dust\n[00:09.50] Light it up\n[03:03.02] "

    private fun l(lrc: String) = LyricsProvider.parse(lrc, "LRCLIB")!!.lines

    @Test fun theCompilationTimingIsFound1point5sLater() {
        assertEquals(1500L, LyricsTiming.shift(l(single), l(compilation)))
        assertEquals(-1500L, LyricsTiming.shift(l(compilation), l(single)))
    }

    @Test fun aRadioSongJoinedPartWayThroughIsAtItsRightLine() {
        // the song began 6 s before this phone tuned in: 1 s of listening is the song's 7th second, "Gold dust"
        val on = LyricsTiming.onAir(LyricsProvider.parse(single, "LRCLIB")!!, -6_000L)
        assertEquals("Gold dust", on.lines.last { it.timeMs <= 1_000L }.text)
        assertEquals("Light it up", on.lines.last { it.timeMs <= 2_100L }.text)
    }

    @Test fun tooFewLinesInCommonIsNoAnswer() {
        assertNull(LyricsTiming.shift(l(single), l("[00:01.00]Something else\n[00:02.00]Entirely\n[00:03.00]It's like gold dust")))
    }

    @Test fun theSameTimingIsNotOfferedAndEachIsOfferedOnce() {
        val alts = LyricsTiming.alternatives(l(single), listOf(l(single), l(compilation), l(compilation), l(single.replace("[00:0", "[00:1"))))
        assertEquals(1500L, alts.first())
        assertFalse(0L in alts)
        assertEquals(alts.size, alts.distinct().size)
    }

    @Test fun lyricsForALongerEditionRunPastTheEnd() {
        assertTrue(LyricsTiming.runsPastEnd(l("[00:01.00]a\n[00:02.00]b\n[03:40.00]last words"), 191_000))
        assertFalse(LyricsTiming.runsPastEnd(l(single), 191_000))
        assertFalse(LyricsTiming.runsPastEnd(l(single), 0))
    }

    @Test fun aNudgeMovesATenthOfASecondAndStopsAtTen() {
        assertEquals(100L, LyricsTiming.step(0, lyricsEarly = true))
        assertEquals(-100L, LyricsTiming.step(0, lyricsEarly = false))
        assertEquals(10_000L, LyricsTiming.step(10_000, lyricsEarly = true))
        assertEquals("1.5 s later", LyricsTiming.describe(1500))
        assertEquals("0.5 s earlier", LyricsTiming.describe(-500))
        assertEquals("", LyricsTiming.describe(0))
    }

    @Test fun onlyWordsWithTimesTheSongFollowsCanBeMoved() {
        val synced = Lyrics(listOf(LyricLine(1000, "one")), true, "x"); val plain = Lyrics(listOf(LyricLine(-1, "one")), false, "x")
        fun said(wrong: Boolean, lines: List<LyricLine>?) = LyricsProvider.ServerTiming(0, wrong, lines, false, 0)
        assertTrue(LyricsTiming.movable(synced, null)); assertTrue(LyricsTiming.movable(synced, said(false, null)))
        assertFalse(LyricsTiming.movable(synced, said(true, null)))                          // heard, and it follows none of them: plain words
        assertTrue(LyricsTiming.movable(synced, said(false, listOf(LyricLine(7000, "one")))))   // put where they are sung, stretch by stretch
        assertFalse(LyricsTiming.movable(plain, null)); assertFalse(LyricsTiming.movable(null, null))
    }

    @Test fun noConnectionIsNotNoLyrics() {
        assertTrue(LyricsProvider.answered(200)); assertTrue(LyricsProvider.answered(404))
        for (busy in listOf(408, 429, 500, 503)) assertFalse(LyricsProvider.answered(busy))
        assertFalse(LyricsProvider.believed(found = false, unanswered = true))   // looked for again next time, not in a week
        assertTrue(LyricsProvider.believed(found = false, unanswered = false)); assertTrue(LyricsProvider.believed(found = true, unanswered = true))
    }

    @Test fun otherTimingsSurviveTheCacheFile() {
        assertEquals(listOf(1500L, -200L), LyricsTiming.read(LyricsTiming.write(listOf(1500L, -200L))))
        assertTrue(LyricsTiming.read("").isEmpty())
    }

    @Test fun theServersAnswerIsKeptAndShownWithoutIt() {
        val own = Lyrics(listOf(LyricLine(1000, "one"), LyricLine(5000, "two")), true, "x")
        val moved = LyricsTiming.readTiming(LyricsTiming.writeTiming(LyricsProvider.ServerTiming(1200, false, null, true, 77, true), own.lines), own.lines)!!
        assertEquals(77L, moved.movedAt); assertEquals(true, moved.linedUp)
        assertEquals(listOf(2300L, 6300L), LyricsTiming.shown(own, moved, 100).lines.map { it.timeMs })
        val fitted = LyricsTiming.readTiming(LyricsTiming.writeTiming(LyricsProvider.ServerTiming(0, false, listOf(LyricLine(7000, "one"), LyricLine(9000, "")), false, 0), own.lines), own.lines)
        assertEquals(listOf(7000L to "one", 9000L to ""), LyricsTiming.shown(own, fitted, 0).lines.map { it.timeMs to it.text })
        assertEquals(false, LyricsTiming.shown(own, LyricsProvider.ServerTiming(0, true, null, false, 0), 0).synced)
        // another copy of the lyrics: the answer isn't about it
        assertEquals(null, LyricsTiming.readTiming(LyricsTiming.writeTiming(moved, own.lines), listOf(LyricLine(3000, "one"))))
    }

    /** Retro and the mini player showed the lines' plain times beside Now Playing's word times (4p2). */
    @Test fun theWordTimesHeardToBeRightAreShownEverywhere() {
        val own = Lyrics(listOf(LyricLine(1000, "one"), LyricLine(5000, "two")), true, "x")
        val heard = listOf(SungLine(3000, "one", null), SungLine(7200, "two", null))
        assertEquals(listOf(3000L, 7200L), LyricsTiming.shown(own, null, 0, heard).lines.map { it.timeMs })
        assertEquals("moved by hand: the lines as they were moved", listOf(1200L, 5200L), LyricsTiming.shown(own, null, 200, heard).lines.map { it.timeMs })
    }
}
