package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Lyrics timed for this version of the song (3l3, 23 Dec), as the web's LyricsPickTests: the copies are as LRCLIB really has them (lengths, titles, first lines). */
class LyricsPickTest {
    private fun lines(first: Double) = List(8) { LyricLine((first * 1000).toLong() + it * 4000L, "sung line $it") }
    private fun copy(title: String, secs: Double, first: Double?) = LyricsPick.Copy(title, secs, first?.let(::lines))

    @Test fun aCopyTimedForTheClubMixIsNotTheSongs() {
        val c = listOf(copy("Heads Will Roll", 221.0, 83.74), copy("Heads Will Roll", 221.0, 14.42), copy("Heads Will Roll", 221.0, 14.46), copy("Heads Will Roll", 222.0, 13.97))
        assertEquals(1, LyricsPick.best(c, "Heads Will Roll", 221_000, 3.0))
        assertTrue(LyricsPick.oddOneOut(lines(83.74), LyricsPick.peers(c, 221_000)))
        assertFalse(LyricsPick.oddOneOut(lines(15.9), LyricsPick.peers(c, 221_000)))   // another edition, offered beside the lyrics
    }

    @Test fun theClubMixGetsTheTimingMostOfItsCopiesHave() {
        val c = listOf(copy("Heads Will Roll (A-Trak Club Mix)", 386.4, 1.23), copy("Heads Will Roll (A-Trak club mix)", 386.0, 87.9), copy("Heads Will Roll - A-Trak Club Mix", 383.9, 87.9))
        assertEquals(1, LyricsPick.best(c, "Heads Will Roll (A-Trak Club Mix)", 386_000, 3.0))
    }

    @Test fun ofTwoVersionsAsLongTheOneTheTitleNamesIsTaken() {
        val c = listOf(copy("Anthem (Live)", 240.0, 30.0), copy("Anthem", 241.0, 10.0))
        assertEquals(1, LyricsPick.best(c, "Anthem", 240_000, 3.0)); assertEquals(0, LyricsPick.best(c, "Anthem (Live)", 240_000, 3.0))
    }

    @Test fun timedLinesComeBeforeWordsOnlyAndNothingFarOffIsTaken() {
        assertEquals(1, LyricsPick.best(listOf(copy("Anthem", 240.0, null), copy("Anthem", 242.0, 10.0)), "Anthem", 240_000, 3.0))
        assertEquals(-1, LyricsPick.best(listOf(copy("Anthem", 384.0, 83.0)), "Anthem", 240_000, 20.0))
    }

    @Test fun theVersionInATitle() {
        for ((song, other, s) in listOf(Triple("Heads Will Roll (A-Trak Club Mix)", "Heads Will Roll - A‐Trak Club Mix", 0.0), Triple("Anthem (Remastered 2011)", "Anthem", 0.0), Triple("Anthem - Radio Edit", "Anthem", 0.0),
            Triple("Anthem (Skrillex Remix)", "Anthem (Tiësto Remix)", 8.0), Triple("Anthem", "Anthem (Live at Wembley)", 3.0), Triple("Anthem (Club Mix)", "Anthem (A-Trak Club Mix)", 0.5)))
            assertEquals("$song / $other", s, LyricsPick.strange(song, other), 0.0)
        assertEquals("Heads Will Roll", LyricsPick.songTitle("Heads Will Roll (A-Trak Club Mix)")); assertEquals(null, LyricsPick.songTitle("Anthem (feat. Someone)"))
    }
}
