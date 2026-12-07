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

    @Test fun aFullRingWithNoCap() {
        // ten fit at full size: all ten out, evenly round the whole ring
        val r10 = DialLayout.ring(400f, 10)
        assertEquals(10, (0 until 10).count { DialLayout.alpha(DialLayout.offset(it, 0f, 10), r10.visible) >= 1f })
        assertEquals(2 * Math.PI / 10, r10.step, 1e-9)
        // twenty-two: the covers shrink so they all fit
        val r22 = DialLayout.ring(400f, 22)
        assertTrue(r22.sizes.cover < r10.sizes.cover)
        assertEquals(22, (0 until 22).count { DialLayout.alpha(DialLayout.offset(it, 0f, 22), r22.visible) >= 1f })
        // two hundred: as many as fit at the smallest size, every place filled, none half-faded
        val r200 = DialLayout.ring(400f, 200)
        val shown = (0 until 200).map { DialLayout.alpha(DialLayout.offset(it, 0f, 200), r200.visible) }
        assertEquals(Math.round(2 * Math.PI / r200.step).toInt(), shown.count { it >= 1f })
        assertEquals(0, shown.count { it > 0f && it < 1f })
    }

    @Test fun aFullRingsCoversDoNotOverlap() {
        for (side in listOf(320f, 400f, 620f)) for (n in listOf(3, 10, 22, 60)) {
            val r = DialLayout.ring(side, n)
            val gap = 2 * r.sizes.radius * Math.sin(r.step / 2)
            assertTrue("$side/$n: covers overlap", gap >= r.sizes.cover * .99)
            assertTrue("$side/$n: ring off the square", r.sizes.radius + r.sizes.cover / 2 <= side / 2)
        }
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
