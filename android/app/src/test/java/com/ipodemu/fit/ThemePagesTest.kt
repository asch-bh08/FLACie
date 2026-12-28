package com.ipodemu.fit

import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.test.core.app.ActivityScenario
import com.ipodemu.player.BareScreen
import com.ipodemu.App
import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import com.ipodemu.library.WebCatalog
import com.ipodemu.player.CoverColourMemo
import com.ipodemu.player.DetailKind
import com.ipodemu.player.FitHooks
import com.ipodemu.player.Screen
import com.ipodemu.player.SleeveColours
import com.ipodemu.ui.MainActivity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** The theme colour (3u8, 3u9) in the real app without an emulator: what each page wears, with songs whose covers' colours are known. Nothing answers here, so a
 *  cover that isn't known is one that never comes: offline. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ThemePagesTest {
    @get:Rule val screen = BareScreen()
    @get:Rule val rule = createEmptyComposeRule()
    private val long = "The Very Long Named Orchestra of Somewhere featuring Everybody Else (Deluxe Remastered Anniversary Edition)"
    private fun song(n: String, art: String?) = Track(path = "jellyfin:item/theme-$n", title = "$n $long", artist = "$n $long", album = "$n $long", albumArtist = "$n $long", genre = "x",
        trackNo = 1, discNo = 1, durationMs = 200_000, year = 2003, isMusic = true, artKey = art, mtime = 1_700_000_000_000L, size = 30_000_000L, source = TrackSource.JELLYFIN)
    private val red = song("red", "theme-red"); private val rose = song("rose", "theme-rose"); private val blue = song("blue", "theme-blue")
    private val grey = song("grey", "theme-grey"); private val bare = song("bare", null); private val gone = song("gone", "theme-gone")
    private val ONLINE = "https://covers.example/theme-teal.jpg"
    private fun know(key: String, c: Int) { val px = IntArray(576) { c }; CoverColourMemo.shared.remember(key, SleeveColours.extract(px), SleeveColours.palette(px)) }

    @Test fun every_page_wears_the_right_colour() = walk("w360dp-h780dp-xxhdpi", 1f)
    @Test fun and_on_the_smallest_phone_with_big_text() = walk("w320dp-h640dp-xhdpi", 1.5f)
    @Test fun and_on_an_open_fold() = walk("w750dp-h832dp-xxhdpi", 1f)

    private fun walk(size: String, font: Float) {
        RuntimeEnvironment.setQualifiers(size); if (font != 1f) RuntimeEnvironment.setFontScale(font)
        know("theme-red", 0xFFC81E1E.toInt()); know("theme-rose", 0xFFC83C1E.toInt()); know("theme-blue", 0xFF1E32DC.toInt()); know("theme-grey", 0xFF787878.toInt()); know(ONLINE, 0xFF148C78.toInt())
        val app = RuntimeEnvironment.getApplication() as App
        app.prefs.welcomed = true; app.prefs.adminGuided = true; app.prefs.miniSwipeHinted = true; app.ui.setLogin("account")
        org.robolectric.Shadows.shadowOf(app).grantPermissions(android.Manifest.permission.POST_NOTIFICATIONS)
        // battery saver, so what moves by itself rests: with songs that have covers Home shows "Artists on repeat", and the ring round the artist playing now
        // turns for as long as it is on screen (turningRing, made so in b133), so the test waited for a stillness that never comes
        org.robolectric.Shadows.shadowOf(app.getSystemService(android.os.PowerManager::class.java)).setIsPowerSaveMode(true)
        val songs = listOf(red, rose, blue, grey, bare, gone)
        ActivityScenario.launch(MainActivity::class.java).use {
            rule.runOnUiThread { app.library.fitShow(songs) }
            fun open(s: Screen) {
                rule.runOnUiThread { val nav = FitHooks.nav!!; nav.nowPlaying = false; nav.stack.clear(); nav.stack.add(Screen.Home); if (s != Screen.Home) nav.stack.add(s) }
                rule.mainClock.advanceTimeBy(1500); rule.waitForIdle()
                rule.onAllNodes(isRoot(), useUnmergedTree = true).fetchSemanticsNodes(atLeastOneRootRequired = true)
            }
            fun album(t: Track) = open(Screen.Detail(DetailKind.ALBUM, t.albumKey))
            fun worn() = FitHooks.nav!!.worn?.art
            // nothing playing, nothing seen: the fixed colour, not a crash
            open(Screen.Settings); assertNull("nothing to wear", worn())
            // nothing playing: the cover seen last
            album(red); assertEquals("an album wears its own", "theme-red", worn())
            open(Screen.Settings); assertEquals("nothing playing: the cover seen last", "theme-red", worn())
            album(grey); assertEquals("a grey album is grey (4w3)", "theme-grey", worn()); open(Screen.Settings); assertEquals("and is not what a plain page wears", "theme-red", worn())
            album(bare); assertEquals("an album with no cover", "theme-red", worn())
            album(gone); assertEquals("a cover that doesn't come (offline)", "theme-red", worn())
            // a song found online: its cover is an address, and its page wears it like any other
            open(Screen.CatalogSong(WebCatalog.Song("Nova $long", "Teal $long", "Roads $long", ONLINE, 200_000, 1, 1, year = "2003"), emptyList())); assertEquals("a song found online wears its own", ONLINE, worn())
            // one cover, one colour (1o6): the album found online and the library's own, with the same picture, look exactly alike
            fun looks() = FitHooks.nav!!.worn!!.cols.let { Triple(it.main, it.ground, it.hue) }
            val twin = "https://covers.example/theme-red-online.jpg"; know(twin, 0xFFC81E1E.toInt())
            open(Screen.CatalogAlbum(WebCatalog.Album(0, "Nova $long", "Roads $long", twin, 12, "2003"))); assertEquals("an album found online wears its own", twin, worn()); val online = looks()
            album(red); assertEquals("as the same cover does in the library", online, looks())
            album(red); assertEquals("and the next page its own again", "theme-red", worn())
            // a song on: it leads everywhere but on a page with a colour
            rule.runOnUiThread { app.player.play(songs, 2); app.player.pause() }
            open(Screen.Home); assertEquals("Home follows the song", "theme-blue", worn())
            open(Screen.Settings); assertEquals("a plain page wears the song's", "theme-blue", worn())
            open(Screen.Detail(DetailKind.ARTIST, red.artist)); assertEquals("an artist wears its own", "theme-red", worn()); assertNotNull(FitHooks.nav!!.pageLook)
            rule.runOnUiThread { FitHooks.nav!!.nowPlaying = true }; rule.mainClock.advanceTimeBy(1500); rule.waitForIdle()
            assertEquals("Now Playing over it is the song's", "theme-blue", worn())
            // a grey song: Home as it is, the plain pages the last cover seen
            rule.runOnUiThread { app.player.play(songs, 3); app.player.pause() }
            open(Screen.Home); assertEquals("Home shows the song as it is", "theme-grey", worn())
            open(Screen.Settings); assertEquals("a grey song's plain page", "theme-red", worn())
        }
    }
}
