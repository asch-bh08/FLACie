package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Test

/** Owner, 20 Dec, 3k1: taking the music over started ~10 s behind. It starts where the other device is now (the web's Handover, the same rule). */
class HandoverStartTest {
    @Test fun playing_moves_on() = assertEquals(70_000L, Handover.startAt(60_000, false, 1_000, 11_000, 240_000))
    @Test fun paused_stays() = assertEquals(60_000L, Handover.startAt(60_000, true, 1_000, 11_000, 240_000))
    @Test fun never_past_the_end() = assertEquals(240_000L, Handover.startAt(235_000, false, 0, 30_000, 240_000))
    @Test fun unknown_length_is_no_limit() = assertEquals(90_000L, Handover.startAt(60_000, false, 0, 30_000, 0))

    // "Carry on" from Where you were, while that device still plays (the web's HandoverStartTests)
    private fun on(item: String, paused: Boolean = false) =
        JellyfinConnect.Session("s1", "PC", "FLACie", "Dad", false, true, item, "T", "A", 70_000, 240_000, paused, emptyList(), 0, at = 1_000, deviceId = "pc-1")
    @Test fun carries_on_from_where_the_device_is_now() = assertEquals(72_000L, Handover.carryOnAt(60_000, "a", true, on("a"), 3_000))
    @Test fun an_older_moment_keeps_its_second() = assertEquals(60_000L, Handover.carryOnAt(60_000, "a", false, on("a"), 3_000))
    @Test fun another_song_keeps_the_moments_second() = assertEquals(60_000L, Handover.carryOnAt(60_000, "a", true, on("b"), 3_000))
    @Test fun the_song_playing_there_is_the_one_that_plays_here() {
        assertEquals(1, Handover.place(listOf("x", "a", "b"), listOf("a", "b"), "b"))   // "x" isn't here: "b" is second now, not third
        assertEquals(1, Handover.place(listOf("a", "x", "b"), listOf("a", "b"), "x"))   // not here itself: the one after it
        assertEquals(0, Handover.place(listOf("a", "x"), listOf("a"), "x")); assertEquals(-1, Handover.place(listOf("x"), emptyList(), "x"))
    }
    @Test fun only_that_device_while_it_plays() {
        org.junit.Assert.assertNotNull(Handover.stillPlaying(listOf(on("a")), "pc-1"))
        org.junit.Assert.assertNull(Handover.stillPlaying(listOf(on("a")), "tablet"))
        org.junit.Assert.assertNull(Handover.stillPlaying(listOf(on("a", paused = true)), "pc-1"))
    }
}

/** Owner, 20 Dec, 3k1: the phone playing didn't show on the web on a weak signal. It reports by plain requests whether or not its live link is up. */
class ConnectReportGateTest {
    @Test fun reports_while_the_link_is_down() = org.junit.Assert.assertTrue(Handover.shouldReport(available = true, linkUp = false))
    @Test fun not_without_an_account() = org.junit.Assert.assertFalse(Handover.shouldReport(available = false, linkUp = true))
}
