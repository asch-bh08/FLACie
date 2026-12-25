package com.ipodemu.fit

import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.test.core.app.ActivityScenario
import com.ipodemu.player.BareScreen
import com.ipodemu.App
import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import com.ipodemu.player.DetailKind
import com.ipodemu.player.FitHooks
import com.ipodemu.player.LibKind
import com.ipodemu.player.Screen
import com.ipodemu.ui.MainActivity
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/**
 * The phone fit check (owner, 20 Dec, 3g6: "…").
 * The real app is drawn in a plain unit test (no emulator) with a made-up library of long names, at each phone size below, and every page is walked
 * with the checks in [PhoneFit]. Every problem found is written to app/build/fit-phone/<size>.txt; the test fails on any problem that is not in
 * src/test/resources/fit-phone-baseline.txt (owner, 3g7: zero tolerance, so that file stays empty: fix the problem, never add it there).
 * Run one size: gradlew :app:testDebugUnitTest --tests com.ipodemu.fit.PhoneFitTest.s22 -PskipRetro
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class PhoneFitTest {
    @get:Rule val screen = BareScreen()
    @get:Rule val rule = createEmptyComposeRule()

    // the sizes: the owner's dad's Galaxy S22, a small phone, the Fold7 closed and open, a big phone, a phone on its side, and big text
    @Test fun s22() { walk("S22-360x780", "w360dp-h780dp-xxhdpi") }
    @Test fun small() { walk("small-320x640", "w320dp-h640dp-xhdpi") }
    @Test fun foldClosed() { walk("Fold-closed-411x960", "w411dp-h960dp-xxhdpi") }
    @Test fun foldOpen() { walk("Fold-open-750x832", "w750dp-h832dp-xxhdpi") }
    @Test fun big() { walk("big-412x915", "w412dp-h915dp-xxhdpi") }
    @Test fun landscape() { walk("side-780x360", "w780dp-h360dp-land-xxhdpi") }
    @Test fun s22BigText() { walk("S22-big-text", "w360dp-h780dp-xxhdpi", font = 1.3f) }
    // Samsung's back / home / recent buttons take about 48 dp off the bottom, so the app is shorter than the screen (owner, 21 Dec, 3k8: "…")
    @Test fun s22ThreeButton() { walk("S22-3button-360x732", "w360dp-h732dp-xxhdpi") }
    @Test fun s22ThreeButtonBigText() { walk("S22-3button-big-text", "w360dp-h732dp-xxhdpi", font = 1.3f) }
    // and every width from 300 to 1000 dp in 50 dp steps, at a phone's height (owner, 3g7: "…")
    // the quieter pages (24 Dec, 4g9): opened from the Library, Settings or a menu, and never looked at by this check before. The sizes where things get cut:
    // the smallest phone, big text, the Fold open and a phone on its side
    @Test fun quietSmall() { walk("quiet-small-320x640", "w320dp-h640dp-xhdpi", quiet = true) }
    @Test fun quietBigText() { walk("quiet-S22-big-text", "w360dp-h780dp-xxhdpi", font = 1.3f, quiet = true) }
    @Test fun quietFoldOpen() { walk("quiet-Fold-open-750x832", "w750dp-h832dp-xxhdpi", quiet = true) }
    @Test fun quietLandscape() { walk("quiet-side-780x360", "w780dp-h360dp-land-xxhdpi", quiet = true) }
    @Test fun everyWidth() {
        val all = LinkedHashMap<String, MutableList<Int>>()
        for (w in 300..1000 step 50) for (p in walk("w$w", "w${w}dp-h780dp-xxhdpi", gate = false)) all.getOrPut(p) { ArrayList() } += w
        val lines = all.map { (p, ws) -> "$p (at ${ws.joinToString(", ")} dp)" }
        gate("every-width", all.keys.toList(), lines)
    }

    /** A page added to the app has to be added to the walk above too: before 25 Dec eight of them were never looked at (4g9). */
    @Test fun everyPageIsWalked() {
        val here = File("src/test/java/com/ipodemu/fit/PhoneFitTest.kt").readText()
        val pages = Screen::class.java.declaredClasses.filter { Screen::class.java.isAssignableFrom(it) }.map { it.simpleName }
        assert(pages.size > 25) { "only ${pages.size} pages found in Screen" }
        val missing = pages.filterNot { Regex("go\\(Screen\\.$it\\b").containsMatchIn(here) }
        if (missing.isNotEmpty()) throw AssertionError("the size check never opens: ${missing.joinToString(", ")}")
    }

    private fun walk(size: String, qualifiers: String, font: Float = 1f, gate: Boolean = true, quiet: Boolean = false): List<String> {
        RuntimeEnvironment.setQualifiers(qualifiers)
        if (font != 1f) RuntimeEnvironment.setFontScale(font)
        val app = RuntimeEnvironment.getApplication() as App
        // a signed-in phone past its first-run cards and hints (they show once; the pages are what is checked)
        app.prefs.welcomed = true; app.prefs.adminGuided = true; app.prefs.miniSwipeHinted = true
        app.ui.setLogin("account")
        org.robolectric.Shadows.shadowOf(app).grantPermissions(android.Manifest.permission.POST_NOTIFICATIONS)   // no "let FLACie notify" ask over the pages
        val songs = madeUpLibrary()
        val list = app.userData.createPlaylist("Songs for a very long drive home on a Sunday evening")
        songs.take(25).forEach { app.userData.addToPlaylist(list.id, it.path) }
        val found = ArrayList<String>()
        ActivityScenario.launch(MainActivity::class.java).use { sc ->
            rule.runOnUiThread { app.library.fitShow(songs); app.player.play(songs, 0); app.player.pause() }
            rule.waitForIdle()
            val album = songs.first()
            val online = com.ipodemu.library.WebCatalog.Song("The Very Long Named Orchestra of Somewhere feat. Somebody Else", "Feel The Heat Of The Night 2003 (2003 Radio Cut)",
                "Feel The Heat Of The Night: The Greatest Hits 1990-2003", null, 225_000, 1, 1, year = "2003")
            com.ipodemu.library.MadeLists.opened["fit"] = com.ipodemu.library.MadeLists.Full("fit", "Songs for a very long drive home on a Sunday evening", "Made for you, new every day",
                songs.take(25).map { com.ipodemu.library.RecPick(it.path, it.title, it.artist, it.album, it.durationMs, false, null) })
            val pages: List<Pair<String, () -> Unit>> = if (quiet) listOf(
                "genres" to { go(Screen.Lib(LibKind.GENRES)) },
                "genre" to { go(Screen.Detail(DetailKind.GENRE, "Eurodance")) },
                "recent" to { go(Screen.Detail(DetailKind.RECENT)) },
                "edit-playlist" to { go(Screen.EditPlaylist(list.id)) },
                "queue" to { go(Screen.Queue) },
                "offline" to { go(Screen.Offline) },
                "music" to { go(Screen.Music) },
                "sources" to { go(Screen.Sources) },
                "dashboard" to { go(Screen.Dashboard) },
                "download-log" to { go(Screen.DownloadLog) },
                "headphones" to { go(Screen.Headphones) },
                "import" to { go(Screen.Import) },
                "stations" to { go(Screen.Stations) },
                "jam" to { go(Screen.Jam) },
                "invite" to { go(Screen.Together(invite = true)) },
                "licences" to { go(Screen.Legal(privacy = false)) },
                // (25 Dec, 4g9: the pages opened from a search, a mix, an import or See all)
                "privacy" to { go(Screen.Legal(privacy = true)) },
                "made" to { go(Screen.Made("fit", "Songs for a very long drive home on a Sunday evening")) },
                "online-song" to { go(Screen.CatalogSong(online, listOf(online.copy(title = online.title + " (Club Mix)"), online.copy(title = "Short")))) },
                "online-album" to { go(Screen.CatalogAlbum(com.ipodemu.library.WebCatalog.Album(0, online.artist, online.album, null, 12, "2003"))) },
                "import-songs" to { go(Screen.ImportSongs("fit")) },
                "radio-station" to { go(Screen.RadioStation("Eurodance")) },
                "all-mixes" to { go(Screen.HomeAll("mixes")) },
                "all-artists" to { go(Screen.HomeAll("artists")) },
                "new-songs" to { go(Screen.Detail(DetailKind.DOWNLOADS)) },
            ) else listOf(
                "home" to { go(Screen.Home) },
                "search" to { go(Screen.Search) },
                "library" to { go(Screen.Library) },
                "songs" to { go(Screen.Lib(LibKind.SONGS)) },
                "albums" to { go(Screen.Lib(LibKind.ALBUMS)) },
                "artists" to { go(Screen.Lib(LibKind.ARTISTS)) },
                "playlists" to { go(Screen.Lib(LibKind.PLAYLISTS)) },
                "playlist" to { go(Screen.Detail(DetailKind.USER, list.id)) },
                "album" to { go(Screen.Detail(DetailKind.ALBUM, album.albumKey)) },
                "artist" to { go(Screen.Detail(DetailKind.ARTIST, album.artist)) },
                "liked" to { go(Screen.Detail(DetailKind.FAVORITES)) },
                "radio" to { go(Screen.Radio) },
                "devices" to { go(Screen.Devices) },
                "together" to { go(Screen.Together()) },
                "settings" to { go(Screen.Settings) },
                "account" to { go(Screen.Account) },
                "downloads" to { go(Screen.Downloads) },
                "np" to { go(Screen.Home); FitHooks.nav?.nowPlaying = true },
                // the "Added … to liked songs" toast: its Undo was squeezed to "Und" (owner, 20 Dec, 3j0)
                "toast" to { go(Screen.Home); app.ui.say("Added “Habits (Stay High) (Some Long Remix Name)” to liked songs", "Undo") {} },
                // music on another device: the strip above the tabs, with a long device name and a long song (3k1)
                "other-device" to { go(Screen.Home); app.connect.fitShow(listOf(com.ipodemu.library.JellyfinConnect.Session("s1", "The old laptop in the kitchen beside the window", "FLACie Web", "me", isSelf = false,
                    controllable = true, itemId = "a1", title = songs[0].title, artist = "Someone with quite a long name feat. Somebody Else", positionMs = 62_000, durationMs = 3_725_000, paused = false, queue = emptyList(), queueIndex = 0))) },
            )
            run {
                val d = app.resources.displayMetrics
                for ((page, open) in pages) {
                    rule.runOnUiThread { FitHooks.nav?.nowPlaying = false; app.ui.snack = null; app.connect.fitShow(emptyList()); open() }
                    rule.mainClock.advanceTimeBy(1500)
                    rule.waitForIdle()
                    var roots = rule.onAllNodes(isRoot(), useUnmergedTree = true).fetchSemanticsNodes(atLeastOneRootRequired = true)
                    val ctx = PhoneFit.Ctx(page, d.density, d.widthPixels.toFloat(), d.heightPixels.toFloat())
                    // Now Playing covers the page: only what is in it is seen (the page under it stays in the screen reader's tree)
                    if (page == "np") roots.flatMap { PhoneFit.all(it) }.firstOrNull { PhoneFit.name(it) == "\"Back to the start of the song\"" }?.let { roots = listOf(PhoneFit.screenOf(it, ctx)) }
                    if (page == "other-device" && roots.flatMap { PhoneFit.all(it) }.none { "Listening on" in PhoneFit.name(it) }) throw AssertionError("$size: the strip of the other device is not on the page")
                    found += PhoneFit.check(roots, ctx)
                }
            }
        }
        if (gate) gate(size, found, found)
        return found
    }

    /** Writes the list and fails on any problem not in the baseline (which stays empty: 3g7). */
    private fun gate(size: String, found: List<String>, lines: List<String>) {
        val out = File("build/fit-phone").apply { mkdirs() }
        File(out, "$size.txt").writeText(lines.joinToString("\n") + "\n")
        val known = javaClass.getResourceAsStream("/fit-phone-baseline.txt")?.bufferedReader()?.readLines()?.map { it.trim() }?.filter { it.isNotEmpty() && !it.startsWith("#") }?.toSet() ?: emptySet()
        val fresh = lines.filterIndexed { i, _ -> found[i] !in known }
        println("fit-phone $size: ${found.size} problems, ${fresh.size} new\n  " + fresh.joinToString("\n  "))
        if (fresh.isNotEmpty()) throw AssertionError("fit-phone $size: ${fresh.size} problems (list in app/build/fit-phone/$size.txt):\n" + fresh.joinToString("\n"))
    }

    private fun go(s: Screen) { val nav = FitHooks.nav ?: error("no nav"); nav.stack.clear(); nav.stack.add(Screen.Home); if (s != Screen.Home) nav.stack.add(s) }

    /** Long names on purpose, as a real library has them ("Feel The Heat Of The Night 2003 (2003 Radio Cut)"). */
    private fun madeUpLibrary(): List<Track> {
        val artists = listOf("Masterboy", "DJ Fresh featuring Ms Dynamite", "The Very Long Named Orchestra of Somewhere", "Ed")
        val albums = listOf("Kryptonite (Deluxe Remastered Edition)", "Nextlevelism", "Feel The Heat Of The Night: The Greatest Hits 1990-2003", "x")
        val titles = listOf("Feel The Heat Of The Night 2003 (2003 Radio Cut)", "Gold Dust", "Louder (feat. Sian Evans) [Extended Club Mix]", "Hot Right Now",
            "A", "The Power (Funk Remix Edit) - Remastered 2011 Version", "Earthquake", "Dibby Dibby Sound (DJ Fresh & Jay Fay vs. Ms Dynamite)")
        val now = System.currentTimeMillis()
        return (0 until 64).map { i ->
            val ar = artists[i % artists.size]; val al = albums[(i / 8) % albums.size]
            Track(path = "jellyfin:item/fit$i", title = titles[i % titles.size] + if (i >= titles.size) " ${i / titles.size}" else "", artist = ar, album = al,
                albumArtist = ar, genre = if (i % 2 == 0) "Drum & Bass" else "Eurodance", trackNo = i % 12 + 1, discNo = 1, durationMs = 180_000L + i * 7_000L,
                year = 2003 + i % 20, isMusic = true, artKey = null, mtime = now - i * 60_000L, size = 30_000_000L, source = TrackSource.JELLYFIN)
        }
    }
}
