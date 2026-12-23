package com.ipodemu.fit

import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeLeft
import androidx.test.core.app.ActivityScenario
import com.ipodemu.App
import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import com.ipodemu.player.FitHooks
import com.ipodemu.player.VizCover
import com.ipodemu.player.infoGraphs
import com.ipodemu.ui.MainActivity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * 4d6 (23 Dec) on the real player: the breathing cover's switch is whole over the wall of visualisers at the smallest phone, with big text, on its side and
 * in a wide window; every visualiser opens with it on and with it off; and switched off it is still off when the app is opened again.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class VizSwitchTest {
    @get:Rule val rule = createEmptyComposeRule()

    @Test fun small() = walk("w320dp-h640dp-xhdpi")
    @Test fun smallBigText() = walk("w320dp-h640dp-xhdpi", 1.3f)
    @Test fun s22BigText() = walk("w360dp-h780dp-xxhdpi", 1.3f)
    @Test fun side() = walk("w780dp-h360dp-land-xxhdpi")
    @Test fun foldOpen() = walk("w750dp-h832dp-xxhdpi")
    @Test fun tabletBigText() = walk("w1280dp-h800dp-land-xhdpi", 1.3f)

    private val graphs = infoGraphs(0, 2)

    private fun walk(qualifiers: String, font: Float = 1f) {
        RuntimeEnvironment.setQualifiers(qualifiers)
        if (font != 1f) RuntimeEnvironment.setFontScale(font)
        val app = RuntimeEnvironment.getApplication() as App
        app.prefs.welcomed = true; app.prefs.adminGuided = true; app.prefs.miniSwipeHinted = true; app.prefs.playerTips = 3
        app.prefs.npPage = "viz"
        app.ui.setLogin("account")
        org.robolectric.Shadows.shadowOf(app).grantPermissions(android.Manifest.permission.POST_NOTIFICATIONS)
        val songs = listOf(Track(path = "jellyfin:item/viz", title = "Feel The Heat Of The Night 2003 (2003 Radio Cut)", artist = "Masterboy", album = "x", albumArtist = "Masterboy",
            genre = "Eurodance", trackNo = 1, discNo = 1, durationMs = 200_000L, year = 2003, isMusic = true, artKey = null, mtime = 1L, size = 1L, source = TrackSource.JELLYFIN))
        try {
            VizCover.set(app.prefs, true)
            open(app, songs) {
                whole("on")
                every("with the cover")
                rule.onNode(switch("on")).performClick(); settle()
                whole("off")
                every("without the cover")
            }
            open(app, songs) { whole("off"); assertEquals("kept in the settings", false, app.prefs.vizCover) }   // the app opened again
        } finally { VizCover.set(app.prefs, true) }
    }

    private fun open(app: App, songs: List<Track>, body: () -> Unit) = ActivityScenario.launch(MainActivity::class.java).use {
        rule.runOnUiThread { app.library.fitShow(songs); app.player.play(songs, 0); app.player.pause() }
        rule.waitForIdle()
        rule.runOnUiThread { FitHooks.nav?.nowPlaying = true }
        settle()
        body()
    }

    private fun settle() { rule.mainClock.advanceTimeBy(1500); rule.waitForIdle() }
    private fun switch(state: String) = hasContentDescription("Breathing cover, $state")

    private fun whole(state: String) {
        val d = (RuntimeEnvironment.getApplication() as App).resources.displayMetrics
        val n: SemanticsNode = rule.onNode(switch(state)).fetchSemanticsNode()
        val b = n.boundsInRoot
        assertTrue("the switch is whole: $b of ${n.size}, screen ${d.widthPixels} x ${d.heightPixels}",
            b.width >= n.size.width - 2f && b.height >= n.size.height - 2f && b.left >= 0f && b.right <= d.widthPixels && b.bottom <= d.heightPixels)
        // its name and line under it are not cut either
        val c = PhoneFit.Ctx("wall", d.density, d.widthPixels.toFloat(), d.heightPixels.toFloat())
        val cut = PhoneFit.check(listOf(rule.onNode(switch(state), useUnmergedTree = true).fetchSemanticsNode()), c)
        assertEquals("the switch at $state", emptyList<String>(), cut)
    }

    /** The first tile, then a swipe on to every other one, round to the first; Back to the wall. */
    private fun every(how: String) {
        rule.onNode(hasContentDescription(graphs[0].second)).performClick(); settle()
        for (i in 0..graphs.size) {
            val title = graphs[i % graphs.size].second
            val page = rule.onAllNodes(hasContentDescription("$title. ", substring = true))
            assertEquals("$title opens $how", 1, page.fetchSemanticsNodes().size)
            if (i < graphs.size) { page[0].performTouchInput { swipeLeft() }; settle() }
        }
        rule.onNode(hasContentDescription("${graphs[0].second}. ", substring = true)).performClick(); settle()
        assertTrue("back on the wall", rule.onAllNodes(isRoot()).fetchSemanticsNodes().isNotEmpty() && rule.onAllNodes(hasContentDescription("Breathing cover, ", substring = true)).fetchSemanticsNodes().size == 1)
    }
}
