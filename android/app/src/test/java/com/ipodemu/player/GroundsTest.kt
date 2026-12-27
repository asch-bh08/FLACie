package com.ipodemu.player

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import com.ipodemu.App
import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import com.ipodemu.ui.MainActivity
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** A ground that lies under another one isn't painted (Grounds.kt, 4l1), and nobody can see it: the real app, drawn both ways, pixel for pixel. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w411dp-h914dp-420dpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class GroundsTest {
    @get:Rule val screen = BareScreen()
    @get:Rule val rule = createEmptyComposeRule()
    private var was = true
    @Before fun on() { was = Tweaks.motion; Tweaks.motion = true }
    @After fun off() { Tweaks.motion = was; Grounds.sparing = true }

    @Test fun whatIsLeftOpenIsWhatTheHoleLeaves() {
        assertEquals("no hole: all of it", listOf(Rect(0f, 0f, 100f, 200f)), Grounds.open(100f, 200f, null))
        assertEquals("all under another: nothing", emptyList<Rect>(), Grounds.open(100f, 200f, Rect(0f, 0f, 100f, 200f)))
        assertEquals("the status bar and the gesture bar", listOf(Rect(0f, 0f, 100f, 20f), Rect(0f, 190f, 100f, 200f)), Grounds.open(100f, 200f, Rect(0f, 20f, 100f, 190f)))
        val hole = Rect(10.4f, 20.4f, 89.6f, 180.6f); val left = Grounds.open(100f, 200f, hole)
        assertEquals("never less than what is open", 100 * 200 - 78 * 159, left.sumOf { (it.width * it.height).toInt() })
        for (a in left) for (b in left) assertTrue("no pixel twice", a === b || !a.overlaps(b))
        assertEquals("a hole off the screen hides nothing", listOf(Rect(0f, 0f, 100f, 200f)), Grounds.open(100f, 200f, Rect(100f, 0f, 200f, 200f)))
    }

    /** The screen as it stands: the first picture after the switch is thrown is drawn twice over (both its grounds counted twice, 27 Dec), so the second one counts. */
    private fun picture(act: android.app.Activity, sparing: Boolean): Pair<IntArray, Double> {
        val v = act.window.decorView; val b = Bitmap.createBitmap(v.width, v.height, Bitmap.Config.ARGB_8888)
        rule.runOnUiThread { Grounds.sparing = sparing; v.draw(Canvas(b)); Grounds.painted = 0; v.invalidate(); v.draw(Canvas(b)); Grounds.sparing = true }
        return IntArray(b.width * b.height).also { b.getPixels(it, 0, b.width, 0, 0, b.width, b.height) } to Grounds.painted.toDouble() / (v.width * v.height)
    }

    /** Draws the screen both ways and says how many screens of ground each painted. */
    private fun both(act: android.app.Activity, what: String): Pair<Double, Double> {
        val (a, before) = picture(act, false); val (b, after) = picture(act, true)
        val off = a.indices.count { a[it] != b[it] }
        assertEquals("$what: pixels that differ", 0, off)
        return before to after
    }

    @Test fun theSamePixelsWithLessPainted() {
        val app = RuntimeEnvironment.getApplication() as App
        app.prefs.welcomed = true; app.prefs.adminGuided = true; app.prefs.miniSwipeHinted = true; app.ui.setLogin("account")
        org.robolectric.Shadows.shadowOf(app).grantPermissions(android.Manifest.permission.POST_NOTIFICATIONS)
        val px = IntArray(576) { 0xFFC81E1E.toInt() }; CoverColourMemo.shared.remember("ground", SleeveColours.extract(px), SleeveColours.palette(px))
        val songs = (0 until 30).map { i -> Track(path = "jellyfin:item/ground$i", title = "Song $i", artist = "Artist", album = "Album", albumArtist = "Artist", genre = "House", trackNo = i + 1,
            discNo = 1, durationMs = 180_000L, year = 2010, isMusic = true, artKey = "ground", mtime = 1_700_000_000_000L - i, size = 1_000_000L, source = TrackSource.JELLYFIN) }
        val ctrl = Robolectric.buildActivity(MainActivity::class.java).setup(); val act = ctrl.get()
        fun frames(n: Int) = repeat(n) { org.robolectric.Shadows.shadowOf(android.os.Looper.getMainLooper()).idle(); rule.mainClock.advanceTimeByFrame() }
        try {
            rule.mainClock.autoAdvance = false
            rule.runOnUiThread { app.library.fitShow(songs); app.player.play(songs, 0); app.player.pause() }
            frames(120)
            val nav = FitHooks.nav!!; val says = StringBuilder()
            fun rests(what: String, most: Double) {
                frames(150); val (before, after) = both(act, what)
                says.append("%s: %.2f screens of ground, now %.2f\n".format(java.util.Locale.ROOT, what, before, after))
                assertTrue("$what paints its ground about once: $after (was $before)", after <= most && after < before - .5)
            }
            // the one ground, and once more the strips it leaves open round it (the bars' places, as high as the machine's letters make them: 1.34 on Linux, 27 Dec); a second whole ground would be 2
            rests("Home", 1.5)
            for ((what, s) in listOf("Songs" to Screen.Lib(LibKind.SONGS), "an album" to Screen.Detail(DetailKind.ALBUM, songs[0].albumKey), "Settings" to Screen.Settings)) {
                rule.runOnUiThread { nav.push(s) }
                repeat(12) { n -> frames(2); both(act, "$what on its way in, $n") }
                rests(what, 1.5)
                rule.runOnUiThread { nav.pop() }
                repeat(6) { n -> frames(2); both(act, "back from $what, $n") }
                frames(60)
            }
            rule.runOnUiThread { nav.selectTab(Tab.entries.first { it != Tab.HOME && it.root != null }) }
            repeat(20) { n -> frames(2); both(act, "from tab to tab, $n") }
            rests("another tab", 1.5)
            rule.runOnUiThread { nav.nowPlaying = true }
            repeat(15) { n -> frames(3); both(act, "Now Playing opening, $n") }
            frames(60); both(act, "Now Playing")
            assertTrue("open and still, it hides all that is under it", nav.grounds.playerCovers)
            rule.runOnUiThread { nav.npPulling = true; nav.npPull = .2f }
            frames(2); assertTrue("pulled down, the page behind is back", !nav.grounds.playerCovers); both(act, "Now Playing pulled")
            rule.runOnUiThread { nav.npPull = 0f; nav.npPulling = false }; frames(5)
            rule.runOnUiThread { nav.nowPlaying = false }; frames(1)   // (the player hears of it in the next frame, before that frame is drawn)
            assertTrue("closing, too", !nav.grounds.playerCovers)
            repeat(15) { n -> frames(3); both(act, "Now Playing closing, $n") }
            java.io.File("build/grounds.txt").writeText(says.toString())
        } finally { ctrl.pause().stop().destroy() }
    }
}
