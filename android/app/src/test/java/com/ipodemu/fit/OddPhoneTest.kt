package com.ipodemu.fit

import android.view.View
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import com.ipodemu.App
import com.ipodemu.library.DayMixes
import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import com.ipodemu.player.BareScreen
import com.ipodemu.player.FitHooks
import com.ipodemu.player.Screen
import com.ipodemu.ui.MainActivity
import org.junit.After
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
import java.util.Locale
import java.util.TimeZone

/** 4s8 (27 Dec): the real app on a phone set to Arabic, to German, to another time zone, to dark while it is open, and with 5,000 letters or emoji in Search. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class OddPhoneTest {
    @get:Rule val screen = BareScreen()
    @get:Rule val rule = createEmptyComposeRule()
    private val zone = TimeZone.getDefault(); private val said = Locale.getDefault()
    @After fun back() { TimeZone.setDefault(zone); Locale.setDefault(said) }
    private val songs = (0 until 24).map { i -> Track(path = "jellyfin:item/odd$i", title = "Song $i", artist = "Artist ${i % 4}", album = "Album ${i / 8}", albumArtist = "Artist ${i % 4}", genre = "House", trackNo = i % 8 + 1,
        discNo = 1, durationMs = 185_000L, year = 2010, isMusic = true, artKey = "odd${i / 8}", mtime = 1_700_000_000_000L - i, size = 12_345_678L, source = TrackSource.JELLYFIN) }
    private fun settle() { rule.mainClock.advanceTimeBy(1500); rule.waitForIdle() }
    private fun words() = rule.onAllNodes(SemanticsMatcher("all") { true }, useUnmergedTree = true).fetchSemanticsNodes().flatMap { n ->
        n.config.getOrNull(SemanticsProperties.Text).orEmpty().map { it.text } + n.config.getOrNull(SemanticsProperties.ContentDescription).orEmpty() }

    /** [say]: the phone's language, set as Android sets it, and told to the app as it tells it. */
    private fun open(q: String = "w411dp-h914dp-420dpi", say: Locale? = null, font: Float = 1f, then: (App, MainActivity) -> Unit) {
        RuntimeEnvironment.setQualifiers(q); RuntimeEnvironment.setFontScale(font)
        val app = RuntimeEnvironment.getApplication() as App
        if (say != null) { Locale.setDefault(say); app.onConfigurationChanged(app.resources.configuration) }
        app.prefs.welcomed = true; app.prefs.adminGuided = true; app.prefs.miniSwipeHinted = true; app.ui.setLogin("account")
        org.robolectric.Shadows.shadowOf(app).grantPermissions(android.Manifest.permission.POST_NOTIFICATIONS)
        // battery saver rests what moves by itself (the mood tiles' glow, which never ends): a test can only wait for a page that comes to rest
        org.robolectric.Shadows.shadowOf(app.getSystemService(android.os.PowerManager::class.java)).setIsPowerSaveMode(true)
        val c = Robolectric.buildActivity(MainActivity::class.java).setup()
        try { rule.runOnUiThread { app.library.fitShow(songs); app.player.play(songs, 0); app.player.pause() }; settle(); then(app, c.get()) } finally { c.pause().stop().destroy() }
    }

    @Test fun arabicKeepsTheSeekBarAndTheArrowsAndTheDigits() = open("ar-rEG-w411dp-h914dp-420dpi", Locale("ar", "EG")) { _, a ->
        assertEquals("ar", Locale.getDefault().language)
        assertEquals("the page is mirrored", View.LAYOUT_DIRECTION_LTR, a.window.decorView.layoutDirection)
        for (np in listOf(false, true)) {
            rule.runOnUiThread { FitHooks.nav!!.nowPlaying = np }; settle()
            val odd = words().filter { w -> w.any { it in '\u0660'..'\u0669' } }; assertTrue("other digits: $odd", odd.isEmpty())
        }
        assertEquals("3:05 44.1", "%d:%02d %.1f".format(3, 5, 44.1))
    }

    /** "1.00 kHz" loses its zeros by the dot in it: with a comma it read "1, kHz". */
    @Test fun aLanguageWithACommaReadsTheSame() = open("de-rDE-w411dp-h914dp-420dpi", Locale.GERMANY) { _, _ -> assertEquals("44.1 1,234", "%.1f %,d".format(44.1, 1234)) }

    @Test fun anotherTimeZoneMovesNoPlayAndNoTimerAndDealsNoNewMix() = open { app, _ ->
        TimeZone.setDefault(TimeZone.getTimeZone("Pacific/Auckland"))
        rule.runOnUiThread { app.userData.recordHeard("one", 100.0, 185.0); app.userData.recordHeard("two", 100.0, 185.0); app.player.setSleepTimer(30) }
        val plays = app.userData.playLog.toList().map { it.key to it.at }; val left = app.player.sleepRemainingMs; val day = DayMixes.day()
        TimeZone.setDefault(TimeZone.getTimeZone("Pacific/Honolulu")); settle()
        assertEquals(plays, app.userData.playLog.toList().map { it.key to it.at }); assertEquals(day, DayMixes.day())
        assertTrue("$left then ${app.player.sleepRemainingMs}", left - app.player.sleepRemainingMs in 0..60_000)
    }

    /** The song's ⋯ on Now Playing, its Player options, and back: at the biggest letters on the smallest phone this ended the app (27 Dec, "length=16; index=20"). */
    @Test fun nowPlayingsMenuStepByStep() = open("w320dp-h569dp-xhdpi", font = 2f) { _, _ ->
        val nav = FitHooks.nav!!; rule.runOnUiThread { nav.nowPlaying = true }; settle()
        fun press(label: String) { rule.runOnUiThread { val s = nav.sheet!!; val i = (s.items + s.tiles + listOfNotNull(s.more)).first { it.label == label }; nav.sheet = null; i.onClick() }; settle() }
        rule.onAllNodes(androidx.compose.ui.test.hasContentDescription("More options"))[0].performClick(); settle()
        repeat(3) {
            if (nav.sheet!!.items.none { it.label == com.ipodemu.player.PlayerOptions.LABEL }) press(nav.sheet!!.more!!.label)
            press(com.ipodemu.player.PlayerOptions.LABEL); assertEquals(com.ipodemu.player.PlayerOptions.LABEL, nav.sheet!!.title)
            assertTrue(words().any { "Sleep timer" in it }); rule.runOnUiThread { val b = nav.sheet!!.back!!; nav.sheet = null; b() }; settle()
        }
        assertTrue(words().isNotEmpty())
    }

    @Test fun lightAndDarkWhileOpen() = open { _, _ ->
        for (q in listOf("+night", "+notnight", "+night")) { rule.runOnUiThread { RuntimeEnvironment.setQualifiers(q) }; settle(); assertTrue(words().isNotEmpty()) }
    }

    @Test fun aPageOfLettersOrEmojiInSearch() = open { app, _ ->
        rule.runOnUiThread { FitHooks.nav!!.stack.add(Screen.Search) }; settle()
        for (t in listOf("W".repeat(5000), "word ".repeat(1000), "\uD83C\uDF89".repeat(2500), "\uD83C\uDF89", "   ")) {
            val t0 = System.nanoTime(); rule.runOnUiThread { app.ui.searchQuery = t }; settle()
            println("search of ${t.length}: ${(System.nanoTime() - t0) / 1_000_000} ms"); assertTrue(words().isNotEmpty())
        }
        assertTrue("kept: ${app.prefs.recentSearches.map { it.length }}", app.prefs.recentSearches.all { it.length <= 200 })
    }

    /** A name half typed is still there after the phone is turned, a fold opened, and big letters switched on. */
    @Test fun aHalfTypedNameLivesThroughATurnAndAFold() {
        RuntimeEnvironment.setQualifiers("w411dp-h914dp-420dpi"); val app = RuntimeEnvironment.getApplication() as App
        app.prefs.welcomed = true; app.prefs.adminGuided = true; app.ui.setLogin("account")
        val c = Robolectric.buildActivity(MainActivity::class.java).setup()
        try {
            settle(); rule.runOnUiThread { FitHooks.nav!!.nameDialog = { } }; settle()
            rule.onNode(androidx.compose.ui.test.hasSetTextAction() and androidx.compose.ui.test.hasAnySibling(androidx.compose.ui.test.hasText("New playlist"))).performTextReplacement("Half a na"); settle()
            for ((q, font) in listOf("w914dp-h411dp-land-420dpi" to 1f, "w690dp-h829dp-port-420dpi" to 1f, "w320dp-h569dp-port-xhdpi" to 2f, "w411dp-h914dp-port-420dpi" to 1f)) {
                rule.runOnUiThread { RuntimeEnvironment.setQualifiers("+$q"); RuntimeEnvironment.setFontScale(font); c.configurationChange(app.resources.configuration) }; settle()
                assertTrue(q, rule.onAllNodes(androidx.compose.ui.test.hasText("Half a na")).fetchSemanticsNodes().isNotEmpty())
            }
        } finally { c.pause().stop().destroy() }
    }

    /** Left half way through the first sign-in: the next start asks again from its beginning; left the moment the server said yes, it goes in. */
    @Test fun firstSetupLeftHalfWay() {
        RuntimeEnvironment.setQualifiers("w411dp-h914dp-420dpi"); val app = RuntimeEnvironment.getApplication() as App
        app.prefs.welcomed = true; app.prefs.adminGuided = true; app.ui.setLogin("")
        fun start(look: () -> Unit) { val c = Robolectric.buildActivity(MainActivity::class.java).setup(); try { settle(); look() } finally { c.pause().stop().destroy() } }
        start { rule.onNode(androidx.compose.ui.test.hasText("Sign in with Jellyfin")).performClick(); settle(); assertTrue(words().any { "Your Jellyfin" in it }) }
        start { assertTrue("${words()}", words().any { it == "Sign in with Jellyfin" }); assertEquals("", app.prefs.loginMode) }
    }
}
