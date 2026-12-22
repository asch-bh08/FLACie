package com.ipodemu.player

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleRegistry
import kotlinx.coroutines.awaitCancellation
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File

/** 3u5: a timer that only feeds a screen stops when the phone is locked or the app is left, and starts afresh when it is seen again. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class SeenEffectTest {
    @get:Rule(order = 0) val screen = BareScreen()
    @get:Rule(order = 1) val rule = createComposeRule()

    private class Owner : LifecycleOwner {
        val reg = LifecycleRegistry(this)
        override val lifecycle: Lifecycle get() = reg
    }

    @Test fun itRunsOnlyWhileSeenAndStartsAfresh() {
        val owner = Owner(); var starts = 0; var running = false
        rule.runOnUiThread { owner.reg.currentState = Lifecycle.State.RESUMED }
        rule.setContent {
            CompositionLocalProvider(LocalLifecycleOwner provides owner) {
                SeenEffect(Unit) { starts++; running = true; try { awaitCancellation() } finally { running = false } }
            }
        }
        rule.waitForIdle(); assertEquals(1, starts); assertTrue(running)
        rule.runOnUiThread { owner.reg.currentState = Lifecycle.State.CREATED }   // the screen goes off
        rule.waitForIdle(); assertTrue("it went on with the screen off", !running)
        rule.runOnUiThread { owner.reg.currentState = Lifecycle.State.RESUMED }
        rule.waitForIdle(); assertEquals(2, starts); assertTrue(running)
    }
}

/** No screen brings back a timer that runs in the pocket: a LaunchedEffect with a delay() loop is either a [SeenEffect] or on this list with its reason. */
class ScreenTimerLintTest {
    private val may = mapOf(
        "DjMicUi.kt" to "listening to the DJ's answer goes on until its own limit",
        "LivingSleeve.kt" to "the next songs' waves are read ahead while the music plays",
    )

    @Test fun everyScreenTimerStopsOffTheScreen() {
        val bad = ArrayList<String>()
        for (f in File("src/main/java/com/ipodemu/player").listFiles()!!.filter { it.extension == "kt" && it.name != "SeenEffect.kt" }) {
            val s = f.readText()
            for (m in Regex("""LaunchedEffect\([^\n]*?\) \{""").findAll(s)) {
                var depth = 1; var i = m.range.last + 1
                while (i < s.length && depth > 0) { if (s[i] == '{') depth++ else if (s[i] == '}') depth--; i++ }
                val body = s.substring(m.range.last + 1, i)
                if (Regex("""while ?\((true|isActive)\)""").containsMatchIn(body) && Regex("""\bdelay\(""").containsMatchIn(body) &&
                    !body.contains("repeatOnLifecycle") && !body.contains("isAtLeast(")) bad.add("${f.name}:${s.substring(0, m.range.first).count { it == '\n' } + 1}")
            }
        }
        // one each: a second one in the same file is a new one
        for (f in may.keys) bad.indexOfFirst { it.startsWith("$f:") }.let { if (it >= 0) bad.removeAt(it) }
        assertTrue("These timers go on with the screen off (use SeenEffect): $bad", bad.isEmpty())
    }
}
