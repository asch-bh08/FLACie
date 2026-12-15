package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Test

/** "Can't reach FLACie. Still trying…" (the web's words, parity list) only after two missed checks in a row, so one slow answer doesn't flash it. */
class WebReachTest {
    @Test fun two_misses_in_a_row_mean_down() {
        val r = WebReach()
        assertEquals(false, r.seen(false))
        assertEquals(true, r.seen(false))
        assertEquals(false, r.seen(true))
        assertEquals(false, r.seen(false))
    }
}
