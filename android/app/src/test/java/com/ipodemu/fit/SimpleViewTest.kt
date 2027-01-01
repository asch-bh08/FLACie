package com.ipodemu.fit

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipe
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
            // the first song's words, as if they had been looked up before
            java.io.File(app.filesDir, "lyrics").mkdirs()
            val key = com.ipodemu.library.LyricsProvider.Companion.let { c -> c.javaClass.declaredMethods.first { it.name == "cacheKey" }.apply { isAccessible = true }.invoke(c, songs[0]) }
            @Suppress("UNCHECKED_CAST") (app.lyrics.javaClass.getDeclaredField("mem").apply { isAccessible = true }.get(app.lyrics) as HashMap<Any?, Any?>)[key] =
                com.ipodemu.library.Lyrics((1..40).map { com.ipodemu.library.LyricLine(-1, "Word line $it") }, false, "test")
            rule.runOnUiThread { app.library.fitShow(songs); app.player.play(songs, 0); app.player.pause() }
            frames(); rule.runOnUiThread { FitHooks.nav!!.nowPlaying = true }; frames(90)
            assertFalse("Full is the default", NpView.simple(app.prefs))
            assertTrue("the switch is on the full player", there("Simple view"))
            assertFalse("the Simple view's own buttons are not on it", there("Save the queue as a playlist"))

            press("Simple view")
            assertTrue("kept on the phone, as the next start reads it", Prefs(app).npSimple)
            for (one in listOf("Close Now Playing", "Previous", "Next", "More options", "Autoplay when the queue ends", "Save the queue as a playlist")) assertTrue("$one is on the Simple view", there(one))

            // 5b3: on a phone the view is one page: a finger on the songs moves the song above them too, and the last part's buttons are reached
            fun top(label: String) = rule.onAllNodes(hasContentDescription(label), useUnmergedTree = true).fetchSemanticsNodes().firstOrNull()?.boundsInRoot?.top
            val before = top("Previous")!!
            fun pull() { rule.onRoot().performTouchInput { swipe(Offset(centerX, height * .7f), Offset(centerX, height * .4f), 300) }; frames(90) }
            // from the song's own line too (1 Jan: it kept the finger, the page stood still and the song jumped to its middle); sideways it still seeks
            val line = rule.onAllNodes(hasContentDescription("Seek"), useUnmergedTree = true)[0].fetchSemanticsNode().boundsInRoot; val at = app.player.positionMs
            rule.onRoot().performTouchInput { swipe(line.center, line.center - Offset(0f, height * .3f), 300) }; frames(90)
            assertTrue("a finger on the song's line moves the page", (top("Previous") ?: -1f) < before - 100f); assertEquals("and leaves the song where it was", at, app.player.positionMs)
            rule.onRoot().performTouchInput { swipe(Offset(centerX, height * .3f), Offset(centerX, height * .85f), 300) }; frames(90)
            val back = rule.onAllNodes(hasContentDescription("Seek"), useUnmergedTree = true)[0].fetchSemanticsNode().boundsInRoot
            rule.onRoot().performTouchInput { swipe(back.centerLeft + Offset(20f, 0f), back.center, 300) }; frames(30)
            assertTrue("sideways it seeks: ${app.player.positionMs}", app.player.positionMs in 75_000L..105_000L)
            pull()
            assertTrue("the page goes up under a finger on the songs", (top("Previous") ?: -1f) < before - 100f)
            // the words leave the finger to the page: a pull that starts on them moves them up with everything else
            fun box(text: String) = rule.onAllNodes(hasText(text), useUnmergedTree = true).fetchSemanticsNodes().firstOrNull()?.boundsInRoot
            val h = rule.onRoot().fetchSemanticsNode().size.height
            var tries = 0; while (tries++ < 12 && (box("Show all lyrics")?.bottom ?: 9999f) > h * .8f) pull()
            val chip = box("Show all lyrics")!!.top
            rule.onRoot().performTouchInput { swipe(Offset(centerX, chip - 150f), Offset(centerX, chip - 150f - height * .2f), 300) }; frames(90)
            assertTrue("a finger on the lyrics moves the page", (box("Show all lyrics")?.top ?: -1f) < chip - h * .1f)
            assertEquals("only the words that fit, until asked", null, box("Word line 40"))
            rule.onAllNodes(hasText("Show all lyrics"))[0].performSemanticsAction(SemanticsActions.OnClick); frames()
            assertTrue("all the words are in the page", box("Word line 40") != null)
            rule.onAllNodes(hasText("Show less"))[0].performSemanticsAction(SemanticsActions.OnClick); frames()
            // and so do the graphs: every one of them stands in the page
            tries = 0; while (tries++ < 12 && (box("Landscape")?.bottom ?: 9999f) > h * .8f) pull()
            val graph = box("Landscape")!!.center
            rule.onRoot().performTouchInput { swipe(graph, graph - Offset(0f, height * .2f), 300) }; frames(90)
            assertTrue("a finger on the graphs moves the page", (box("Landscape")?.center?.y ?: -1f) < graph.y - h * .1f)
            tries = 0; while (tries++ < 6 && box("Bit rate") == null) pull()
            assertTrue("the last graph is in the page", box("Bit rate") != null)
            repeat(16) { pull() }
            assertTrue("the end of the page is reached", there("Settings") && there("Retro"))
            repeat(14) { rule.onRoot().performTouchInput { swipe(Offset(centerX, height * .4f), Offset(centerX, height * .7f), 300) }; frames(30) }

            press("Next")
            assertEquals("Song 1", app.player.current?.title); assertTrue("still the Simple view", there("Full view") && there("Save the queue as a playlist"))

            press("Full view")
            assertFalse(Prefs(app).npSimple); assertFalse("the full player is back", there("Save the queue as a playlist"))
        } finally { ctrl.pause().stop().destroy() }
    }
}
