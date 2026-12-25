package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** 25 Dec: a cover flying into Now Playing stopped the app when its spring swung past the end: its corner came out at -0.24 px. */
class FlownCornerTest {
    @Test fun a_flight_that_swings_past_its_end_never_asks_for_a_corner_under_nothing() {
        for (at in listOf(-.2f, -.003f, 0f, .5f, 1f, 1.0033f, 1.2f)) for ((a, b) in listOf(72f to 0f, 0f to 72f, 30f to 30f)) for (scale in listOf(-1f, 0f, .2f, 1f, 1.1f))
            assertTrue("$a $b $at $scale", flownCorner(a, b, at, scale) >= 0f)
        assertEquals(0f, flownCorner(72f, 0f, 1.0033f, 1f), 0f)
    }

    @Test fun on_the_way_it_is_as_round_as_the_place_it_left_turning_into_where_it_lands() {
        assertEquals(30f, flownCorner(30f, 72f, 0f, 1f), .01f); assertEquals(51f, flownCorner(30f, 72f, .5f, 1f), .01f); assertEquals(72f, flownCorner(30f, 72f, 1f, 1f), .01f)
        assertEquals(60f, flownCorner(30f, 72f, 0f, .5f), .01f)   // (drawn half as big: twice as round, so that it looks the same)
    }
}
