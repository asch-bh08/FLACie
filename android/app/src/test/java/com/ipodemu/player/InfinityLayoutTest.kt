package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class InfinityLayoutTest {
    private val a = 180.0; private val cx = 195.0; private val cy = 150.0
    @Test fun theTipsAreAtTheEndsAndTheLoopsCrossInTheMiddle() {
        val (rx, ry) = InfinityLayout.point(0.0, a, cx, cy); assertEquals(cx + a, rx, 1e-9); assertEquals(cy, ry, 1e-9)
        val (lx, _) = InfinityLayout.point(Math.PI, a, cx, cy); assertEquals(cx - a, lx, 1e-9)
        val (mx, my) = InfinityLayout.point(Math.PI / 2, a, cx, cy); assertEquals(cx, mx, 1e-9); assertEquals(cy, my, 1e-9)
    }
    @Test fun quickPicksAreOnTheLeftLoopAndPlaylistsOnTheRight() {
        for (k in 0 until 5) {
            assertTrue(InfinityLayout.point(InfinityLayout.angle(k, 5, left = true), a, cx, cy).first < cx)
            assertTrue(InfinityLayout.point(InfinityLayout.angle(k, 5, left = false), a, cx, cy).first > cx)
        }
    }
    @Test fun coversStayClearOfTheBigOneInTheMiddle() {
        // the middle shows the chosen one 112 dp across; a 62 dp cover's centre must stay over 70 dp from it so they don't overlap much
        for (k in 0 until 5) for (left in listOf(true, false)) {
            val (x, y) = InfinityLayout.point(InfinityLayout.angle(k, 5, left), a, cx, cy)
            assertTrue("cover $k ${if (left) "left" else "right"} too near the middle", Math.hypot(x - cx, y - cy) > 70)
        }
    }
    @Test fun oneCoverSitsAtTheTip() { assertEquals(Math.PI, InfinityLayout.angle(0, 1, left = true), 1e-9) }
}
