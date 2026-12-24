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
}
