package com.ipodemu.playback

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Live radio never cuts out (owner, 13 Dec: "…"): the same station again, at once, then a little later each time (23 Dec, 2c9). */
class LiveReconnectTest {
    @Test fun the_first_try_is_at_once_and_no_wait_is_longer_than_three_seconds() {
        assertEquals(listOf(0L, 500L, 1000L, 2000L, 3000L, 3000L), (1..6).map { LiveReconnect.delayMs(it) })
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

    @Test fun the_stations_own_address_only_when_the_server_stays_away_and_the_phone_is_on_a_network() {
        assertFalse(LiveReconnect.ownAddress(3, 1_500, true)); assertFalse(LiveReconnect.ownAddress(9, 60_000, false)); assertTrue(LiveReconnect.ownAddress(4, 4_500, true))
    }

    @Test fun the_server_is_told_how_far_the_station_was_heard() {
        val u = "http://h/api/radio/live/ab-1?p=k"
        assertEquals("$u&r=c&at=12.35&of=a", com.ipodemu.library.LiveRadio.streamFrom(u, 12_350, "c", "a")); assertEquals("$u&r=c", com.ipodemu.library.LiveRadio.streamFrom(u, 0, "c", "a"))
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

    @Test fun the_count_starts_over_once_sound_comes_back() {
        val r = LiveReconnect()
        assertEquals(0L, r.failed()); assertEquals(500L, r.failed()); assertEquals(1000L, r.failed())
        r.playing()
        assertEquals(0L, r.failed())
    }
}
