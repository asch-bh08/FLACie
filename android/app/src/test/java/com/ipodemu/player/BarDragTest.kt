package com.ipodemu.player

import org.junit.Assert.assertEquals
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
    @Test fun carried_away_it_turns_into_the_chip_and_back() {
        assertEquals(0f, BarDrag.morph(0f, 0f, d), 0f); assertEquals(0f, BarDrag.morph(20f * d, 0f, d), 0f)
        assertEquals(1f, BarDrag.morph(0f, -230f * d, d), 0f); assertEquals(1f, BarDrag.morph(200f * d, 150f * d, d), 0f)   // any way it goes
        var last = 0f
        for (y in 0..300) { val k = BarDrag.morph(0f, -y * d, d); assertTrue(k >= last && k - last < .02f); last = k }   // no jump on the way
    }
    @Test fun the_words_of_the_bar_are_gone_before_those_of_the_chip_come() {
        for (i in 0..100) { val k = i / 100f; assertTrue("both at $k", BarDrag.barWords(k) < .03f || BarDrag.chipWords(k) == 0f) }
        for (i in 0..100) { val k = i / 100f; assertTrue("nearly empty at $k", k in .1f..<.24f || maxOf(BarDrag.barWords(k), BarDrag.chipWords(k)) > .3f) }   // only a moment without words
        assertEquals(1f, BarDrag.barWords(0f), 0f); assertEquals(1f, BarDrag.chipWords(1f), 0f); assertEquals(1f, BarDrag.chipBody(1f), 0f); assertEquals(0f, BarDrag.chipBody(.5f), 0f)
    }
    @Test fun its_shape_stays_under_the_finger_and_inside_the_bar() {
        val w = 387f * d; val h = 64f * d; val cw = 150f * d; val ch = 40f * d
        assertEquals(androidx.compose.ui.geometry.Rect(0f, 0f, w, h), BarDrag.box(0f, w, h, 40f, cw, ch))
        for (x in listOf(0f, 90f, w / 2, w)) for (i in 0..10) {
            val b = BarDrag.box(i / 10f, w, h, x, cw, ch)
            assertTrue(b.left >= 0f && b.right <= w + .5f && x >= b.left - .5f && x <= b.right + .5f)
        }
        assertEquals(cw, BarDrag.box(1f, w, h, w / 2, cw, ch).width, .5f); assertEquals(ch, BarDrag.box(1f, w, h, w / 2, cw, ch).height, .5f)
    }
}
