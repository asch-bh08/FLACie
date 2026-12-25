package com.ipodemu.library

import android.os.Looper
import com.ipodemu.App
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** 3s4 (24 Dec): a button for a device that can't be reached: the device shows what it showed before, and the phone says so. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class UnreachableDeviceTest {
    @Test fun aPauseThatNeverArrivesIsTakenBackAndSaid() {
        val app = RuntimeEnvironment.getApplication() as App
        app.prefs.accountServer = "http://127.0.0.1:1"   // nothing listens there
        val pc = JellyfinConnect.Session("s1", "PC", "FLACie", "Dad", false, true, "a", "T", "A", 60_000, 240_000, false, emptyList(), 0)
        app.connect.fitShow(listOf(pc))
        val job = app.connect.command(pc, "PlayPause")
        val until = System.currentTimeMillis() + 30_000
        while (!job.isCompleted && System.currentTimeMillis() < until) { shadowOf(Looper.getMainLooper()).idle(); Thread.sleep(10) }
        assertEquals("Couldn't reach PC", app.ui.snack?.text)
        assertEquals(false, app.connect.sessions.single().paused)
    }

    @Test fun musicSentToADeviceThatCannotBeReachedStaysHereAndIsSaid() {
        val app = RuntimeEnvironment.getApplication() as App
        app.prefs.accountServer = "http://127.0.0.1:1"
        val song = Track("http://127.0.0.1:1/Audio/${"a".repeat(32)}/stream?static=true", "T", "A", "LP", "A", "", 1, 1, 240_000, 2020, true, null, 0, 0, TrackSource.JELLYFIN)
        app.library.fitShow(listOf(song)); app.player.play(listOf(song), 0); app.player.pause()
        val job = app.connect.sendTo(JellyfinConnect.Session("s1", "PC", "FLACie", "Dad", false, true, null, "", "", 0, 0, true, emptyList(), 0))
        val until = System.currentTimeMillis() + 30_000
        var said = false
        while (!said && System.currentTimeMillis() < until) { shadowOf(Looper.getMainLooper()).idle(); said = app.ui.snack?.text == "Couldn't reach PC. It's still playing here."; Thread.sleep(10) }
        assertEquals(true, said)
        job.cancel()
    }
}
