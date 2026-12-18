package com.ipodemu.playback

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** 2c4 (owner, 17 Dec: "start playing it in a private session"): plays stay out of the history until it is turned off, or six hours pass. */
class PrivateSessionTest {
    @Test fun on_for_six_hours_then_off_by_itself() {
        val now = 1_000_000L
        val until = PrivateSession.until(true, now)
        assertEquals(now + 6 * 3_600_000L, until)
        assertTrue(PrivateSession.on(until, now + 1))
        assertFalse(PrivateSession.on(until, until + 1))
        assertEquals(0L, PrivateSession.until(false, now))
        assertFalse(PrivateSession.on(0L, now))
    }

    @Test fun only_plays_are_kept_out() {
        assertTrue(PrivateSession.keepsOut(com.ipodemu.library.ListenKind.PLAY))
        assertFalse(PrivateSession.keepsOut(com.ipodemu.library.ListenKind.HEART))
    }
}
