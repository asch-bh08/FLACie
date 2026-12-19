package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** The graph cards rise onto the wall one after another, as the web's viz-in (.5 s, cubic-bezier(.2,1.2,.3,1), 32 ms apart, from 26 px down at 90 %). */
class VizInTest {
    @Test fun a_card_starts_low_small_and_unseen() {
        val f = VizIn.at(0, 0)
        assertEquals(0f, f.alpha, 0.001f); assertEquals(26f, f.riseDp, 0.001f); assertEquals(0.9f, f.scale, 0.001f)
    }
    @Test fun it_lands_after_half_a_second() {
        val f = VizIn.at(500, 0)
        assertEquals(1f, f.alpha, 0.001f); assertEquals(0f, f.riseDp, 0.001f); assertEquals(1f, f.scale, 0.001f)
    }
    @Test fun each_card_comes_32_ms_after_the_one_before() {
        assertEquals(0f, VizIn.at(32 * 5 - 1, 5).alpha, 0.001f)
        assertEquals(1f, VizIn.at(32 * 5 + 500, 5).scale, 0.001f)
        assertTrue(VizIn.at(250, 0).alpha > VizIn.at(250, 3).alpha)
    }
    @Test fun it_overshoots_a_little_as_the_web_curve_does() {
        assertTrue((0..500).any { VizIn.at(it, 0).scale > 1f })
    }
}
