package com.ipodemu.player

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

// owner, 19 Dec (3c0): the bar dragged up, left or right goes into the chip, "…"
class BarDragTest {
    private val d = 2.75f
    @Test fun only_a_clear_drag_up_or_sideways_starts_it() {
        assertTrue(BarDrag.deliberate(80f, 10f, d)); assertTrue(BarDrag.deliberate(-80f, 0f, d)); assertTrue(BarDrag.deliberate(5f, -90f, d))
        assertFalse(BarDrag.deliberate(30f, 5f, d))      // a brush, under 24 dp
        assertFalse(BarDrag.deliberate(5f, 120f, d))     // down never
        assertFalse(BarDrag.deliberate(90f, -80f, d))    // slanting: neither clearly
    }
    @Test fun let_go_far_enough_or_flung_it_goes_into_the_chip() {
        assertTrue(BarDrag.away(400f, 0f, 0f, 0f, 1000f, d)); assertTrue(BarDrag.away(0f, -400f, 0f, 0f, 1000f, d))
        assertTrue(BarDrag.away(120f, 0f, 2000f, 0f, 1000f, d)); assertTrue(BarDrag.away(0f, -150f, 0f, -3000f, 1000f, d))
        assertFalse(BarDrag.away(200f, 0f, 0f, 0f, 1000f, d)); assertFalse(BarDrag.away(0f, -100f, 0f, 0f, 1000f, d))
        // up needs a real pull: 64 dp and let go springs back, a small flick springs back (owner, 20 Dec 3e0: "…")
        assertFalse(BarDrag.away(0f, -170f, 0f, 0f, 1000f, d)); assertFalse(BarDrag.away(0f, -40f, 0f, -1800f, 1000f, d))
        assertFalse(BarDrag.away(120f, 0f, -2000f, 0f, 1000f, d))   // flung back the other way
    }
}
