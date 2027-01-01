package com.ipodemu.fit

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import com.ipodemu.App
import com.ipodemu.library.AudioFacts
import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import com.ipodemu.library.fileKey
import com.ipodemu.player.BareScreen
import com.ipodemu.player.FitHooks
import com.ipodemu.player.NpView
import com.ipodemu.ui.MainActivity
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/** Now Playing's quiet label (5b0) on a song, a Hi-Res song and a stream: whole on the screen, in the real app. What was drawn is kept in app/build/quality-label. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class QualityLabelTest {
    @get:Rule val screen = BareScreen()
    @get:Rule val rule = createEmptyComposeRule()

    @Config(qualifiers = "w360dp-h780dp-xhdpi") @Test fun usual() = look("usual", 1f)
    @Config(qualifiers = "w320dp-h640dp-xhdpi") @Test fun smallBigText() = look("small-big-text", 1.3f)
    @Config(qualifiers = "w360dp-h780dp-xhdpi") @Test fun bigText() = look("big-text", 1.3f)

    private fun look(name: String, font: Float) {
        RuntimeEnvironment.setFontScale(font)
        val app = RuntimeEnvironment.getApplication() as App
        app.prefs.welcomed = true; app.prefs.adminGuided = true; app.prefs.miniSwipeHinted = true; app.ui.setLogin("account"); NpView.set(app.prefs, false)
        org.robolectric.Shadows.shadowOf(app).grantPermissions(android.Manifest.permission.POST_NOTIFICATIONS)
        fun song(id: String, title: String, from: TrackSource) = Track(path = if (from == TrackSource.CLOUD) "https://example.org/$id.flac" else "jellyfin:item/$id", title = title, artist = "Artist", album = "Album",
            albumArtist = "Artist", genre = "House", trackNo = 1, discNo = 1, durationMs = 180_000L, year = 2010, isMusic = true, artKey = "q", mtime = 1_700_000_000_000L, size = 1_000_000L, source = from, filePath = "/media/music/Artist/Album/$id.flac")
        val songs = listOf(song("q1", "Plain", TrackSource.JELLYFIN), song("q2", "Better", TrackSource.JELLYFIN), song("q3", "Away", TrackSource.CLOUD))
        val asked = listOf("FLAC", "Hi-Res", "Streaming")
        AudioFacts.putJellyfin(mapOf(songs[0].fileKey!! to AudioFacts.Fact("flac", 44100, 16, 900), songs[1].fileKey!! to AudioFacts.Fact("flac", 96000, 24, 2900)))
        val ctrl = Robolectric.buildActivity(MainActivity::class.java).setup(); val film = ArrayList<Bitmap>()
        try {
            rule.mainClock.autoAdvance = false
            songs.forEachIndexed { i, s ->
                rule.runOnUiThread { app.library.fitShow(songs); app.player.play(listOf(s), 0); app.player.pause(); FitHooks.nav!!.nowPlaying = true }
                repeat(120) { org.robolectric.Shadows.shadowOf(android.os.Looper.getMainLooper()).idle(); rule.mainClock.advanceTimeByFrame() }
                val v = ctrl.get().window.decorView
                film += Bitmap.createBitmap(v.width, v.height, Bitmap.Config.ARGB_8888).also { b -> rule.runOnUiThread { v.draw(Canvas(b)) } }
                val at = rule.onAllNodes(hasText(asked[i]), useUnmergedTree = true).fetchSemanticsNodes().map { it.boundsInRoot }
                assertEquals("$name: \"${asked[i]}\" once, whole on the screen: $at", 1, at.count { it.width > 20 && it.left >= 0 && it.right <= v.width })
            }
        } finally {
            if (film.isNotEmpty()) { val strip = Bitmap.createBitmap(film.sumOf { it.width + 8 }, film[0].height, Bitmap.Config.ARGB_8888); val c = Canvas(strip); var x = 0f
                for (b in film) { c.drawBitmap(b, x, 0f, null); x += b.width + 8 }
                File("build/quality-label").apply { mkdirs() }.resolve("$name.png").outputStream().use { strip.compress(Bitmap.CompressFormat.PNG, 90, it) } }
            AudioFacts.clearJellyfin(); ctrl.pause().stop().destroy()
        }
    }
}
