package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Test

/** One history whatever plays (3w8): a play is told once, also the queue's last song and the one playing as the app is swiped away. */
class PlayLogTest {
    private val told = ArrayList<Pair<String, Double>>()
    private val log = PlayLog<String>(PlayMeter()) { t, heard -> told.add(t to heard) }

    @Test fun theNextSongEndsTheOneBefore() {
        log.begin("a", 0, true, 1f); log.begin("b", 40_000, true, 1f)
        assertEquals(listOf("a" to 40.0), told)
    }
    @Test fun theQueuesLastSongCountsAsItRunsOut() {
        log.begin("a", 0, true, 1f); log.ranOut(200_000)
        assertEquals(listOf("a" to 200.0), told)
        log.end(300_000); log.begin("b", 400_000, true, 1f)   // nothing left of it to tell again
        assertEquals(1, told.size)
    }
    @Test fun playedAgainAfterRunningOutItIsANewPlay() {
        log.begin("a", 0, true, 1f); log.ranOut(200_000)
        log.ready("a", 210_000, true, 1f); log.end(250_000)
        assertEquals(listOf("a" to 200.0, "a" to 40.0), told)
    }
    @Test fun readyOnAnotherSongBeginsNothing() {
        log.begin("a", 0, true, 1f); log.ranOut(200_000)
        log.ready("b", 210_000, true, 1f); log.ready("a", 220_000, true, 1f); log.end(250_000)
        assertEquals(1, told.size)
    }
    @Test fun endingTwiceTellsOnce() {
        log.begin("a", 0, true, 1f); log.end(20_000); log.end(30_000)
        assertEquals(listOf("a" to 20.0), told)
    }
    @Test fun swipedAwayThePlayIsToldBeforeTheQueueIsCleared() {
        val src = java.io.File("src/main/java/com/ipodemu/playback/PlaybackService.kt").readText()
        val swipe = src.substringAfter("override fun onTaskRemoved").substringBefore("override fun onDestroy")
        val told = swipe.indexOf("player.playOver()")
        assertEquals(true, told >= 0 && told < swipe.indexOf("clearMediaItems()"))
    }
}
