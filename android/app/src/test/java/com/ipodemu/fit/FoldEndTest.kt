package com.ipodemu.fit

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import com.ipodemu.App
import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import com.ipodemu.player.BareScreen
import com.ipodemu.player.DetailKind
import com.ipodemu.player.FitHooks
import com.ipodemu.player.FoldMath
import com.ipodemu.player.Screen
import com.ipodemu.ui.MainActivity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** The end of a short list is a whole header or the whole bar, never half a fold (1 Jan; the web's test in 4x6-list-page.spec.ts): the real album page, with every
 *  number of songs from one that fits the screen to one that scrolls far. One dp is one pixel here, so a fold (at least 256) is read straight off the list's scroll. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w390dp-h844dp-mdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class FoldEndTest {
    @get:Rule val screen = BareScreen()
    @get:Rule val rule = createEmptyComposeRule()
    private val app get() = RuntimeEnvironment.getApplication() as App

    private fun frames(n: Int = 40) { repeat(n) { rule.mainClock.advanceTimeByFrame() }; org.robolectric.Shadows.shadowOf(android.os.Looper.getMainLooper()).idle(); rule.mainClock.advanceTimeByFrame() }

    /** The page's own list: what scrolls up and down and is the tallest. */
    private fun list(): SemanticsNode = rule.onAllNodes(isRoot(), useUnmergedTree = true).fetchSemanticsNodes().flatMap { PhoneFit.all(it) }
        .filter { it.config.getOrNull(SemanticsProperties.VerticalScrollAxisRange) != null && it.config.getOrNull(SemanticsActions.ScrollBy) != null }.maxBy { it.size.height }
    private fun at() = list().config[SemanticsProperties.VerticalScrollAxisRange].value()
    private fun scroll(by: Float) { val l = list(); rule.runOnUiThread { l.config[SemanticsActions.ScrollBy].action?.invoke(0f, by) }; frames() }

    @Test fun theEndOfAShortListIsNeverHalfAFold() {
        app.prefs.welcomed = true; app.prefs.adminGuided = true; app.prefs.miniSwipeHinted = true; app.ui.setLogin("account")
        org.robolectric.Shadows.shadowOf(app).grantPermissions(android.Manifest.permission.POST_NOTIFICATIONS)
        val sizes = 1..16
        val songs = sizes.flatMap { n -> (1..n).map { i -> Track(path = "jellyfin:item/fold$n-$i", title = "Song $i", artist = "Artist", album = "Album $n", albumArtist = "Artist", genre = "House", trackNo = i,
            discNo = 1, durationMs = 180_000L, year = 2010, isMusic = true, artKey = null, mtime = 1_700_000_000_000L - i, size = 1_000_000L, source = TrackSource.JELLYFIN) } }
        val dist = FoldMath.header(390f) - FoldMath.BAR
        val ctrl = Robolectric.buildActivity(MainActivity::class.java).setup()
        try {
            rule.mainClock.autoAdvance = false
            rule.runOnUiThread { app.library.fitShow(songs); app.player.play(songs, 0); app.player.pause() }
            frames()
            val ends = sizes.map { n ->
                rule.runOnUiThread { val nav = FitHooks.nav!!; nav.stack.clear(); nav.stack.add(Screen.Home); nav.stack.add(Screen.Detail(DetailKind.ALBUM, songs.first { it.album == "Album $n" }.albumKey)) }
                frames(90)
                assertEquals("the page opens at its top, $n songs", 0f, at(), 0f)
                repeat(4) { scroll(700f) }
                val end = at()
                repeat(4) { scroll(-700f) }
                assertEquals("and goes back to it, $n songs", 0f, at(), 0f)
                n to end
            }
            println("fold ends: $ends")
            assertTrue("some of these lists scroll: $ends", ends.any { it.second > 0f })
            assertTrue("and the shortest stands still: $ends", ends.first().second == 0f)
            assertEquals("half folded at the end (songs to pixels; a whole fold is $dist)", emptyList<Pair<Int, Float>>(), ends.filter { it.second > 0f && it.second < dist })
        } finally { ctrl.pause().stop().destroy() }
    }
}
