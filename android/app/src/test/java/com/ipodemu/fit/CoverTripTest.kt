package com.ipodemu.fit

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithTag
import com.ipodemu.App
import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import com.ipodemu.player.BareScreen
import com.ipodemu.player.FitHooks
import com.ipodemu.player.NpReveal
import com.ipodemu.player.Tweaks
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
import java.io.File

/** The mini player's cover flies into Now Playing's big one and back (CoverTrip), in the real app: where it is on the way, and that nothing is left of it at rest. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w411dp-h914dp-420dpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class CoverTripTest {
    @get:Rule val screen = BareScreen()
    @get:Rule val rule = createEmptyComposeRule()
    private var was = true
    private val said = ArrayList<String>()
    @Before fun on() { was = Tweaks.motion; Tweaks.motion = true }
    @After fun off() { Tweaks.motion = was }

    private fun flying(): Rect? = rule.onAllNodesWithTag("flying cover", useUnmergedTree = true).fetchSemanticsNodes().firstOrNull()
        ?.takeIf { FitHooks.nav!!.trip.flying() }?.boundsInRoot

    @Test fun itFliesUpAndBackAndIsGoneAtRest() {
        val app = RuntimeEnvironment.getApplication() as App
        app.prefs.welcomed = true; app.prefs.adminGuided = true; app.prefs.miniSwipeHinted = true; app.ui.setLogin("account")
        org.robolectric.Shadows.shadowOf(app).grantPermissions(android.Manifest.permission.POST_NOTIFICATIONS)
        val songs = (0 until 12).map { i -> Track(path = "jellyfin:item/trip$i", title = "Song $i", artist = "Artist", album = "Album", albumArtist = "Artist", genre = "House", trackNo = i + 1,
            discNo = 1, durationMs = 180_000L, year = 2010, isMusic = true, artKey = "trip", mtime = 1_700_000_000_000L - i, size = 1_000_000L, source = TrackSource.JELLYFIN) }
        val ctrl = Robolectric.buildActivity(MainActivity::class.java).setup()
        try {
            // moved by hand from here: the ring round the artist playing turns for ever, so this page never comes to rest by itself
            rule.mainClock.autoAdvance = false
            rule.runOnUiThread { app.library.fitShow(songs); app.player.play(songs, 0); app.player.pause() }
            val nav = FitHooks.nav!!
            repeat(200) { if (nav.trip.small == null) { org.robolectric.Shadows.shadowOf(android.os.Looper.getMainLooper()).idle(); rule.mainClock.advanceTimeByFrame(); Thread.sleep(10) } }
            repeat(60) { rule.mainClock.advanceTimeByFrame() }
            assertTrue("the bar with its cover is there: ${nav.trip.says()}", rule.onAllNodesWithContentDescription("Open Now Playing", substring = true).fetchSemanticsNodes().isNotEmpty() && nav.trip.small != null)
            assertEquals("nothing flies at rest", null, flying())
            var writes = 0; val watch = androidx.compose.runtime.snapshots.Snapshot.registerApplyObserver { changed, _ -> if (changed.any { it in nav.trip.states() }) writes++ }
            repeat(30) { rule.mainClock.advanceTimeByFrame() }; watch.dispose(); assertEquals("at rest the flight changes nothing", 0, writes)

            val bar = nav.trip.from()!!
            rule.runOnUiThread { nav.nowPlaying = true }
            val up = steps(NpReveal.OPEN_MS, "up", ctrl.get())
            assertTrue("it was seen on the way up (${up.size} frames) $said", up.size > 10)
            assertTrue("it grows all the way: ${up.first().width} to ${up.last().width}", up.zipWithNext().all { (a, b) -> b.width >= a.width - 1f } && up.last().width > up.first().width * 3)
            assertTrue("it goes up from the bar: ${up.first().center} to ${up.last().center}", up.last().center.y < up.first().center.y - 200)
            assertEquals("open: gone", null, flying())

            rule.runOnUiThread { nav.nowPlaying = false }
            val down = steps(NpReveal.CLOSE_MS, "down", ctrl.get())
            assertTrue("it was seen on the way back (${down.size} frames) $said", down.size > 10)
            assertTrue("back into the bar it left: ${down.last()} beside $bar", kotlin.math.abs(down.last().width - bar.width) < 12 && (down.last().center - bar.center).getDistance() < 12)
            assertEquals("closed: gone", null, flying())
        } finally { ctrl.pause().stop().destroy() }
    }

    /** Every frame of one way, and then some, so it has come to rest. A few of them are kept in app/build/cover-trip, side by side, to look at. */
    private fun steps(ms: Int, way: String, act: android.app.Activity): List<Rect> {
        val out = ArrayList<Rect>(); val film = ArrayList<Bitmap>(); val v = act.window.decorView
        repeat(ms / 16 + 25) { n ->
            rule.mainClock.advanceTimeByFrame(); flying()?.let { out += it }
            if (n % 8 == 2) said += "$way $n: ${FitHooks.nav!!.trip.says()} motion=${Tweaks.motion} nodes=${rule.onAllNodesWithTag("flying cover", useUnmergedTree = true).fetchSemanticsNodes().size}"
            if (n % 6 == 1) film += Bitmap.createBitmap(v.width / 3, v.height / 3, Bitmap.Config.ARGB_8888).also { b -> rule.runOnUiThread { v.draw(Canvas(b).apply { scale(1 / 3f, 1 / 3f) }) } }
        }
        val strip = Bitmap.createBitmap(film.sumOf { it.width + 6 }, film[0].height, Bitmap.Config.ARGB_8888); val c = Canvas(strip); var x = 0f
        for (b in film) { c.drawBitmap(b, x, 0f, null); x += b.width + 6 }
        File("build/cover-trip").apply { mkdirs() }.resolve("$way.png").outputStream().use { strip.compress(Bitmap.CompressFormat.PNG, 90, it) }
        return out
    }
}
