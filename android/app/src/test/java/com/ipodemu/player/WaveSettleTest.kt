package com.ipodemu.player

import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Test

/** Skipping quickly reads no song whole for its shape (23 Dec): only one that stands still for a moment is worked out. */
class WaveSettleTest {
    @Test fun songsPassedOverAreNeverWorkedOut() = runBlocking {
        val asked = mutableListOf<Int>()
        for (song in 1..5) { val j = launch { WaveAnalyzer.settled({ null }) { asked += song; song } }; delay(60); if (song < 5) j.cancel() else j.join() }
        assertEquals(listOf(5), asked)
    }

    @Test fun aShapeThatExistsComesAtOnce() = runBlocking {
        val from = System.nanoTime(); var costly = 0
        assertEquals("kept", WaveAnalyzer.settled({ "kept" }) { costly++; "new" })
        assertEquals(0, costly); assertEquals(true, (System.nanoTime() - from) / 1_000_000 < WaveAnalyzer.SETTLE_MS)
    }
}
