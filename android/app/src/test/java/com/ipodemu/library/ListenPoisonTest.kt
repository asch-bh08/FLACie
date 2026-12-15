package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Test

/** One listen with an impossible number (NaN heard, an infinite length) must not stop every later listen from being saved and sent (queue 1m3, 15 Dec). */
class ListenPoisonTest {
    @Test fun an_impossible_number_still_makes_json() {
        val e = ListenEventJson("a", 0, 1L, "p", "t", "ar", heard = Double.NaN, length = Double.POSITIVE_INFINITY)
        val o = e.json()
        assertEquals(0.0, o.getDouble("heard"), 0.0)
        assertEquals(0.0, o.getDouble("length"), 0.0)
    }
}
