package com.ipodemu.fit

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import com.ipodemu.App
import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import com.ipodemu.player.BareScreen
import com.ipodemu.player.DetailKind
import com.ipodemu.player.FitHooks
import com.ipodemu.player.NpView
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

/** A heart pressed in Now Playing shows the song on the page Liked songs, and taken away again it is gone there (5a9), in the real app. The page drawn is kept in app/build/liked-shows. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w360dp-h780dp-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class LikedShowsTest {
    @get:Rule val screen = BareScreen()
    @get:Rule val rule = createEmptyComposeRule()

    private fun settle() = repeat(90) { org.robolectric.Shadows.shadowOf(android.os.Looper.getMainLooper()).idle(); rule.mainClock.advanceTimeByFrame() }

    @Test fun aHeartInNowPlayingShowsInLikedSongs() {
        val app = RuntimeEnvironment.getApplication() as App
        app.prefs.welcomed = true; app.prefs.adminGuided = true; app.prefs.miniSwipeHinted = true; app.ui.setLogin("account"); NpView.set(app.prefs, false)
        org.robolectric.Shadows.shadowOf(app).grantPermissions(android.Manifest.permission.POST_NOTIFICATIONS)
        val songs = listOf("Given a heart", "Left alone").mapIndexed { i, title ->
            Track(path = "jellyfin:item/l$i", title = title, artist = "Artist", album = "Album", albumArtist = "Artist", genre = "House", trackNo = i + 1, discNo = 1, durationMs = 180_000L, year = 2010, isMusic = true,
                artKey = "l", mtime = 1_700_000_000_000L, size = 1_000_000L, source = TrackSource.JELLYFIN, filePath = "/media/music/Artist/Album/l$i.flac")
        }
        val ctrl = Robolectric.buildActivity(MainActivity::class.java).setup()
        fun press(words: String) {
            val n = rule.onAllNodes(hasContentDescription(words), useUnmergedTree = true).fetchSemanticsNodes().first { it.config.contains(SemanticsActions.OnClick) }
            rule.runOnUiThread { n.config[SemanticsActions.OnClick].action!!.invoke() }; settle()
        }
        // (the page alone: Now Playing is closed, and the bar names the song that is on, so that one is the other song)
        fun liked(title: String): Int {
            rule.runOnUiThread { app.player.play(listOf(songs[1]), 0); app.player.pause(); FitHooks.nav!!.apply { nowPlaying = false; stack.clear(); stack.add(Screen.Home); stack.add(Screen.Detail(DetailKind.FAVORITES)) } }; settle()
            return rule.onAllNodes(hasText(title), useUnmergedTree = true).fetchSemanticsNodes().count { it.boundsInRoot.width > 20 && it.boundsInRoot.height > 5 }
        }
        fun player() { rule.runOnUiThread { app.player.play(listOf(songs[0]), 0); app.player.pause(); FitHooks.nav!!.nowPlaying = true }; settle() }
        try {
            rule.mainClock.autoAdvance = false
            rule.runOnUiThread { app.library.fitShow(songs) }; settle()
            player(); press("Add to liked songs")
            assertTrue("the heart was not kept", app.userData.isFavorite(songs[0]))
            assertEquals("the song with a heart, on Liked songs", 1, liked("Given a heart"))
            val v = ctrl.get().window.decorView; val b = Bitmap.createBitmap(v.width, v.height, Bitmap.Config.ARGB_8888); rule.runOnUiThread { v.draw(Canvas(b)) }
            File("build/liked-shows").apply { mkdirs() }.resolve("liked.png").outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 90, it) }
            player(); press("Remove from liked songs")
            assertEquals("its heart taken away, it is gone there", 0, liked("Given a heart"))
        } finally { ctrl.pause().stop().destroy() }
    }
}
