package com.ipodemu.player

import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.test.core.app.ActivityScenario
import com.ipodemu.App
import com.ipodemu.library.LiveRadio
import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import com.ipodemu.ui.MainActivity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** 1y0: your song over a station's adverts says it is an ad break and what it goes back to, in the Classic look as well as the Modern one. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w411dp-h914dp-xxhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class AdBreakShownTest {
    @get:Rule(order = 0) val news = StateNews()
    @get:Rule(order = 1) val rule = createEmptyComposeRule()
    private val app get() = RuntimeEnvironment.getApplication() as App
    private val nav get() = FitHooks.nav!!
    private val song = Track(path = "jellyfin:item/s1", title = "Harbour Song", artist = "Band", album = "Album", albumArtist = "Band", genre = "Rock", trackNo = 1, discNo = 1,
        durationMs = 180_000, year = 2003, isMusic = true, artKey = null, mtime = 1, size = 1, source = TrackSource.JELLYFIN)
    private val station = LiveRadio.asTrack(LiveRadio.Station("lab-one", "LAB DANCE UK", "http://127.0.0.1:9/live", "", listOf("dance"), "UK", "GB", "english", "MP3", 128, 900))

    private fun field(o: Any, name: String) = o.javaClass.getDeclaredField(name).apply { isAccessible = true }
    private fun settle(ms: Long = 1500) { rule.mainClock.advanceTimeBy(ms); rule.waitForIdle() }
    private fun seen(text: String) = rule.onAllNodesWithText(text, substring = true).fetchSemanticsNodes().isNotEmpty()

    private fun inBreak(body: () -> Unit) {
        app.prefs.welcomed = true; app.prefs.adminGuided = true; app.prefs.miniSwipeHinted = true; app.ui.setLogin("guest"); app.ui.changeTheme(1)
        org.robolectric.Shadows.shadowOf(app).grantPermissions(android.Manifest.permission.POST_NOTIFICATIONS)
        try {
            ActivityScenario.launch(MainActivity::class.java).use {
                rule.runOnUiThread {
                    app.library.fitShow(listOf(song)); app.player.play(listOf(song), 0); app.player.pause()
                    val ab = field(app.player, "adBreak").get(app.player)!!
                    field(ab, "back").set(ab, station); field(app.player, "adBreakGen").setInt(app.player, app.player.queueGen)
                    nav.stack.clear(); nav.stack.add(Screen.Home)
                }
                assertEquals(station.path, app.player.breakOn?.path)
                body()
            }
        } finally { app.ui.changeTheme(0) }
    }

    @Test fun now_playing_says_it_is_an_ad_break() = inBreak {
        rule.runOnUiThread { nav.nowPlaying = true }; settle()
        assertTrue(seen("Harbour Song")); assertTrue(seen("Ad break · "))
    }

    @Test fun the_queue_page_says_what_it_goes_back_to() = inBreak {
        rule.runOnUiThread { nav.nowPlaying = true; nav.openQueueFromPlayer() }; settle()
        assertTrue(seen("Your song during the adverts")); assertTrue(seen("Then back to")); assertTrue(seen("LAB DANCE UK"))
        assertFalse(seen("The queue is empty"))
    }
}
