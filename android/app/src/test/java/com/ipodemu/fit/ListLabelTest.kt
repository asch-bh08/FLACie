package com.ipodemu.fit

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import com.ipodemu.App
import com.ipodemu.library.AudioFacts
import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import com.ipodemu.library.fileKey
import com.ipodemu.player.BareScreen
import com.ipodemu.player.DetailKind
import com.ipodemu.player.FitHooks
import com.ipodemu.player.LibKind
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
import java.io.File
import kotlin.math.abs

/** The label beside a song in the lists (5a8): whole on the screen, one box behind sign and words (5c6), Hi-Res gold, a stream blue and FLAC neither, in the real app. What was drawn is kept in app/build/list-label. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ListLabelTest {
    @get:Rule val screen = BareScreen()
    @get:Rule val rule = createEmptyComposeRule()

    @Config(qualifiers = "w360dp-h780dp-xhdpi") @Test fun usual() = look("usual", 1f)
    @Config(qualifiers = "w320dp-h640dp-xhdpi") @Test fun smallBigText() = look("small-big-text", 1.3f)
    @Config(qualifiers = "w1280dp-h800dp-mdpi") @Test fun wide() = look("wide", 1f)

    private fun near(a: Int, b: Int, by: Int) = abs(Color.red(a) - Color.red(b)) <= by && abs(Color.green(a) - Color.green(b)) <= by && abs(Color.blue(a) - Color.blue(b)) <= by

    private fun look(name: String, font: Float) {
        RuntimeEnvironment.setFontScale(font)
        val app = RuntimeEnvironment.getApplication() as App
        app.prefs.welcomed = true; app.prefs.adminGuided = true; app.prefs.miniSwipeHinted = true; app.prefs.djHoldTip = true; app.ui.setLogin("account")
        org.robolectric.Shadows.shadowOf(app).grantPermissions(android.Manifest.permission.POST_NOTIFICATIONS)
        fun song(id: String, title: String, from: TrackSource) = Track(path = if (from == TrackSource.CLOUD) "https://example.org/$id.flac" else "jellyfin:item/$id", title = title, artist = "Artist", album = "Album",
            albumArtist = "Artist", genre = "House", trackNo = 1, discNo = 1, durationMs = 180_000L, year = 2010, isMusic = true, artKey = "", mtime = 1_700_000_000_000L, size = 1_000_000L, source = from, filePath = "/media/music/Artist/Album/$id.flac")
        val songs = listOf(song("r1", "Plain", TrackSource.JELLYFIN), song("r2", "Better", TrackSource.JELLYFIN), song("r3", "Away", TrackSource.CLOUD))
        AudioFacts.putJellyfin(mapOf(songs[0].fileKey!! to AudioFacts.Fact("flac", 44100, 16, 900), songs[1].fileKey!! to AudioFacts.Fact("flac", 96000, 24, 2900)))
        val gold = Color.rgb(0xFF, 0xC8, 0x57); val blue = Color.rgb(0x6D, 0xB3, 0xFF)
        val asked = listOf(Triple("Jellyfin, FLAC", false, false), Triple("Jellyfin, Hi-Res", true, false), Triple("Online, Streaming", false, true))
        val ctrl = Robolectric.buildActivity(MainActivity::class.java).setup()
        try {
            rule.mainClock.autoAdvance = false
            val list = app.userData.createPlaylist("Three songs")
            rule.runOnUiThread { app.library.fitShow(songs); songs.forEach { app.userData.addToPlaylist(list.id, it.path); if (!app.userData.isFavorite(it)) app.userData.flipFavoriteQuietly(it) }; app.ui.snack = null }
            for ((page, to) in listOf("songs" to Screen.Lib(LibKind.SONGS), "liked" to Screen.Detail(DetailKind.FAVORITES), "playlist" to Screen.Detail(DetailKind.USER, list.id))) {
                rule.runOnUiThread { FitHooks.nav!!.apply { nowPlaying = false; stack.clear(); stack.add(Screen.Home); stack.add(to) } }
                repeat(120) { org.robolectric.Shadows.shadowOf(android.os.Looper.getMainLooper()).idle(); rule.mainClock.advanceTimeByFrame() }
                val v = ctrl.get().window.decorView
                fun drawn() = Bitmap.createBitmap(v.width, v.height, Bitmap.Config.ARGB_8888).also { b -> rule.runOnUiThread { v.draw(Canvas(b)) } }
                // (the rows come in by a fade that starts when the list is there, which is not always within the same frames: looked at once it stands still)
                var b = drawn(); var rounds = 0
                while (rounds++ < 20) { repeat(20) { org.robolectric.Shadows.shadowOf(android.os.Looper.getMainLooper()).idle(); rule.mainClock.advanceTimeByFrame() }; val next = drawn(); val still = next.sameAs(b); b = next; if (still) break }
                File("build/list-label").apply { mkdirs() }.resolve("$name-$page.png").outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 90, it) }
                for ((words, isGold, isBlue) in asked) {
                    val at: List<Rect> = rule.onAllNodes(hasContentDescription(words, substring = true), useUnmergedTree = true).fetchSemanticsNodes().map { it.boundsInRoot }.filter { it.width > 5 }
                    assertEquals("$name, $page: \"$words\" once: $at", 1, at.size)
                    val r = at[0]
                    assertTrue("$name, $page: \"$words\" whole on the screen: $r of ${v.width} x ${v.height}", r.left >= 0 && r.right <= v.width && r.top >= 0 && r.bottom <= v.height && r.height > 10)
                    val x0 = r.left.toInt() + 1; val x1 = r.right.toInt() - 2; val y0 = r.top.toInt() + 1; val y1 = r.bottom.toInt() - 2
                    fun count(c: Int) = (y0..y1).sumOf { y -> (x0..x1).count { x -> near(b.getPixel(x, y), c, 24) } }
                    assertEquals("$name, $page: \"$words\" in gold", isGold, count(gold) > 8)
                    assertEquals("$name, $page: \"$words\" in blue", isBlue, count(blue) > 8)
                    // (the box fills the label's sides, half way down, and ends just outside them; beside each side at its own height: the page's tint runs down the page, and near its foot that alone was taken for a box)
                    val filled = listOf(x0 + 2 to (y0 + y1) / 2, x1 - 2 to (y0 + y1) / 2).filter { (x, y) ->
                        val beside = if (x == x0 + 2) (r.left - 20).toInt().coerceAtLeast(0) else (r.right + 20).toInt().coerceAtMost(v.width - 1)
                        !near(b.getPixel(x, y), b.getPixel(beside, y), 6)
                    }
                    assertEquals("$name, $page: a box behind \"$words\" on both sides: $filled", 2, filled.size)
                }
            }
        } finally { AudioFacts.clearJellyfin(); ctrl.pause().stop().destroy() }
    }
}
