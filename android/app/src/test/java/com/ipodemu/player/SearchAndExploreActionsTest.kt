package com.ipodemu.player

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.test.core.app.ActivityScenario
import com.ipodemu.App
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

/** 3v2: what is done on Search and Explore, in the real app with a made-up library. As a guest, so nothing is asked of any server. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w411dp-h914dp-xxhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class SearchAndExploreActionsTest {
    @get:Rule(order = 0) val news = StateNews()
    @get:Rule(order = 1) val rule = createEmptyComposeRule()
    private val app get() = RuntimeEnvironment.getApplication() as App
    private val nav get() = FitHooks.nav!!
    private val songs = (0 until 30).map { i ->
        Track(path = "jellyfin:item/s$i", title = "Harbour $i", artist = "Band ${i % 3}", album = "Harbour Album ${i % 3}", albumArtist = "Band ${i % 3}", genre = "Rock", trackNo = i, discNo = 1,
            durationMs = 180_000, year = 2003, isMusic = true, artKey = null, mtime = 1000L - i, size = 1, source = TrackSource.JELLYFIN)
    }

    private fun inApp(screen: Screen, body: (MainActivity) -> Unit) {
        app.prefs.welcomed = true; app.prefs.adminGuided = true; app.prefs.miniSwipeHinted = true; app.ui.setLogin("guest"); app.ui.searchQuery = ""
        org.robolectric.Shadows.shadowOf(app).grantPermissions(android.Manifest.permission.POST_NOTIFICATIONS)
        ActivityScenario.launch(MainActivity::class.java).use { sc ->
            rule.runOnUiThread { app.library.fitShow(songs); app.player.play(songs, 0); app.player.pause(); nav.stack.clear(); nav.stack.add(Screen.Home); nav.stack.add(screen) }
            settle()
            var a: MainActivity? = null; sc.onActivity { a = it }
            body(a!!)
        }
    }
    private fun settle(ms: Long = 1500) { rule.mainClock.advanceTimeBy(ms); rule.waitForIdle() }
    private fun seen(text: String) = rule.onAllNodesWithText(text).fetchSemanticsNodes().isNotEmpty()
    private fun type(q: String) { rule.runOnUiThread { app.ui.searchQuery = q }; rule.waitUntil(10_000) { rule.mainClock.advanceTimeBy(200); seen("See all songs") || seen("Harbour 1") } }

    @Test fun back_closes_now_playing_over_search_before_the_page_under_it() = inApp(Screen.Search) { a ->
        rule.runOnUiThread { nav.nowPlaying = true }; settle()
        rule.runOnUiThread { a.onBackPressedDispatcher.onBackPressed() }; settle()
        assertFalse(nav.nowPlaying); assertEquals(Screen.Search, nav.top)
    }

    @Test fun back_closes_a_pop_up_before_the_ticks_under_it() = inApp(Screen.Search) { a ->
        type("harbour")
        rule.onAllNodesWithText("Select").onFirst().performClick(); settle()
        assertTrue(seen("Tap songs to tick them"))
        rule.runOnUiThread { nav.sheet = SheetSpec("Over it", null, listOf(SheetItem("One", Glyph.LIST) { })) }; settle()
        rule.runOnUiThread { a.onBackPressedDispatcher.onBackPressed() }; settle()
        assertEquals(null, nav.sheet); assertTrue(seen("Tap songs to tick them"))
        rule.runOnUiThread { a.onBackPressedDispatcher.onBackPressed() }; settle()
        assertFalse(seen("Tap songs to tick them")); assertEquals(Screen.Search, nav.top)
    }

    @Test fun nothing_matches_is_not_said_before_the_search_has_answered() = inApp(Screen.Search) { _ ->
        rule.mainClock.autoAdvance = false
        rule.runOnUiThread { app.ui.searchQuery = "harbour" }
        repeat(4) { rule.mainClock.advanceTimeByFrame(); assertFalse("said at frame $it", seen("Nothing in your library matches “harbour”.")) }
        rule.mainClock.autoAdvance = true
        rule.runOnUiThread { app.ui.searchQuery = "zzqqxx" }
        rule.waitUntil(10_000) { rule.mainClock.advanceTimeBy(200); seen("Nothing in your library matches “zzqqxx”.") }
    }

    @Test fun the_filter_is_still_on_after_a_page_opened_from_the_results() = inApp(Screen.Search) { a ->
        type("harbour")
        rule.onAllNodesWithText("See all songs").onFirst().performClick(); settle()
        assertFalse(seen("See all songs"))
        rule.runOnUiThread { nav.push(Screen.Detail(DetailKind.ARTIST, "Band 1")) }; settle()
        rule.runOnUiThread { a.onBackPressedDispatcher.onBackPressed() }; settle()
        assertEquals(Screen.Search, nav.top)
        assertFalse(seen("See all songs")); assertTrue(seen("Harbour 1"))
    }

    @Test fun clear_filters_brings_the_songs_back_when_only_words_were_typed() = inApp(Screen.Library) { _ ->
        rule.onAllNodesWithText("Search songs").onFirst().assertIsDisplayed()
        rule.onAllNodes(androidx.compose.ui.test.hasSetTextAction()).onFirst().let { n -> n.performClick(); n.performTextInput("zzqqxx") }
        rule.waitUntil(10_000) { rule.mainClock.advanceTimeBy(200); seen("Clear filters") }
        rule.onAllNodesWithText("Clear filters").onFirst().performClick()
        rule.waitUntil(10_000) { rule.mainClock.advanceTimeBy(200); seen("Harbour 0") }
    }
}
