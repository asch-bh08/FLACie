package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Test

// owner, 19 Dec (3c1): "…"
class CoverDoubleTapTest {
    @Test fun the_left_half_goes_back_ten_seconds_and_the_right_half_forward_ten() {
        assertEquals(-10_000L, CoverDoubleTap.skipMs(10f, 300f))
        assertEquals(-10_000L, CoverDoubleTap.skipMs(149f, 300f))
        assertEquals(10_000L, CoverDoubleTap.skipMs(151f, 300f))
        assertEquals(10_000L, CoverDoubleTap.skipMs(290f, 300f))
    }
}
