package com.ipodemu.fit

import androidx.compose.runtime.Composer
import androidx.compose.runtime.CompositionTracer
import androidx.compose.runtime.InternalComposeTracingApi
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipe
import androidx.test.core.app.ActivityScenario
import com.ipodemu.App
import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import com.ipodemu.player.DetailKind
import com.ipodemu.player.FitHooks
import com.ipodemu.player.LibKind
import com.ipodemu.player.Screen
import com.ipodemu.ui.MainActivity
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * How much of a page is built again when nothing on it changed, and while it is scrolled (3g0, 3g1): the real app in a plain unit test, every composable that
 * runs counted by Compose's own tracer. A count, not milliseconds, so it is the same on every machine.
 */
@OptIn(InternalComposeTracingApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w411dp-h915dp-xxhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class RedrawTest {
    @get:Rule val rule = createEmptyComposeRule()

    private class Counter : CompositionTracer {
        val runs = HashMap<String, Int>()
        @Volatile var on = false
        override fun isTraceInProgress() = on
        override fun traceEventStart(key: Int, dirty1: Int, dirty2: Int, info: String) { synchronized(runs) { runs.merge(info, 1, Int::plus) } }
        override fun traceEventEnd() {}
        fun ours() = runs.filterKeys { it.startsWith("com.ipodemu") }
        fun total() = ours().values.sum()
        /** How often the composable [name] itself ran. */
        fun of(name: String) = runs.entries.filter { it.key.substringBefore(" (").substringAfterLast('.') == name }.sumOf { it.value }
        fun top(n: Int) = ours().entries.sortedByDescending { it.value }.take(n).joinToString("\n") { "${it.value} ${it.key.removePrefix("com.ipodemu.")}" }
    }
    private val counter = Counter()
    private fun count(what: () -> Unit): Counter {
        counter.runs.clear(); counter.on = true
        try { what(); rule.mainClock.advanceTimeBy(600); rule.waitForIdle() } finally { counter.on = false }
        return counter
    }

    @Test fun aPageIsNotBuiltAgainForNothing() {
        val app = RuntimeEnvironment.getApplication() as App
        app.prefs.welcomed = true; app.prefs.adminGuided = true; app.prefs.miniSwipeHinted = true; app.prefs.spinKnown = true
        app.ui.setLogin("account")
        org.robolectric.Shadows.shadowOf(app).grantPermissions(android.Manifest.permission.POST_NOTIFICATIONS)
        val songs = library()
        val lists = (1..4).map { k -> app.userData.createPlaylist("List $k").also { l -> songs.drop(k * 11).take(60).forEach { app.userData.addToPlaylist(l.id, it.path) } } }
        Composer.setTracer(counter)   // (there is no way to take it off again: it is asleep unless [count] is running)
        ActivityScenario.launch(MainActivity::class.java).use {
            rule.runOnUiThread { app.library.fitShow(songs); app.player.play(songs, 0); app.player.pause() }
            rule.waitForIdle()
            val pages = listOf("home" to Screen.Home, "library" to Screen.Library, "songs" to Screen.Lib(LibKind.SONGS), "albums" to Screen.Lib(LibKind.ALBUMS),
                "album" to Screen.Detail(DetailKind.ALBUM, songs[0].albumKey), "playlist" to Screen.Detail(DetailKind.USER, lists[0].id), "search" to Screen.Search)
            val fire = app.player.javaClass.getDeclaredMethod("fire").apply { isAccessible = true }
            val wrong = ArrayList<String>()
            for ((name, screen) in pages) {
                rule.runOnUiThread { val nav = FitHooks.nav!!; nav.stack.clear(); nav.stack.add(Screen.Home); if (screen != Screen.Home) nav.stack.add(screen) }
                rule.mainClock.advanceTimeBy(6000); rule.waitForIdle()
                val quiet = count { }.total(); println("redraw $name still: $quiet")
                val told = count { rule.runOnUiThread { fire.invoke(app.player) } }
                val toldAll = told.total()
                println("redraw $name, the player says nothing new: $toldAll\n${told.top(12)}")
                // the player reports every step it takes (a buffer filling, a word about the queue), also in the middle of a scroll: the page has nothing new to show (was 190 to 338)
                if (quiet > 0) wrong += "$name is built again while nothing happens: $quiet"
                if (toldAll > 12) wrong += "$name is built again when the player says nothing new: $toldAll composables"
                val other = count { rule.runOnUiThread { app.player.toggle() } }
                println("redraw $name, play pressed: ${other.total()}\n${other.top(16)}")
                rule.runOnUiThread { app.player.pause() }; rule.mainClock.advanceTimeBy(1000); rule.waitForIdle()
                val scrolled = count { repeat(4) { rule.onAllNodes(isRoot()).onFirst().performTouchInput { swipe(Offset(width - 30f, height * .75f), Offset(width - 30f, height * .35f), 200) }; rule.mainClock.advanceTimeBy(800); rule.waitForIdle() } }
                println("redraw $name, scrolled: ${scrolled.total()}\n${scrolled.top(30)}")
            }
            assertTrue(wrong.joinToString("\n"), wrong.isEmpty())
        }
    }

    /** 600 songs on 50 albums by 25 artists. */
    private fun library(): List<Track> {
        val now = System.currentTimeMillis()
        return (0 until 600).map { i ->
            val al = i / 12; val ar = "Artist ${al % 25}"
            Track(path = "jellyfin:item/redraw$i", title = "Song $i", artist = ar, album = "Album $al", albumArtist = ar, genre = listOf("Rock", "Jazz", "Pop")[al % 3], trackNo = i % 12 + 1, discNo = 1,
                durationMs = 180_000L + i * 1000L, year = 1990 + al % 30, isMusic = true, artKey = null, mtime = now - i * 60_000L, size = 30_000_000L, source = TrackSource.JELLYFIN)
        }
    }
}
