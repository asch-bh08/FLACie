package com.ipodemu.player

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Info's graphs draw while the song plays and settle after a pause; then nothing is drawn or worked out until it plays again (16 Dec, 1q4). */
class GraphClockTest {
    @Test fun graphsRunWhilePlayingAndUntilTheyHaveSettled() {
        assertTrue(GraphClock.runs(playing = true, sinceChangeMs = 600_000))
        assertTrue("the peaks are still falling", GraphClock.runs(playing = false, sinceChangeMs = 1_000))
        assertFalse(GraphClock.runs(playing = false, sinceChangeMs = GraphClock.SETTLE_MS))
    }
}
