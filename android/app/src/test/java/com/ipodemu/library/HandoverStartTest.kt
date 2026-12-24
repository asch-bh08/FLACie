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
    @Test fun it_went_to_its_next_song_meanwhile() {
        assertEquals("b", Handover.nowThere(on("a"), on("b"), setOf("a", "b")).itemId)
        assertEquals("a", Handover.nowThere(on("a"), on("x"), setOf("a", "b")).itemId); assertEquals("a", Handover.nowThere(on("a"), null, setOf("a")).itemId)
    }
    @Test fun a_press_says_what_it_wants() { assertEquals("Pause", Handover.wanted(false)); assertEquals("Unpause", Handover.wanted(true)) }
    @Test fun only_that_device_while_it_plays() {
        org.junit.Assert.assertNotNull(Handover.stillPlaying(listOf(on("a")), "pc-1"))
        org.junit.Assert.assertNull(Handover.stillPlaying(listOf(on("a")), "tablet"))
        org.junit.Assert.assertNull(Handover.stillPlaying(listOf(on("a", paused = true)), "pc-1"))
    }
}

/** 24 Dec, 3k1: the strip's buttons answer at the touch, and a device nobody has word of is not shown as playing. */
class HandoverTouchTest {
    private fun on(ms: Long, paused: Boolean = false, item: String? = "a", at: Long = 1_000, self: Boolean = false) =
        JellyfinConnect.Session("s1", "PC", "FLACie", "Dad", self, true, item, "T", "A", ms, 240_000, paused, listOf("a"), 0, at = at)
    @Test fun a_pause_stands_where_it_is_now() { val x = Handover.flipped(on(60_000), 5_000); assertEquals(true, x.paused); assertEquals(64_000L, x.positionMs) }
    @Test fun play_goes_on_from_the_pause() { val x = Handover.flipped(on(60_000, true), 9_000); assertEquals(60_000L to 9_000L, x.positionMs to x.at); assertEquals(false, x.paused) }
    @Test fun an_old_report_does_not_undo_the_touch() { val shown = on(60_000, true); assertEquals(shown, Handover.held(shown, on(60_500, at = 2_000), 2_000)) }
    @Test fun nor_a_seek() { val shown = on(120_000); assertEquals(shown, Handover.held(shown, on(61_000, at = 2_000), 2_000)) }
    @Test fun the_devices_own_word_counts_once_it_agrees() { val read = on(121_000, at = 2_000); assertEquals(read, Handover.held(on(120_000), read, 2_000)) }
    @Test fun another_song_is_news() { val read = on(0, item = "b", at = 2_000); assertEquals(read, Handover.held(on(60_000, true), read, 2_000)) }
    @Test fun without_word_it_stays_listed_but_not_playing() {
        val (me, other) = Handover.unknown(listOf(on(1, self = true), on(1)))
        assertEquals("a", me.itemId); assertEquals(null, other.itemId); assertEquals("PC", other.device)
    }
}

/** Owner, 20 Dec, 3k1: the phone playing didn't show on the web on a weak signal. It reports by plain requests whether or not its live link is up. */
class ConnectReportGateTest {
    @Test fun reports_while_the_link_is_down() = org.junit.Assert.assertTrue(Handover.shouldReport(available = true, linkUp = false))
    @Test fun not_without_an_account() = org.junit.Assert.assertFalse(Handover.shouldReport(available = false, linkUp = true))
}
