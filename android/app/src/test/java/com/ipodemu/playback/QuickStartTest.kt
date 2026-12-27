package com.ipodemu.playback

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class QuickStartTest {
    private val mb = 3L * 1024 * 1024

    @Test fun a_fast_line_starts_on_a_quarter_second() {
        val q = QuickStart()
        assertEquals(false, q.start(100_000, false, 30_000_000, mb)); assertEquals(true, q.start(260_000, false, 30_000_000, mb))
    }

    @Test fun a_weak_or_unmeasured_line_keeps_the_old_wait() {
        val q = QuickStart()
        assertNull(q.start(260_000, false, 2_000_000, mb)); assertNull(q.start(260_000, false, 30_000_000, 1000))
    }

    @Test fun running_dry_right_after_a_quick_start_waits_a_second_and_later_the_long_wait() {
        val q = QuickStart(); q.start(260_000, false, 30_000_000, mb)
        assertEquals(false, q.start(500_000, true, 30_000_000, mb)); assertEquals(true, q.start(1_000_000, true, 30_000_000, mb))
        assertNull(q.start(1_000_000, true, 2_000_000, mb))   // the line turned weak: the long wait
        q.buffered(6_000_000); assertNull(q.start(1_000_000, true, 30_000_000, mb))
    }
}
