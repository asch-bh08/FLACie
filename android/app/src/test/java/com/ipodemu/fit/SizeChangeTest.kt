package com.ipodemu.fit

import android.view.View
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import com.ipodemu.player.BareScreen
import com.ipodemu.App
import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import com.ipodemu.player.DetailKind
import com.ipodemu.player.FitHooks
import com.ipodemu.player.Screen
import com.ipodemu.ui.MainActivity
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * A screen that changes size with the app open (a fold opened, display size or big text switched, a phone turned) must never crash it: Home did, "Placement happened
 * before lookahead", right after a pick (23 Dec, 4b1, seen by the home-short walk). The real app, no emulator; every size of that walk and back again.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class SizeChangeTest {
    @get:Rule val screen = BareScreen()
    @get:Rule val rule = createEmptyComposeRule()
    private val sizes = listOf("w360dp-h800dp-xxhdpi" to 1f, "w320dp-h569dp-xhdpi" to 1f, "w411dp-h914dp-420dpi" to 1.5f, "w690dp-h829dp-420dpi" to 1f, "w411dp-h914dp-420dpi" to 1f, "w914dp-h411dp-land-420dpi" to 1f, "w411dp-h914dp-420dpi" to 1f)

    @Test fun home() = resize { go(Screen.Home) }
    @Test fun homeAfterAPick() = resize(pick = true) { go(Screen.Home) }
    @Test fun liked() = resize { go(Screen.Detail(DetailKind.FAVORITES)) }
    @Test fun nowPlaying() = resize { go(Screen.Home); FitHooks.nav?.nowPlaying = true }

    private fun go(s: Screen) { val nav = FitHooks.nav ?: error("no nav"); nav.stack.clear(); nav.stack.add(Screen.Home); if (s != Screen.Home) nav.stack.add(s) }

    private fun resize(pick: Boolean = false, open: () -> Unit) {
        RuntimeEnvironment.setQualifiers("w411dp-h914dp-420dpi")
        val app = RuntimeEnvironment.getApplication() as App
        app.prefs.welcomed = true; app.prefs.adminGuided = true; app.prefs.miniSwipeHinted = true; app.ui.setLogin("account")
        org.robolectric.Shadows.shadowOf(app).grantPermissions(android.Manifest.permission.POST_NOTIFICATIONS)
        val songs = (0 until 48).map { i -> Track(path = "jellyfin:item/size$i", title = "Song $i", artist = "Artist ${i % 4}", album = "Album ${i / 8}", albumArtist = "Artist ${i % 4}", genre = "House", trackNo = i % 8 + 1,
            discNo = 1, durationMs = 180_000L, year = 2010, isMusic = true, artKey = "size${i / 8}", mtime = 1_700_000_000_000L - i, size = 1_000_000L, source = TrackSource.JELLYFIN) }
        for (n in listOf("Morning run", "Late night", "Sunday", "Road trip", "Focus")) { val l = app.userData.createPlaylist(n); songs.shuffled(kotlin.random.Random(n.length)).take(9).forEach { app.userData.addToPlaylist(l.id, it.path) } }
        val ctrl = Robolectric.buildActivity(MainActivity::class.java).setup()
        try {
            rule.runOnUiThread { app.library.fitShow(songs); app.player.play(songs, 0); app.player.pause(); open() }
            settle()
            for ((q, font) in sizes) {
                // a cover picked a moment before the size changes: its fade is still going
                if (pick) { rule.runOnUiThread { app.ui.homePickArt = "size${q.length % 6}"; app.player.skipTo((q.length + font.toInt()) % 40) }; rule.mainClock.advanceTimeBy(120) }
                rule.runOnUiThread {
                    RuntimeEnvironment.setQualifiers("+$q"); RuntimeEnvironment.setFontScale(font)
                    ctrl.configurationChange(app.resources.configuration)
                    val m = app.resources.displayMetrics; val v = ctrl.get().window.decorView
                    v.measure(View.MeasureSpec.makeMeasureSpec(m.widthPixels, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(m.heightPixels, View.MeasureSpec.EXACTLY)); v.layout(0, 0, m.widthPixels, m.heightPixels)
                }
                settle()
            }
        } finally { ctrl.pause().stop().destroy() }
    }
    private fun settle() { rule.mainClock.advanceTimeBy(1500); rule.waitForIdle() }
}
