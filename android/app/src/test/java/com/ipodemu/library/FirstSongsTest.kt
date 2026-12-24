package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** 23 Dec, 3w6: a first sign-in with a slow or silent server showed an empty Home and tried again after fifteen minutes. */
class FirstSongsTest {
    @Test fun homeSaysWhatItWaitsForAndThenThatItIsSlow() {
        assertEquals(FirstSongs.LOADING, FirstSongs.words(0, true, false, false, 0))
        assertEquals(FirstSongs.SLOW, FirstSongs.words(0, true, false, false, 10_000))
        assertEquals(FirstSongs.SLOW, FirstSongs.words(0, true, false, true, 500))
    }
    @Test fun nothingIsSaidOnceSongsAreInOrThereIsNothingToWaitFor() {
        assertNull(FirstSongs.words(1, true, false, true, 99_000)); assertNull(FirstSongs.words(0, false, false, false, 99_000))
        assertNull("an empty library is no slow one", FirstSongs.words(0, true, true, false, 99_000))
    }
    @Test fun aFailedFirstLoadIsTriedAgainSoonAndNeverHammersTheServer() {
        val waits = (1..12).map { FirstSongs.retryMs(it) }
        assertEquals(3_000L, waits.first()); assertEquals(60_000L, waits.last()); assertTrue(waits.zipWithNext().all { (a, b) -> b >= a })
        assertTrue("five tries in the first two minutes", waits.take(5).sum() <= 120_000L)
    }
}
