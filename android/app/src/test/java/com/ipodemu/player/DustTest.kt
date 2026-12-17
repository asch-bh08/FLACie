package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Owner, 17 Dec (1x0): "the dust should be wider filling the space": a thin band on quiet radio, because the cloud went by the volume alone. */
class DustTest {
    private fun run(rms: Float, secs: Int, d: Dust = Dust()): Float { var l = 0f; repeat(secs * 60) { l = d.level(rms, 1000f / 60) }; return l }

    @Test fun a_quiet_station_fills_the_space_as_a_loud_one_does() {
        val loud = run(.3f, 20); val quiet = run(.05f, 20)
        assertTrue("loud $loud", loud > .8f); assertEquals(loud, quiet, .05f)
    }
    @Test fun a_quieter_part_of_the_same_song_is_still_thinner() {
        val d = Dust(); val loud = run(.3f, 10, d); assertTrue(run(.08f, 1, d) < loud * .6f)
    }
    @Test fun silence_stays_empty() { assertEquals(0f, run(0f, 10), .001f); assertTrue(run(.0005f, 10) < .2f) }
    @Test fun the_specks_are_spread_out_to_the_edges_not_bunched_in_the_middle() {
        assertEquals(0f, Dust.spread(0f), 0f); assertEquals(1f, Dust.spread(1f), .001f); assertEquals(-1f, Dust.spread(-1f), .001f)
        assertTrue(Dust.spread(.3f) > .45f); assertEquals(-Dust.spread(.3f), Dust.spread(-.3f), .0001f)
    }
}
