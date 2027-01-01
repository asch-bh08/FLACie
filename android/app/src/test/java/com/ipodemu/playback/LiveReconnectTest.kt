package com.ipodemu.playback

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Live radio never cuts out (owner, 13 Dec: "…"): the same station again, at once, then a little later each time (23 Dec, 2c9). */
class LiveReconnectTest {
    @Test fun the_first_try_is_at_once_and_for_most_of_a_minute_no_wait_is_longer_than_a_second_and_a_half() {
        assertEquals(listOf(0L, 500L, 1000L, 1500L, 1500L, 1500L), (1..6).map { LiveReconnect.delayMs(it) })
        assertTrue((1..29).sumOf { LiveReconnect.delayMs(it) } in 38_000L..60_000L); assertEquals(1500L, LiveReconnect.delayMs(29)); assertEquals(3000L, LiveReconnect.delayMs(30))
        assertEquals(3000L, LiveReconnect.delayMs(500))
        assertEquals(0L, LiveReconnect.delayMs(0))
    }

    @Test fun a_line_that_died_without_saying_so_is_known_as_the_sound_runs_out() {
        assertFalse(LiveReconnect.dead(heard = true, begun = true, quietMs = 9_000, leftMs = 2_000))   // still sound in hand: nothing is thrown away
        assertFalse(LiveReconnect.dead(heard = true, begun = true, quietMs = 1_600, leftMs = 100))   // a station's own pause
        assertTrue(LiveReconnect.dead(heard = true, begun = true, quietMs = 3_000, leftMs = 100))
        assertFalse(LiveReconnect.dead(heard = true, begun = false, quietMs = 5_000, leftMs = 0))   // a new connection gets longer
        assertFalse(LiveReconnect.dead(heard = false, begun = false, quietMs = 20_000, leftMs = 0))   // a first start has its own patience
    }

    @Test fun a_new_connection_from_before_the_line_was_good_is_soon_given_up_and_one_from_after_is_left_open() {
        // opened 1.3 s ago, the server answered 0.4 s ago: it went over a connection that died with the line
        assertTrue(LiveReconnect.dead(heard = true, begun = false, quietMs = 1_300, leftMs = 0, upAgoMs = 400))
        assertFalse(LiveReconnect.dead(heard = true, begun = false, quietMs = 1_100, leftMs = 0, upAgoMs = 400))
        // opened after the answer: the silence is the station's own
        assertFalse(LiveReconnect.dead(heard = true, begun = false, quietMs = 5_900, leftMs = 0, upAgoMs = 6_100))
        assertTrue(LiveReconnect.dead(heard = true, begun = false, quietMs = 6_000, leftMs = 0, upAgoMs = 6_100))
        // a connection that gave sound keeps its three seconds, and sound in hand is never thrown away
        assertFalse(LiveReconnect.dead(heard = true, begun = true, quietMs = 1_600, leftMs = 0, upAgoMs = 400))
        assertFalse(LiveReconnect.dead(heard = true, begun = true, quietMs = 9_000, leftMs = 2_000, upAgoMs = 400))
        // given up although it was opened on a good line: the line is asked again
        assertTrue(LiveReconnect.openedSince(quietMs = 6_000, upAgoMs = 6_100)); assertFalse(LiveReconnect.openedSince(1_300, 400)); assertFalse(LiveReconnect.openedSince(6_000, -1))
    }

    @Test fun the_line_is_asked_after_three_quiet_seconds_and_again_until_it_answers() {
        assertFalse(LiveReconnect.askLine(heard = true, quietMs = 2_900, sinceAskMs = 60_000, proven = false))
        assertTrue(LiveReconnect.askLine(heard = true, quietMs = 3_000, sinceAskMs = 60_000, proven = false))
        assertFalse(LiveReconnect.askLine(heard = true, quietMs = 3_500, sinceAskMs = 500, proven = false))
        assertTrue(LiveReconnect.askLine(heard = true, quietMs = 6_000, sinceAskMs = 3_000, proven = false))
        assertFalse(LiveReconnect.askLine(heard = true, quietMs = 9_000, sinceAskMs = 9_000, proven = true))
        assertFalse(LiveReconnect.askLine(heard = false, quietMs = 9_000, sinceAskMs = 9_000, proven = false))   // a first start has its own patience
    }

    @Test fun after_a_dead_line_the_tries_follow_quickly() {
        val r = LiveReconnect()
        assertEquals(listOf(0L, 250L, 250L, 250L, 250L, 250L), List(6) { r.died() })
        r.playing()
        assertEquals(0L, r.died())
    }

    @Test fun the_stations_own_address_only_when_the_server_stays_away_and_the_phone_is_on_a_network() {
        assertFalse(LiveReconnect.ownAddress(3, 1_500, true)); assertFalse(LiveReconnect.ownAddress(9, 60_000, false)); assertTrue(LiveReconnect.ownAddress(4, 4_500, true))
    }

    @Test fun the_server_is_told_how_far_the_station_was_heard() {
        val u = "http://h/api/radio/live/ab-1?p=k"
        assertEquals("$u&r=c&at=12.35&of=a", com.ipodemu.library.LiveRadio.streamFrom(u, 12_350, "c", "a")); assertEquals("$u&r=c", com.ipodemu.library.LiveRadio.streamFrom(u, 0, "c", "a"))
        assertEquals("$u&r=c&keep=5.5", com.ipodemu.library.LiveRadio.streamFrom(u, 0, "c", "a", 5.5))
        assertEquals("http://station/live", com.ipodemu.library.LiveRadio.streamFrom("http://station/live", 12_350, "c", "a"))
        // every connection has a name of its own, also two in the same millisecond: tries made while the line is held arrive together (23 Dec)
        assertEquals(50, List(50) { StreamSupport.nextLine() }.toSet().size)
    }

    @Test fun a_live_station_always_reconnects_and_a_song_never_does() {
        for (e in LiveReconnect.Event.values()) {
            assertEquals(LiveReconnect.Act.RECONNECT, LiveReconnect.act(live = true, e))
            assertEquals(LiveReconnect.Act.NONE, LiveReconnect.act(live = false, e))
        }
    }

    @Test fun a_long_wait_for_sound_counts_as_a_drop() {
        assertFalse(LiveReconnect.stalled(bufferingSinceMs = 0L, nowMs = 7_999L))
        assertTrue(LiveReconnect.stalled(bufferingSinceMs = 0L, nowMs = 8_000L))
        assertFalse(LiveReconnect.stalled(bufferingSinceMs = -1L, nowMs = 100_000L))   // not buffering
    }

    @Test fun when_the_stations_own_address_fails_too_the_server_is_asked_at_once() {
        val r = LiveReconnect(); repeat(4) { r.failed() }
        assertEquals(0L, r.ownFailed()); assertEquals(1500L, r.failed())
    }

    @Test fun the_count_starts_over_once_sound_comes_back() {
        val r = LiveReconnect()
        assertEquals(0L, r.failed()); assertEquals(500L, r.failed()); assertEquals(1000L, r.failed())
        r.playing()
        assertEquals(0L, r.failed())
    }
}
