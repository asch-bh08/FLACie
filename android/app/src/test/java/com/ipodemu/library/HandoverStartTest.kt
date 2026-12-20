package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Test

/** Owner, 20 Dec, 3k1: taking the music over started ~10 s behind. It starts where the other device is now (the web's Handover, the same rule). */
class HandoverStartTest {
    @Test fun playing_moves_on() = assertEquals(70_000L, Handover.startAt(60_000, false, 1_000, 11_000, 240_000))
    @Test fun paused_stays() = assertEquals(60_000L, Handover.startAt(60_000, true, 1_000, 11_000, 240_000))
    @Test fun never_past_the_end() = assertEquals(240_000L, Handover.startAt(235_000, false, 0, 30_000, 240_000))
    @Test fun unknown_length_is_no_limit() = assertEquals(90_000L, Handover.startAt(60_000, false, 0, 30_000, 0))
}

/** Owner, 20 Dec, 3k1: the phone playing didn't show on the web on a weak signal. It reports by plain requests whether or not its live link is up. */
class ConnectReportGateTest {
    @Test fun reports_while_the_link_is_down() = org.junit.Assert.assertTrue(Handover.shouldReport(available = true, linkUp = false))
    @Test fun not_without_an_account() = org.junit.Assert.assertFalse(Handover.shouldReport(available = false, linkUp = true))
}
