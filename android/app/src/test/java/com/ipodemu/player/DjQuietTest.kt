package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** 3s6 (22 Dec): the DJ button hidden for the day is back at midnight; turned off it stays off. */
class DjQuietTest {
    @Test fun hiddenUntilTomorrow() {
        val c = java.util.Calendar.getInstance().apply { set(2026, 11, 22, 23, 30, 0) }
        val until = DjSpot.tomorrow(c.timeInMillis)
        assertTrue(until - c.timeInMillis <= 30 * 60_000L)
        assertEquals(23, java.util.Calendar.getInstance().apply { timeInMillis = until }.get(java.util.Calendar.DAY_OF_MONTH))
        assertFalse(DjSpot.visible(false, until, c.timeInMillis))
        assertTrue(DjSpot.visible(false, until, until))
        assertFalse(DjSpot.visible(true, 0L, until))
    }

    /** (4b1, 23 Dec: at 320 wide with big text it stood on Home's Shuffle) */
    @Test fun it_goes_up_over_a_button_it_would_lie_on() {
        val rest = androidx.compose.ui.geometry.Rect(250f, 500f, 298f, 548f); val shuffle = androidx.compose.ui.geometry.Rect(256f, 520f, 304f, 568f)
        assertEquals(36f, DjSpot.lift(rest, listOf(shuffle), 8f), .01f)
        assertEquals(0f, DjSpot.lift(rest, listOf(shuffle.translate(0f, 60f), shuffle.translate(-200f, 0f), androidx.compose.ui.geometry.Rect.Zero), 8f), .01f)
        assertEquals(0f, DjSpot.lift(null, listOf(shuffle), 8f), .01f)
    }
}
