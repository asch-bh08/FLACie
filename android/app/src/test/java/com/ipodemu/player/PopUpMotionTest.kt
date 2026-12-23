package com.ipodemu.player

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.unit.dp
import com.ipodemu.App
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** The shared motion, frame by frame (3f7, 23 Dec): what it costs while it runs, and that it can turn back halfway. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class PopUpMotionTest {
    @get:Rule(order = 0) val screen = BareScreen()
    @get:Rule(order = 1) val rule = createComposeRule()
    private val was = Tweaks.motion
    @Before fun on() { Tweaks.motion = true; rule.mainClock.autoAdvance = false }
    @After fun back() { Tweaks.motion = was }
    private fun frames(n: Int, each: () -> Unit = {}) = repeat(n) { rule.mainClock.advanceTimeByFrame(); rule.waitForIdle(); each() }

    /** The sheet and its rows are composed when it opens, not again in every frame of its motion. */
    @Test fun aMenuIsNotComposedAgainWhileItOpensAndCloses() {
        var composed = 0; var spec by mutableStateOf<SheetSpec?>(null)
        val colours = SheetColours({ Color.Black }, { Color.Black }, { Color.White }, Color.White, Color.White, Color.White, Color.White)
        val made = SheetSpec("Song", null, emptyList(), body = { SideEffect { composed++ }; Box(Modifier.size(10.dp).testTag("body")) })
        rule.setContent { CompositionLocalProvider(LocalApp provides RuntimeEnvironment.getApplication() as App) { Sheet(spec, {}, colours) } }
        frames(2); rule.runOnUiThread { spec = made }; frames(40)
        assertEquals(1, rule.onAllNodesWithTag("body").fetchSemanticsNodes().size)
        assertTrue("composed $composed times while it opened", composed in 1..4)
        composed = 0; rule.runOnUiThread { spec = null }; frames(40)
        assertTrue("composed $composed times while it closed", composed <= 3)
        assertEquals(0, rule.onAllNodesWithTag("body").fetchSemanticsNodes().size)
    }

    /** Closed while it still opens, it goes back from where it is: never to its full size first. */
    @Test fun halfOpenItTurnsBack() {
        lateinit var pop: PopMove; var gone = false
        rule.setContent { pop = rememberPopMove { gone = true } }
        frames(6); val half = pop.u.value; assertTrue("half open: $half", half > .05f && half < .95f)
        rule.runOnUiThread { pop.close() }
        var most = 0f; frames(20) { most = maxOf(most, pop.u.value) }
        assertTrue("it grew to $most after it was closed at $half", most <= half + .12f); assertEquals(0f, pop.u.value, .001f); assertTrue(gone)
    }

    /** A page over the app stays until it has faded, takes nothing with it, and opened again starts afresh. */
    @Test fun aWholePageComesAndGoes() {
        var shown by mutableStateOf(false); var made = 0
        rule.setContent { PageOver(shown) { remember { ++made }; Box(Modifier.size(10.dp).testTag("page")) } }
        fun there() = rule.onAllNodesWithTag("page").fetchSemanticsNodes().size
        frames(3); assertEquals(0, there())
        rule.runOnUiThread { shown = true }; frames(40); assertEquals(1, there())
        rule.runOnUiThread { shown = false }; frames(3); assertEquals("still fading", 1, there())
        rule.runOnUiThread { shown = true }; frames(3); assertEquals("one page, a new one", 1, there()); assertEquals(2, made)
        rule.runOnUiThread { shown = false }; frames(30); assertEquals(0, there())
    }
}
