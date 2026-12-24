package com.ipodemu.playback

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** A song may start on half a second only where the line leaves no doubt (4i2). */
class StartBufferTest {
    @Test fun aLineThreeTimesAsFastAsTheSongStartsSooner() {
        assertTrue(StartBuffer.soon(good = true, measured = true, lineBps = 3_000_000, songKbps = 1_000))
        assertFalse(StartBuffer.soon(good = true, measured = true, lineBps = 2_999_999, songKbps = 1_000))
    }
    @Test fun aWeakLineAGuessOrAnUnknownSongWaitsAsBefore() {
        assertFalse(StartBuffer.soon(good = false, measured = true, lineBps = 50_000_000, songKbps = 1_000))
        assertFalse(StartBuffer.soon(good = true, measured = false, lineBps = 50_000_000, songKbps = 1_000))
        assertFalse(StartBuffer.soon(good = true, measured = true, lineBps = 50_000_000, songKbps = 0))
    }
    @Test fun theSongsBitrate() {
        assertEquals(128, StartBuffer.songKbps(opus = true, known = 950, sizeBytes = 0, durationMs = 0))
        assertEquals(950, StartBuffer.songKbps(opus = false, known = 950, sizeBytes = 1, durationMs = 1))
        assertEquals(1_000, StartBuffer.songKbps(opus = false, known = 0, sizeBytes = 25_000_000, durationMs = 200_000))
        assertEquals(0, StartBuffer.songKbps(opus = false, known = 0, sizeBytes = 0, durationMs = 200_000))
    }
}
