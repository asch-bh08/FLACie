package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Mockup 11 (owner, 6 Dec): one ring, every Quick pick and playlist on it, seven out at a time round the top. */
class InfinityLayoutTest {
    @Test fun theRingLoopsAndThePickIsAtTheTop() {
        assertEquals(0f, DialLayout.offset(5, 5f, 22), 1e-4f)
        assertEquals(1f, DialLayout.offset(6, 5f, 22), 1e-4f)
        // the last cover is just before the first: the ring loops
        assertEquals(-1f, DialLayout.offset(21, 0f, 22), 1e-4f)
        assertEquals(-Math.PI / 2, DialLayout.angle(0f), 1e-9)
        assertEquals(3, DialLayout.index(25f, 22))
        assertEquals(21, DialLayout.index(-1f, 22))
    }

    @Test fun sevenAreOutAndTheRestWaitBehindTheMiddle() {
        val out = (0 until 22).count { DialLayout.alpha(DialLayout.offset(it, 0f, 22)) > 0f }
        assertEquals(7, out)
        assertEquals(1f, DialLayout.scale(0f), 1e-6f)
        assertTrue(DialLayout.scale(3f) < DialLayout.scale(1f))
        // the outermost ones that still show (three places out) stay well clear of the bottom, under the big cover
        assertTrue(DialLayout.alpha(3f) > 0f && Math.toDegrees(DialLayout.angle(3f)) + 90 < 150)
    }

    @Test fun neighboursDoNotOverlapAndClearTheMiddle() {
        for (side in listOf(360f, 400f, 620f)) {
            val s = DialLayout.sizes(side)
            // two covers next to each other at the top, at full size, are apart
            val gap = 2 * s.radius * Math.sin(DialLayout.STEP / 2)
            assertTrue("$side: covers overlap", gap >= s.cover)
            // the top cover clears the big one in the middle
            assertTrue("$side: top cover on the middle", s.radius - s.cover / 2 > s.middle / 2)
            assertTrue("$side: ring off the square", s.radius + s.cover / 2 <= side / 2)
        }
    }
}
