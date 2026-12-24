package com.ipodemu.player

import com.ipodemu.App
import com.ipodemu.library.Invite
import com.ipodemu.library.LiveRadio
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.net.ServerSocket

/** 3s4 (24 Dec): what belongs to one account stays with it, and a song asked for twice is fetched once. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class SignOutLeavesNothingTest {
    private val app get() = RuntimeEnvironment.getApplication() as App

    @Test fun theNextAccountSeesNoneOfTheStarsOrInvites() {
        app.prefs.accountUserId = "one"
        SavedStations.toggle(app, LiveRadio.Station("s1", "s1", "http://radio.test/s1", "", emptyList(), "", "", "", "", 0, 0))
        app.ui.invite = Invite("i", "Dad", "jam", "j", "Dad's Jam", 0)
        app.invites.waiting = 2

        app.account.signOut()
        assertTrue(SavedStations.list.isEmpty())
        assertNull(app.ui.invite)
        assertEquals(0, app.invites.waiting)

        app.prefs.accountUserId = "two"
        runBlocking { SavedStations.load(app) }
        assertTrue(SavedStations.list.isEmpty())
        // the star not yet sent waits for the account that gave it
        assertTrue(app.getSharedPreferences("radio-waiting-two", 0).all.isEmpty())
        assertEquals(setOf("s1"), app.getSharedPreferences("radio-waiting-one", 0).all.keys)
    }

    @Test fun aSongAskedForTwiceBeforeTheServerAnswersIsOneDownload() {
        // FLACie Web takes the call and says nothing yet
        ServerSocket(0).use { server ->
            app.prefs.accountServer = "http://jf.test"; app.prefs.accountToken = "t"; app.prefs.accountUserId = "one"
            app.prefs.flacieWebUrl = "http://127.0.0.1:${server.localPort}"
            app.library.requestDownload("Artist", "Song", "Album")
            val first = app.library.runningDownloads.values.single().id
            app.library.requestDownload("Artist", "Song", "Album")
            assertEquals(first, app.library.runningDownloads.values.single().id)
        }
    }
}
