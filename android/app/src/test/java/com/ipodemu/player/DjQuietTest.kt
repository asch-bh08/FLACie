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
}
