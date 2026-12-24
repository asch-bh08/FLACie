package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Owner, 9 Nov: Home's covers should be there on the first frame "like Spotify", not load in after it. */
class FirstFrameGateTest {
    @Test fun waitsForTheCoversOnDisk() {
        val g = FirstFrameGate(startMs = 0, capMs = 400)
        g.began(); g.began()
        assertFalse(g.ready(50))
        g.ended()
        assertFalse(g.ready(60))
        g.ended()
        assertTrue(g.ready(70))
    }

    @Test fun neverWaitsLongerThanTheCap() {
        val g = FirstFrameGate(startMs = 1_000, capMs = 400)
        g.began()
        assertFalse(g.ready(1_399))
        assertTrue(g.ready(1_400))
    }

    @Test fun nothingToWarmIsReadyAtOnce() = assertTrue(FirstFrameGate(startMs = 0, capMs = 400).ready(0))

    @Test fun decodesOnTheSpotOnlyJustAfterStart() {
        val g = FirstFrameGate(startMs = 0, capMs = 400)
        assertTrue(g.decodeNow(2_999))
        assertFalse(g.decodeNow(3_000))
    }

    @Test fun `the first frame waits for its own covers, not for the rest (4i2)`() {
        val g = FirstFrameGate(startMs = 0, capMs = 400); val t = InTurn(5, 2, g::began, g::ended)
        val a = t.join(); val b = t.join(); val done = ArrayList<Int>(); val open = ArrayList<Boolean>()
        assertFalse("before a thread has begun", g.ready(1))
        // the second thread comes when the first is at the last one: nothing left for it, and it holds nothing up
        a.run { i -> if (i == 4) b.run { done += -1 }; done += i; open += g.ready(1) }
        assertEquals(listOf(0, 1, 2, 3, 4), done)
        assertEquals("open once every thread is past the first two", listOf(false, false, false, false, true), open)
        assertTrue(g.ready(1))
    }

    @Test fun `a cover that cannot be read holds nothing up`() {
        val g = FirstFrameGate(startMs = 0, capMs = 400); val seen = ArrayList<Int>()
        InTurn(3, 16, g::began, g::ended).join().run { i -> seen += i; if (i == 0) throw java.io.IOException("cut off") }
        assertEquals(listOf(0, 1, 2), seen); assertTrue(g.ready(1))
    }
}
