package com.ipodemu.playback

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Live radio never cuts out (owner, 13 Dec: "the radio streams keep just cutting out"): the same station again, waiting 1, 2, 4, then 8 s. */
class LiveReconnectTest {
    @Test fun waits_grow_then_stay_at_eight_seconds_for_ever() {
        assertEquals(listOf(1000L, 2000L, 4000L, 8000L, 8000L, 8000L), (1..6).map { LiveReconnect.delayMs(it) })
        assertEquals(8000L, LiveReconnect.delayMs(500))
        assertEquals(1000L, LiveReconnect.delayMs(0))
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
        assertEquals(1000L, r.failed()); assertEquals(2000L, r.failed()); assertEquals(4000L, r.failed())
        r.playing()
        assertEquals(1000L, r.failed())
    }
}
