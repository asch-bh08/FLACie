package com.ipodemu.fit

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.test.core.app.ActivityScenario
import com.ipodemu.player.BareScreen
import com.ipodemu.player.DesignFonts
import com.ipodemu.player.KitTokens
import com.ipodemu.player.NoCut
import com.ipodemu.player.PlayerOptions
import com.ipodemu.App
import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import com.ipodemu.player.DetailKind
import com.ipodemu.player.FitHooks
import com.ipodemu.player.LibKind
import com.ipodemu.player.Screen
import com.ipodemu.player.catalogSongSheet
import com.ipodemu.player.djPanelSheet
import com.ipodemu.player.djSongSheet
import com.ipodemu.player.downloadOptions
import com.ipodemu.player.eqSheet
import com.ipodemu.player.hiResAsk
import com.ipodemu.player.makeVersionSheet
import com.ipodemu.player.musicBrainzSheet
import com.ipodemu.player.openTrackSheet
import com.ipodemu.player.playlistPicker
import com.ipodemu.player.playlistSheet
import com.ipodemu.player.queueRowPlace
import com.ipodemu.player.ratingSheet
import com.ipodemu.player.sleepSheet
import com.ipodemu.player.songInfoSheet
import com.ipodemu.player.soundSheet
import com.ipodemu.player.speedSheet
import com.ipodemu.player.upNextPlace
import com.ipodemu.player.volumeDialSheet
import com.ipodemu.ui.MainActivity
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import kotlin.math.abs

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
    /** The press check (4u1) is a report of three minutes, asked for with FIT_PRESS=all (or page names, with commas). What a page starts in the background then comes
     *  back on the main thread, as on a phone; the usual test clock would go on where the work ended. */
    private val pressAsked: String? = System.getenv("FIT_PRESS")?.ifBlank { null }
    @OptIn(androidx.compose.ui.test.ExperimentalTestApi::class, kotlinx.coroutines.ExperimentalCoroutinesApi::class)
    @get:Rule val rule = if (pressAsked == null) createEmptyComposeRule() else createEmptyComposeRule(kotlinx.coroutines.test.StandardTestDispatcher())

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
    // the shapes nobody had looked at (3g6, 3r5, 26 Dec): the smallest phone with the biggest letters, a tablet upright and on its side, a tall narrow phone and the
    // Fold shut, with both the usual pages and the quieter ones
    @Test fun smallestBiggest() { walk("smallest-320x569-2x", "w320dp-h569dp-360dpi", font = 2f) }
    @Test fun quietSmallestBiggest() { walk("quiet-smallest-320x569-2x", "w320dp-h569dp-360dpi", font = 2f, quiet = true) }
    @Test fun tablet() { walk("tablet-800x1280", "w800dp-h1280dp-xhdpi") }
    @Test fun quietTablet() { walk("quiet-tablet-800x1280", "w800dp-h1280dp-xhdpi", quiet = true) }
    @Test fun tabletSide() { walk("tablet-side-1280x800", "w1280dp-h800dp-land-xhdpi") }
    @Test fun quietTabletSide() { walk("quiet-tablet-side-1280x800", "w1280dp-h800dp-land-xhdpi", quiet = true) }
    @Test fun tall() { walk("tall-360x880", "w360dp-h880dp-xxhdpi") }
    @Test fun quietFoldClosed() { walk("quiet-Fold-closed-411x960", "w411dp-h960dp-xxhdpi", quiet = true) }
    @Test fun hardLandscape() { walk("hard-side-780x360", "w780dp-h360dp-land-xxhdpi", hard = true) }
    // the hard cases (3t3): pages for what isn't there, empty lists, very long names, and nothing answering (no signal), on the smallest phone with text
    // twice the size and on a tablet. Nothing cut, and every drawn word in one of the shared sizes
    @Test fun hardSmallest() { walk("hard-smallest-320x569-2x", "w320dp-h569dp-360dpi", font = 2f, hard = true) }
    @Test fun hardTablet() { walk("hard-tablet-800x1280", "w800dp-h1280dp-xhdpi", hard = true) }
    // the menus and pop-ups (3r5, 26 Dec): the pages were walked at every shape, what opens over them never was. Each from its first row to its last
    @Test fun popsSmallestBiggest() { pops("pops-smallest-320x569-2x", "w320dp-h569dp-360dpi", font = 2f) }
    @Test fun popsS22() { pops("pops-S22-360x780", "w360dp-h780dp-xxhdpi") }
    @Test fun popsS22BigText() { pops("pops-S22-big-text", "w360dp-h780dp-xxhdpi", font = 1.3f) }
    @Test fun popsLandscape() { pops("pops-side-780x360", "w780dp-h360dp-land-xxhdpi") }
    @Test fun popsFoldOpen() { pops("pops-Fold-open-750x832", "w750dp-h832dp-xxhdpi") }
    @Test fun popsTabletSide() { pops("pops-tablet-side-1280x800", "w1280dp-h800dp-land-xhdpi") }
    // every button pressed, with nothing answering: which frame shows the press, which frame shows what it does (4u1). At one and a half points per dp: a frame is read in a moment
    @Test fun presses() { org.junit.Assume.assumeTrue(pressAsked != null); walk("presses", "w360dp-h780dp-hdpi", presses = true) }
    @Test fun pressesQuiet() { org.junit.Assume.assumeTrue(pressAsked != null); walk("presses-quiet", "w360dp-h780dp-hdpi", quiet = true, presses = true) }
    // the DJ's own screens (4q8, part 5), on a phone that has a DJ: without an account and FLACie Web the panel is one line saying so, and that was all the pop-ups above saw
    // of it. What it says after a press of the mic, the talk box of the player, why it wants the microphone, and the panel from its first row to its last
    @Test fun djSmall() { walk("dj-small-320x640", "w320dp-h640dp-xhdpi", dj = true) }
    @Test fun djSmallestBiggest() { walk("dj-smallest-320x569-2x", "w320dp-h569dp-360dpi", font = 2f, dj = true) }
    @Test fun djS22BigText() { walk("dj-S22-big-text", "w360dp-h780dp-xxhdpi", font = 1.3f, dj = true) }
    @Test fun djLandscape() { walk("dj-side-780x360", "w780dp-h360dp-land-xxhdpi", dj = true) }
    @Test fun djFoldOpen() { walk("dj-Fold-open-750x832", "w750dp-h832dp-xxhdpi", dj = true) }
    @Test fun djTabletSide() { walk("dj-tablet-side-1280x800", "w1280dp-h800dp-land-xhdpi", dj = true) }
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

    /** With FIT_SHOTS=<folder> every page and menu is also saved as a picture, to look at without a phone. */
    private fun shot(size: String, page: String) {
        val dir = System.getenv("FIT_SHOTS")?.takeIf { it.isNotBlank() } ?: return
        rule.runOnUiThread {
            val views = android.view.inspector.WindowInspector.getGlobalWindowViews().filter { it.width > 0 && it.height > 0 }
            val all = android.graphics.Bitmap.createBitmap(views.maxOf { it.width }, views.maxOf { it.height }, android.graphics.Bitmap.Config.ARGB_8888)
            val canvas = android.graphics.Canvas(all)
            for (v in views) { val at = IntArray(2); v.getLocationOnScreen(at); canvas.save(); canvas.translate(at[0].toFloat(), at[1].toFloat()); v.draw(canvas); canvas.restore() }
            val to = File(dir, "$size-${page.replace(Regex("[^A-Za-z0-9]+"), "-")}.jpg").apply { parentFile?.mkdirs() }
            to.outputStream().use { all.compress(android.graphics.Bitmap.CompressFormat.JPEG, 85, it) }
        }
    }

    private fun pops(size: String, qualifiers: String, font: Float = 1f) { walk(size, qualifiers, font, pops = true) }

    /** Every menu and pop-up over its page: opened, looked at, scrolled on to its last row. */
    private fun walkPops(size: String, app: App, songs: List<Track>, listId: String, online: com.ipodemu.library.WebCatalog.Song, offSize: MutableList<String>, only: Set<String>? = null): List<String> {
        val nav = FitHooks.nav ?: error("no nav")
        val t = songs[2]
        val d = app.resources.displayMetrics
        fun roots() = rule.onAllNodes(isRoot(), useUnmergedTree = true).fetchSemanticsNodes(atLeastOneRootRequired = true)
        fun settle(ms: Long = 1500) { rule.mainClock.advanceTimeBy(ms); rule.waitForIdle() }
        fun tap(what: String) {
            val b = PhoneFit.button(roots(), what) ?: throw AssertionError("$size: no button \"$what\" to open its menu with")
            rule.runOnUiThread { b.config[SemanticsActions.OnClick].action?.invoke() }
        }
        fun player() { rule.runOnUiThread { nav.nowPlaying = true }; settle() }
        fun ui(what: () -> Unit) { rule.runOnUiThread { what() } }
        val list = app.userData.playlists.first { it.id == listId }
        val menus: List<Pair<String, () -> Unit>> = listOf(
            "song menu" to { ui { openTrackSheet(app, nav, t) } },
            "song menu, more" to { ui { openTrackSheet(app, nav, t) }; settle(); ui { nav.sheet?.more?.onClick?.invoke() } },
            "song info" to { ui { nav.sheet = songInfoSheet(t) } },
            "add to playlist" to { ui { nav.sheet = playlistPicker(app, nav, t) } },
            "rate" to { ui { nav.sheet = ratingSheet(app, t) } },
            "the DJ and this song" to { ui { nav.sheet = djSongSheet(app, t) } },
            "hi-res" to { ui { nav.sheet = hiResAsk(app, t) } },
            "make a version" to { ui { nav.sheet = makeVersionSheet(app, nav, t, "fit2") } },
            "fix the match" to { ui { musicBrainzSheet(app, nav, t) } },
            "a song not in the library" to { ui { catalogSongSheet(app, nav, online.artist, online.title, online.album, online.durationMs) } },
            "save offline" to { ui { nav.sheet = downloadOptions(app, nav, songs.take(25), listId, list.name) } },
            "playlist" to { ui { nav.sheet = playlistSheet(app, nav, list) } },
            "row of Up next" to { ui { openTrackSheet(app, nav, t, upNextPlace(app, 2, 2, songs.size, more = true, current = false)) } },
            "row of the queue" to { ui { openTrackSheet(app, nav, t, queueRowPlace(app, 2, 0, songs.size)) } },
            "DJ" to { ui { nav.sheet = djPanelSheet(app, nav) } },
            "equaliser" to { ui { nav.sheet = eqSheet(app) } },
            "volume" to { ui { nav.sheet = volumeDialSheet(app) } },
            "speed" to { ui { nav.sheet = speedSheet(app) } },
            "sleep timer" to { ui { nav.sheet = sleepSheet(app) } },
            "sound" to { ui { nav.sheet = soundSheet(app) } },
            // the same menus over the player, and the player's own
            "player, more" to { player(); tap("More options") },
            "player, options" to { player(); tap("More options"); settle(); ui { nav.sheet!!.items.first { it.label == PlayerOptions.LABEL }.onClick() } },   // (on the smallest screens the row is further down the menu, not in sight yet)
            "player, DJ" to { player(); ui { nav.sheet = djPanelSheet(app, nav) } },
            "player, equaliser" to { player(); ui { nav.sheet = eqSheet(app) } },
            "account" to { tap("Account") },
        )
        val found = ArrayList<String>()
        for ((name, open) in menus.filter { only == null || it.first in only }) {
            ui { nav.sheet = null; nav.nowPlaying = false; app.ui.snack = null; go(Screen.Home) }
            settle(); open(); settle()
            val page = "menu: $name"
            if (only != null && name.endsWith("DJ") && roots().flatMap { PhoneFit.all(it) }.any { "needs FLACie Web" in PhoneFit.name(it) }) throw AssertionError("$size: $page is the panel of a phone with no DJ")
            for (step in 0..12) {
                val now = roots()
                // the account's menu is a window of its own, the last one
                val own = if (name == "account") now.last().takeIf { now.size > 1 }?.let { PhoneFit.all(it) }.orEmpty() else PhoneFit.menu(now)
                shot(size, "$name-$step")
                if (own.isEmpty()) { found += "not-open | $page | no menu came up"; break }
                offSize += offSizes(page, own)
                found += PhoneFit.check(now, PhoneFit.Ctx(page, d.density, d.widthPixels.toFloat(), d.heightPixels.toFloat()), own.map { it.id }.toSet())
                val rest = own.firstOrNull { n -> n.config.getOrNull(SemanticsProperties.VerticalScrollAxisRange)?.let { it.value() < it.maxValue() - 1f } == true && n.config.getOrNull(SemanticsActions.ScrollBy) != null } ?: break
                rule.runOnUiThread { rest.config[SemanticsActions.ScrollBy].action?.invoke(0f, rest.size.height * .7f) }
                settle(600)
            }
        }
        return found.distinct()
    }

    private fun walk(size: String, qualifiers: String, font: Float = 1f, gate: Boolean = true, quiet: Boolean = false, hard: Boolean = false, pops: Boolean = false, presses: Boolean = false, dj: Boolean = false): List<String> {
        RuntimeEnvironment.setQualifiers(qualifiers)
        if (font != 1f) RuntimeEnvironment.setFontScale(font)
        val app = RuntimeEnvironment.getApplication() as App
        // a signed-in phone past its first-run cards and hints (they show once; the pages are what is checked)
        app.prefs.welcomed = true; app.prefs.adminGuided = true; app.prefs.miniSwipeHinted = true; app.prefs.djHoldTip = true
        app.ui.setLogin("account")
        // a phone that has a DJ: a Jellyfin account and FLACie Web, at an address nothing answers on
        if (dj) { app.prefs.accountServer = "http://127.0.0.1:9"; app.prefs.accountUserId = "me"; app.prefs.accountToken = "t"; app.prefs.flacieWebUrl = "http://127.0.0.1:9" }
        org.robolectric.Shadows.shadowOf(app).grantPermissions(android.Manifest.permission.POST_NOTIFICATIONS)   // no "let FLACie notify" ask over the pages
        val songs = madeUpLibrary()
        val list = app.userData.createPlaylist("Songs for a very long drive home on a Sunday evening")
        songs.take(25).forEach { app.userData.addToPlaylist(list.id, it.path) }
        val found = ArrayList<String>()
        val offSize = ArrayList<String>(); val wrongSize = ArrayList<String>()
        val empty = if (hard) app.userData.createPlaylist("Nothing in this one yet, however long its name is going to be").id else ""
        ActivityScenario.launch(MainActivity::class.java).use { sc ->
            rule.runOnUiThread { app.library.fitShow(songs); app.player.play(songs, 0); app.player.pause() }
            rule.waitForIdle()
            val album = songs.first()
            val station = songs.first().copy(path = "https://radio.example.test/s", title = "The Very Long Named Dance Radio of Somewhere")
            val online = com.ipodemu.library.WebCatalog.Song("The Very Long Named Orchestra of Somewhere feat. Somebody Else", "Feel The Heat Of The Night 2003 (2003 Radio Cut)",
                "Feel The Heat Of The Night: The Greatest Hits 1990-2003", null, 225_000, 1, 1, year = "2003")
            com.ipodemu.library.MadeLists.opened["fit"] = com.ipodemu.library.MadeLists.Full("fit", "Songs for a very long drive home on a Sunday evening", "Made for you, new every day",
                songs.take(25).map { com.ipodemu.library.RecPick(it.path, it.title, it.artist, it.album, it.durationMs, false, null) })
            // longer than anything said in one breath
            val words = "Playing the quiet songs from that long drive home on a Sunday evening, starting with somebody who has quite a long name, and then two more like it"
            val status = com.ipodemu.player.DjStatus.now
            fun home(what: () -> Unit) { go(Screen.Home); what() }
            fun player(simple: Boolean, what: () -> Unit) { com.ipodemu.player.NpView.set(app.prefs, simple); go(Screen.Home); FitHooks.nav?.nowPlaying = true; what() }
            val pages: List<Pair<String, () -> Unit>> = if (dj) listOf(
                "dj-listening" to { home { status.listening(); status.level(6f) } },
                "dj-thinking" to { home { status.listening(); status.heard(words) } },
                "dj-result" to { home { status.result(words) } },
                "np-dj-you" to { player(false) { status.listening(); status.hearing(words) } },
                "np-dj-answer" to { player(false) { status.reply(words, android.os.SystemClock.elapsedRealtime()) } },
                "np-simple-dj-answer" to { player(true) { status.reply(words, android.os.SystemClock.elapsedRealtime()) } },
                // why it wants the microphone, asked at the first press
                "dj-mic-why" to { go(Screen.Search) },
            ) else if (hard) listOf(
                "album" to { go(Screen.Detail(DetailKind.ALBUM, album.albumKey)) },
                "artist" to { go(Screen.Detail(DetailKind.ARTIST, album.artist)) },
                "playlist" to { go(Screen.Detail(DetailKind.USER, list.id)) },
                "no-album" to { go(Screen.Detail(DetailKind.ALBUM, "no such album")) },
                "no-artist" to { go(Screen.Detail(DetailKind.ARTIST, "Nobody of that very long name at all")) },
                "no-playlist" to { go(Screen.Detail(DetailKind.USER, "no-such-list")) },
                "empty-playlist" to { go(Screen.Detail(DetailKind.USER, empty)) },
                "offline" to { go(Screen.Offline) },
                "downloads" to { go(Screen.Downloads) },
                "online-song" to { go(Screen.CatalogSong(online.copy(artUrl = "https://covers.example/never.jpg"), emptyList())) },
                // last: the library emptied
                "no-songs" to { app.library.fitShow(emptyList()); go(Screen.Lib(LibKind.SONGS)) },
                "no-albums" to { go(Screen.Lib(LibKind.ALBUMS)) },
                "no-liked" to { go(Screen.Detail(DetailKind.FAVORITES)) },
            ) else if (quiet) listOf(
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
                // "What's this song?" over the page: it can't listen here, and its answer when it is not sure (3t0)
                "listen" to { com.ipodemu.player.RecogniseListen.Last.reply = null; app.ui.recogniseOpen = true },
                "listen-guesses" to {
                    com.ipodemu.player.RecogniseListen.Last.reply = com.ipodemu.player.Recognise.Reply(true, null, songs.take(3).mapIndexed { i, s ->
                        com.ipodemu.player.Recognise.Hit(s.path, s.title, s.artist, s.album, s.artKey, 62.0, 40 - i * 9) }, 64, 64)
                    app.ui.recogniseShowLast = true; app.ui.recogniseOpen = true
                },
                "licences" to { go(Screen.Legal(privacy = false)) },
                // (25 Dec, 4g9: the pages opened from a search, a mix, an import or See all)
                "privacy" to { go(Screen.Legal(privacy = true)) },
                "made" to { go(Screen.Made("fit", "Songs for a very long drive home on a Sunday evening")) },
                // the page behind a share link (4l7)
                "shared" to { app.ui.linkedList = "https://music.example.test/s/AbCd1234" to com.ipodemu.library.LinkAnswers.ListOf("Songs for a very long drive home on a Sunday evening", 5,
                    songs.take(4).map { Triple(it.artist, it.title, "") } + Triple("Someone with quite a long name feat. Somebody Else", "A song that is not here yet (Extended Mix)", ""), by = "Somebody Withalongname", of = "playlist")
                    go(Screen.Shared("https://music.example.test/s/AbCd1234", "Songs")) },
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
                // with songs in it: without these the page was only ever looked at empty (4u4)
                "liked" to { songs.take(12).forEach { if (!app.userData.isFavorite(it)) app.userData.flipFavoriteQuietly(it) }; app.ui.snack = null; go(Screen.Detail(DetailKind.FAVORITES)) },
                // songs on their way, not in the library yet: their rows look and fit like any other (4x1)
                "playlist-coming" to { val id = app.userData.createPlaylist("Songs on their way").id
                    (1..6).forEach { app.userData.meta["https://music.example.test/Audio/${"%032x".format(it)}/stream?static=true"] = "A song that is still on its way, number $it (Extended Club Mix)" to "The Very Long Named Orchestra of Somewhere"; app.userData.addToPlaylist(id, "https://music.example.test/Audio/${"%032x".format(it)}/stream?static=true") }
                    go(Screen.Detail(DetailKind.USER, id)) },
                "radio" to { go(Screen.Radio) },
                "devices" to { go(Screen.Devices) },
                "together" to { go(Screen.Together()) },
                "settings" to { go(Screen.Settings) },
                "account" to { go(Screen.Account) },
                "downloads" to { go(Screen.Downloads) },
                "np" to { go(Screen.Home); FitHooks.nav?.nowPlaying = true },
                // the same with no signal, whatever the machine's own line is: its chip stands right under the artist (26 Dec)
                "np-no-signal" to { FitHooks.signal = com.ipodemu.playback.SignalState.OFFLINE; app.player.refreshSignal(); go(Screen.Home); FitHooks.nav?.nowPlaying = true },
                // the words of the DJ in the box over the quality label (4w4)
                "np-talk" to { go(Screen.Home); FitHooks.nav?.nowPlaying = true; com.ipodemu.player.DjStatus.now.speaks("Good evening, starting with a long song by somebody with quite a long name") },
                // a station's adverts with a song over them: the break's chip and the way back to the radio (4m4)
                "np-ad-break" to { go(Screen.Home); FitHooks.breakOn = station; FitHooks.nav?.nowPlaying = true },
                "np-simple-ad-break" to { com.ipodemu.player.NpView.set(app.prefs, true); go(Screen.Home); FitHooks.breakOn = station; FitHooks.nav?.nowPlaying = true },
                // the Simple view (4u9): its top, then as it goes to the words and to the song's own buttons when the DJ is asked for them
                "np-simple" to { com.ipodemu.player.NpView.set(app.prefs, true); go(Screen.Home); FitHooks.nav?.nowPlaying = true },
                "np-simple-lyrics" to { com.ipodemu.player.NpView.set(app.prefs, true); go(Screen.Home); FitHooks.nav?.nowPlaying = true; app.ui.djPart = "lyrics" },
                "np-simple-info" to { com.ipodemu.player.NpView.set(app.prefs, true); go(Screen.Home); FitHooks.nav?.nowPlaying = true; app.ui.djPart = "info" },
                // the "Added … to liked songs" toast: its Undo was squeezed to "Und" (owner, 20 Dec, 3j0)
                "toast" to { go(Screen.Home); app.ui.say("Added “Habits (Stay High) (Some Long Remix Name)” to liked songs", "Undo") {} },
                // music on another device: the strip above the tabs, with a long device name and a long song (3k1)
                "other-device" to { go(Screen.Home); app.connect.fitShow(listOf(com.ipodemu.library.JellyfinConnect.Session("s1", "The old laptop in the kitchen beside the window", "FLACie Web", "me", isSelf = false,
                    controllable = true, itemId = "a1", title = songs[0].title, artist = "Someone with quite a long name feat. Somebody Else", positionMs = 62_000, durationMs = 3_725_000, paused = false, queue = emptyList(), queueIndex = 0))) },
            )
            if (presses) found += walkPresses(size, app, pages.filter { pressAsked == "all" || it.first in pressAsked.orEmpty().split(",") })
            else if (pops) found += walkPops(size, app, songs, list.id, online, offSize)
            else run {
                val d = app.resources.displayMetrics
                for ((page, open) in pages) {
                    rule.runOnUiThread { com.ipodemu.player.NpView.set(app.prefs, false); com.ipodemu.player.DjStatus.now.speaks(null); com.ipodemu.player.DjStatus.now.listening(); com.ipodemu.player.DjStatus.now.done(); FitHooks.nav?.nowPlaying = false; app.ui.snack = null; app.ui.recogniseOpen = false; app.connect.fitShow(emptyList()); FitHooks.breakOn = null; if (FitHooks.signal != null) { FitHooks.signal = null; app.player.refreshSignal() } }
                    rule.waitForIdle()
                    rule.runOnUiThread { open() }
                    rule.mainClock.advanceTimeBy(1500)
                    try { rule.waitForIdle() } catch (e: Throwable) { com.ipodemu.player.NpView.set(app.prefs, false); throw AssertionError("$size: $page never comes to rest: ${e.message?.take(600)}", e) }   // (the Simple view left on made the tests after it red too)
                    if (page == "dj-mic-why") {
                        val mic = PhoneFit.button(rule.onAllNodes(isRoot(), useUnmergedTree = true).fetchSemanticsNodes(atLeastOneRootRequired = true), "Talk to the DJ") ?: throw AssertionError("$size: no mic on Search")
                        rule.runOnUiThread { mic.config[SemanticsActions.OnClick].action?.invoke() }
                        rule.mainClock.advanceTimeBy(1500); rule.waitForIdle()
                    }
                    var roots = rule.onAllNodes(isRoot(), useUnmergedTree = true).fetchSemanticsNodes(atLeastOneRootRequired = true)
                    // what the page is for is on it, else nothing was looked at
                    if (dj) (when (page) { "dj-listening" -> com.ipodemu.playback.MicTurn.LISTENING; "dj-mic-why" -> "Not now"; else -> "long drive home" }).let { want ->
                        if (roots.flatMap { PhoneFit.all(it) }.none { want in PhoneFit.name(it) }) throw AssertionError("$size: $page does not show \"$want\"") }
                    val ctx = PhoneFit.Ctx(page, d.density, d.widthPixels.toFloat(), d.heightPixels.toFloat())
                    // Now Playing covers the page: only what is in it is seen (the page under it stays in the screen reader's tree)
                    if (page.startsWith("np")) roots.flatMap { PhoneFit.all(it) }.let { all -> all.firstOrNull { PhoneFit.name(it) == "\"Back to the start of the song\"" } ?: all.firstOrNull { PhoneFit.name(it) == "\"Close Now Playing\"" } }?.let { roots = listOf(PhoneFit.screenOf(it, ctx)) }
                    if (page.startsWith("listen")) roots.flatMap { PhoneFit.all(it) }.firstOrNull { PhoneFit.name(it) == "\"Close\"" }.let {
                        roots = listOf(PhoneFit.screenOf(it ?: throw AssertionError("$size: $page is not open"), ctx)) }
                    if (page == "other-device" && roots.flatMap { PhoneFit.all(it) }.none { "Listening on" in PhoneFit.name(it) }) throw AssertionError("$size: the strip of the other device is not on the page")
                    if (page.endsWith("ad-break") && roots.flatMap { PhoneFit.all(it) }.none { "Ad break" in PhoneFit.name(it) }) throw AssertionError("$size: $page does not show the ad break")
                    if (page == "playlist-coming" && roots.flatMap { PhoneFit.all(it) }.none { "still on its way" in PhoneFit.name(it) }) throw AssertionError("$size: the songs on their way are not on the page")
                    found += PhoneFit.check(roots, ctx); shot(size, page)
                    for (r in roots) for (f in PhoneSizes.faults(PhoneFit.units(r, d.density))) wrongSize += "$page | $f"
                    offSize += offSizes(page, roots)   // every page as drawn, not only its source (3t3, as the web reads its drawn pages)
                }
                if (dj) { rule.runOnUiThread { status.listening(); status.done(); com.ipodemu.player.NpView.set(app.prefs, false) }
                    found += walkPops(size, app, songs, list.id, online, offSize, setOf("DJ", "the DJ and this song", "player, DJ")) }
            }
        }
        if (offSize.isNotEmpty()) throw AssertionError("$size: text off the shared sizes:\n" + offSize.distinct().joinToString("\n"))
        File("build/fit-phone").apply { mkdirs() }.let { File(it, "sizes-$size.txt").writeText(wrongSize.distinct().joinToString("\n")) }   // (4t2: listed, not yet a reason to fail)
        if (gate && !presses) gate(size, found, found)
        return found
    }

    /**
     * Every button of every page pressed by a finger and let go, the clock moved on one frame (16 ms) at a time and the screen read after each. The library's
     * server does not exist here, so whatever waits for an answer shows as "nothing". Written to app/build/fit-phone/<size>.txt as page | button | frames.
     */
    private fun walkPresses(size: String, app: App, pages: List<Pair<String, () -> Unit>>): List<String> {
        val lines = ArrayList<String>(); val late = ArrayList<String>(); val seen = HashSet<String>()
        // (these end the session or empty something: they ask first, and are pressed by their own tests)
        val leave = Regex("sign out|sign in|log out|delete|remove account|clear|reset", RegexOption.IGNORE_CASE)
        fun roots() = rule.onAllNodes(isRoot(), useUnmergedTree = true).fetchSemanticsNodes(atLeastOneRootRequired = true)
        fun picture(): Pair<IntArray, Int> {
            var out = IntArray(0); var wide = 0
            rule.runOnUiThread {
                val views = android.view.inspector.WindowInspector.getGlobalWindowViews().filter { it.width > 0 && it.height > 0 }
                val all = android.graphics.Bitmap.createBitmap(views.maxOf { it.width }, views.maxOf { it.height }, android.graphics.Bitmap.Config.ARGB_8888)
                val canvas = android.graphics.Canvas(all)
                for (v in views) { val at = IntArray(2); v.getLocationOnScreen(at); canvas.save(); canvas.translate(at[0].toFloat(), at[1].toFloat()); v.draw(canvas); canvas.restore() }
                wide = all.width; out = IntArray(all.width * all.height); all.getPixels(out, 0, all.width, 0, 0, all.width, all.height); all.recycle()
            }
            return out to wide
        }
        // how many points differ, inside the button's own frame or outside it
        fun differ(a: Pair<IntArray, Int>, b: Pair<IntArray, Int>, r: androidx.compose.ui.geometry.Rect, inside: Boolean): Int {
            if (a.first.size != b.first.size) return Int.MAX_VALUE
            var n = 0
            for (i in a.first.indices) if (a.first[i] != b.first[i]) { val x = i % a.second; val y = i / a.second
                if ((x >= r.left - 6 && x <= r.right + 6 && y >= r.top - 6 && y <= r.bottom + 6) == inside) n++ }
            return n
        }
        fun open(what: () -> Unit) {
            // (whatever a press opened over the pages is closed again, by its name: one left open and every later press lands under it)
            rule.runOnUiThread { app.player.pause(); app.ui.javaClass.methods.filter { it.name.matches(Regex("set[A-Za-z]+Open")) && it.parameterTypes.contentEquals(arrayOf(java.lang.Boolean.TYPE)) }.forEach { it.invoke(app.ui, false) }
                FitHooks.nav?.nameDialog = null; FitHooks.nav?.sheet = null; FitHooks.nav?.nowPlaying = false; app.ui.snack = null; app.ui.recogniseOpen = false; app.connect.fitShow(emptyList()) }
            rule.mainClock.advanceTimeBy(300); rule.runOnUiThread { what() }; rule.mainClock.advanceTimeBy(1500)
        }
        val high = app.resources.displayMetrics.heightPixels; val dp = app.resources.displayMetrics.density
        fun frame() { rule.mainClock.advanceTimeByFrame(); rule.runOnUiThread { }; org.robolectric.Shadows.shadowOf(android.os.Looper.getMainLooper()).idle() }
        fun buttons(page: String): List<SemanticsNode> {
            var rs = roots()
            if (page.startsWith("np")) rs.flatMap { PhoneFit.all(it) }.firstOrNull { PhoneFit.name(it) == "\"Back to the start of the song\"" }?.let {
                rs = listOf(PhoneFit.screenOf(it, PhoneFit.Ctx(page, app.resources.displayMetrics.density, app.resources.displayMetrics.widthPixels.toFloat(), high.toFloat()))) }
            val all = rs.flatMap { PhoneFit.all(it) }.filter { it.config.getOrNull(SemanticsActions.OnClick) != null && it.config.getOrNull(SemanticsProperties.Disabled) == null
                && it.boundsInRoot.width > 8 && it.boundsInRoot.height > 8 && it.boundsInRoot.center.y < high && !leave.containsMatchIn(PhoneFit.name(it)) }
            // (one with only its edge in view comes at the next scroll, whole: of a ⋮ cut off by the player bar the check saw 14 dp of empty rim, where the press shows last,
            // and called 11 buttons late that answer in the second frame like all others; 28 Dec, 4w0)
                .filter { it.boundsInRoot.height >= it.size.height * 0.75f && it.boundsInRoot.width >= it.size.width * 0.75f }
            // what lies under the player bar or the tabs is theirs to press, not the row's: its middle belongs to the one drawn last
            return all.filterIndexed { i, b -> all.drop(i + 1).none { o -> o.boundsInRoot.contains(b.boundsInRoot.center) && generateSequence(o.parent) { it.parent }.none { it.id == b.id } } }
        }
        fun key(n: SemanticsNode) = PhoneFit.name(n) + " " + (n.size.width / dp).toInt() + "x" + (n.size.height / dp).toInt()
        // (the clock stands still between frames: what a press starts may turn for ever, and a test that waits for rest never ends)
        rule.mainClock.autoAdvance = false
        val out = File(File("build/fit-phone").apply { mkdirs() }, "$size.txt")
        for ((page, what) in pages) {
            out.writeText(lines.joinToString("\n") + "\n"); open(what)
            for (screenful in 0..6) {
                // (the page is read again after every press: a press can change what stands on it. Of rows and letters that are all alike, three)
                val alike = HashMap<String, Int>()
                for (turn in 0 until 60) {
                    val n = buttons(page).firstOrNull { b -> val row = b.size.width > 280 * dp || PhoneFit.name(b).length <= 3
                        (!row || (alike["${b.size}"] ?: 0) < 3) && seen.add(key(b)).also { new -> if (new && row) alike.merge("${b.size}", 1, Int::plus) } } ?: break
                    val k = key(n)
                    val at = n.boundsInRoot; val node = rule.onNode(androidx.compose.ui.test.SemanticsMatcher("the button") { it.id == n.id }, useUnmergedTree = true)
                    val still = picture(); frame(); val moving = differ(still, picture(), at, true) > 0
                    var shown = -1; var did = -1; var own = false
                    try {
                        node.performTouchInput { down(center) }
                        for (f in 1..12) { frame(); if (differ(still, picture(), at, true) > 0) { shown = f; break } }
                        val held = picture()
                        node.performTouchInput { up() }
                        for (f in 1..30) { frame(); if (differ(held, picture(), at, false) > 0) { did = f; break } }
                        if (did < 0) own = differ(still, picture(), at, true) > 0
                    } catch (e: Throwable) {
                        // (a thing that fades away can't be drawn without a graphics card: it is moving, which is the answer. A field with half its height off the screen can't be touched)
                        if ("drawRenderNode" in e.message.orEmpty()) did = 1 else { lines += "$page | $k | could not be pressed: ${e.message?.lineSequence()?.first()?.take(80)}"; open(what); for (i in 0 until screenful) scrollOn(::roots, high); continue }
                    }
                    val line = "$page | $k | " + (if (moving) "moves by itself" else if (shown < 0) "press not shown" else "press in frame $shown") + " | " + (if (own) "changed itself" else if (did < 0) "nothing in half a second" else "frame $did")
                    lines += line; if (!moving && (shown < 0 || shown > 2)) late += line
                    open(what); for (i in 0 until screenful) scrollOn(::roots, high)
                }
                if (!scrollOn(::roots, high)) break
            }
        }
        out.writeText(lines.joinToString("\n") + "\n")
        println("$size: ${lines.size} buttons, ${late.size} whose press shows late or not")
        return emptyList()
    }
    private fun scrollOn(roots: () -> List<SemanticsNode>, high: Int): Boolean {
        val l = roots().flatMap { PhoneFit.all(it) }.firstOrNull { n -> n.size.height > high / 2 && n.config.getOrNull(SemanticsProperties.VerticalScrollAxisRange)?.let { it.value() < it.maxValue() - 1f } == true
            && n.config.getOrNull(SemanticsActions.ScrollBy) != null } ?: return false
        rule.runOnUiThread { l.config[SemanticsActions.ScrollBy].action?.invoke(0f, l.size.height * .7f) }
        rule.mainClock.advanceTimeBy(600); return true
    }

    /** The drawn words in a size of their own. What is typed stays 16, and a heading (the serif, or from 18 up) has its own; a line too long may be a
     *  step down (NoCut.FLOOR). */
    private fun offSizes(page: String, roots: List<SemanticsNode>): List<String> {
        val shared = listOf(KitTokens.LABEL, KitTokens.SMALL, KitTokens.BODY)
        val out = ArrayList<String>()
        fun look(n: SemanticsNode) {
            if (n.config.contains(SemanticsActions.SetText)) return
            val read = n.config.getOrNull(SemanticsActions.GetTextLayoutResult)?.action
            if (read != null) {
                val results = ArrayList<TextLayoutResult>(); read(results)
                results.firstOrNull()?.layoutInput?.let { i ->
                    val s = i.style.fontSize
                    // with the phone's bigger letters a word too long for its line gives way, never under its own usual size (wordFit in NoCut.kt, TabWord); at the usual letters every size counts
                    if (i.density.fontScale > 1f && s.isSp && s.value * i.density.fontScale >= KitTokens.LABEL * NoCut.FLOOR - .05f) return@let
                    // the hint in a search field stands in the size that is typed there
                    if (s.value == 16f && i.text.text.startsWith("Search")) return@let
                    if (s.isSp && s.value < 18f && i.style.fontFamily != DesignFonts.serif && shared.none { abs(s.value - it) < .05f || abs(s.value - it * NoCut.FLOOR) < .05f })
                        out += "$page: ${s.value} sp \"${i.text.text.take(40)}\""
                }
            }
            n.children.forEach(::look)
        }
        rule.runOnUiThread { roots.forEach(::look) }
        return out
    }

    /** Writes the list and fails on any problem not in the baseline (which stays empty: 3g7). */
    private fun gate(size: String, found: List<String>, lines: List<String>) {
        val out = File("build/fit-phone").apply { mkdirs() }
        File(out, "$size.txt").writeText(lines.joinToString("\n") + "\n")
        val known = javaClass.getResourceAsStream("/fit-phone-baseline.txt")?.bufferedReader()?.readLines()?.map { it.trim() }?.filter { it.isNotEmpty() && !it.startsWith("#") }?.toSet() ?: emptySet()
        val fresh = lines.filterIndexed { i, _ -> found[i] !in known }
        println("fit-phone $size: ${found.size} problems, ${fresh.size} new\n  " + fresh.joinToString("\n  "))
        if (fresh.isNotEmpty()) throw AssertionError("fit-phone $size: ${fresh.size} problems (list in app/build/fit-phone/$size.txt): " + fresh.joinToString(" | "))   // (one line: GitHub's note keeps only the first)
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
