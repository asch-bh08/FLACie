package com.ipodemu.fit

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.performSemanticsAction
import com.ipodemu.App
import com.ipodemu.Prefs
import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import com.ipodemu.player.BareScreen
import com.ipodemu.player.FitHooks
import com.ipodemu.player.NpView
import com.ipodemu.ui.MainActivity
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** 4u9: the Simple / Full switch of Now Playing in the real app: Full until asked, one press changes it both ways, it is kept, and the Simple view's buttons play. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w411dp-h914dp-420dpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class SimpleViewTest {
    @get:Rule val screen = BareScreen()
    @get:Rule val rule = createEmptyComposeRule()
    private val app get() = RuntimeEnvironment.getApplication() as App
    @After fun full() = NpView.set(app.prefs, false)

    private fun there(label: String) = rule.onAllNodes(hasContentDescription(label), useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty()
    private fun frames(n: Int = 60) { repeat(n) { rule.mainClock.advanceTimeByFrame() }; org.robolectric.Shadows.shadowOf(android.os.Looper.getMainLooper()).idle(); rule.mainClock.advanceTimeByFrame() }
    private fun press(label: String) { rule.onAllNodes(hasContentDescription(label), useUnmergedTree = true)[0].performSemanticsAction(SemanticsActions.OnClick); frames() }

    @Test fun theSwitchWorksBothWaysAndIsKept() {
        app.prefs.welcomed = true; app.prefs.adminGuided = true; app.prefs.miniSwipeHinted = true; app.ui.setLogin("account")
        org.robolectric.Shadows.shadowOf(app).grantPermissions(android.Manifest.permission.POST_NOTIFICATIONS)
        val songs = (0 until 12).map { i -> Track(path = "jellyfin:item/simple$i", title = "Song $i", artist = "Artist", album = "Album", albumArtist = "Artist", genre = "House", trackNo = i + 1,
            discNo = 1, durationMs = 180_000L, year = 2010, isMusic = true, artKey = "simple", mtime = 1_700_000_000_000L - i, size = 1_000_000L, source = TrackSource.JELLYFIN) }
        val ctrl = Robolectric.buildActivity(MainActivity::class.java).setup()
        try {
            rule.mainClock.autoAdvance = false
            rule.runOnUiThread { app.library.fitShow(songs); app.player.play(songs, 0); app.player.pause() }
            frames(); rule.runOnUiThread { FitHooks.nav!!.nowPlaying = true }; frames(90)
            assertFalse("Full is the default", NpView.simple(app.prefs))
            assertTrue("the switch is on the full player", there("Simple view"))
            assertFalse("the Simple view's own buttons are not on it", there("Save the queue as a playlist"))

            press("Simple view")
            assertTrue("kept on the phone, as the next start reads it", Prefs(app).npSimple)
            for (one in listOf("Close Now Playing", "Previous", "Next", "More options", "Autoplay when the queue ends", "Save the queue as a playlist")) assertTrue("$one is on the Simple view", there(one))

            press("Next")
            assertEquals("Song 1", app.player.current?.title); assertTrue("still the Simple view", there("Full view") && there("Save the queue as a playlist"))

            press("Full view")
            assertFalse(Prefs(app).npSimple); assertFalse("the full player is back", there("Save the queue as a playlist"))
        } finally { ctrl.pause().stop().destroy() }
    }
}
