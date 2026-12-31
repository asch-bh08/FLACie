package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

// 4z7: what is dragged past its end gives a little, less and less, and never runs away
class GiveTest {
    @Test fun it_gives_less_and_less_and_never_as_much_as_the_most() {
        assertEquals(0f, GiveCurve.at(0f), 0f)
        var last = 0f; var step = Float.MAX_VALUE
        for (x in 1..2000) { val v = GiveCurve.at(x.toFloat()); assertTrue("at $x", v > last && v - last <= step + 1e-4f && v < GiveCurve.MOST); step = v - last; last = v }
        assertTrue(GiveCurve.at(40f) > 6f)   // seen
    }
    @Test fun both_ways_the_same() { for (x in listOf(3f, 40f, 500f)) assertEquals(-GiveCurve.at(x, 6f), GiveCurve.at(-x, 6f), 0f) }
    @Test fun inside_its_ends_nothing_is_past() {
        assertEquals(0f, GiveCurve.past(50f, 0f, 100f), 0f); assertEquals(20f, GiveCurve.past(120f, 0f, 100f), 0f); assertEquals(-5f, GiveCurve.past(-5f, 0f, 100f), 0f)
    }
    @Test fun round_the_frame_a_drag_past_the_end_stays_at_the_end() {
        val e = SeekEnds(.8f)
        assertEquals(.95f, e.to(.95f), 0f); assertEquals(0f, e.over, 0f)
        assertEquals(1f, e.to(.05f), 0f); assertEquals(.05f, e.over, 0f)
        assertEquals(1f, e.to(.2f), 0f)
        assertEquals(.97f, e.to(.97f), 0f); assertEquals(0f, e.over, 0f)   // back again
    }
    @Test fun before_the_start_it_stays_at_the_start() {
        val e = SeekEnds(.2f); e.to(.04f); assertEquals(0f, e.to(.96f), 0f); assertEquals(-.04f, e.over, 1e-4f); assertEquals(.03f, e.to(.03f), 0f)
    }
    @Test fun a_press_on_the_seam_goes_either_way() { val e = SeekEnds(.99f); assertEquals(.05f, e.to(.05f), 0f); assertEquals(0f, e.over, 0f) }
}
