package com.ipodemu.library

import android.app.NotificationManager
import com.ipodemu.App
import com.ipodemu.ui.InviteLine
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** 3s4 (25 Dec): Join on an invite's notification after FLACie was closed did nothing: only the running app knew what the invite was for. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class InviteTapTest {
    @Test fun joinStillKnowsTheStationAndTheJamAfterARestart() {
        val app = RuntimeEnvironment.getApplication() as App
        val notes = shadowOf(app.getSystemService(NotificationManager::class.java))
        for (kind in listOf("station", "jam")) {
            val invite = Invite("i-$kind", "Dad", kind, "w-$kind", "Dad's $kind", 0)
            app.invites.notify(invite)
            val tapped = shadowOf(notes.allNotifications.single().actions[0].actionIntent).savedIntent
            assertEquals(InviteLine.JOIN, tapped.action)
            assertEquals(invite, InviteLine(app).of(tapped))   // a new line, as after a restart: it has heard of nothing
        }
    }
}
