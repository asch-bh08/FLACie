package com.ipodemu.player

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.focus.FocusManager
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.input.InputModeManager
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.test.down
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.click
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** 3z5 (23 Dec): "Lyrics late" held down goes on until it is let go, also when the button gets or loses the focus as the finger comes down (after a key, a headset's button). */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w412dp-h915dp")
@OptIn(androidx.compose.ui.ExperimentalComposeUiApi::class)   // asking for keys instead of touch is still marked experimental
class LyricsHeldButtonTest {
    @get:Rule(order = 0) val screen = BareScreen()
    @get:Rule(order = 1) val rule = createComposeRule()
    private var steps by mutableIntStateOf(0)
    private lateinit var focus: FocusManager
    private lateinit var input: InputModeManager

    private fun open() { rule.setContent { focus = LocalFocusManager.current; input = LocalInputModeManager.current; LyricsSyncButton("Lyrics late", "Sooner", held = true) { steps++ } }; rule.waitForIdle() }
    private fun hold(meanwhile: () -> Unit = {}) {
        rule.mainClock.autoAdvance = false
        rule.onNodeWithText("Lyrics late").performTouchInput { down(center) }
        rule.mainClock.advanceTimeBy(200); rule.runOnUiThread(meanwhile); rule.mainClock.advanceTimeBy(1500)
        rule.onNodeWithText("Lyrics late").performTouchInput { up() }
        rule.mainClock.advanceTimeBy(100); val then = steps; rule.mainClock.advanceTimeBy(1000)
        assertTrue("$then steps in 1.7 s", then in 6..14); assertEquals("it stops when let go", then, steps)
    }

    @Test fun aPressIsOneStep() { open(); rule.onNodeWithText("Lyrics late").performTouchInput { click() }; rule.waitForIdle(); assertEquals(1, steps) }
    @Test fun heldItGoesOn() { open(); hold() }
    @Test fun theFocusComingDoesNotEndIt() { open(); hold { input.requestInputMode(InputMode.Keyboard); assertTrue("the button got the focus", focus.moveFocus(FocusDirection.Next)) } }
    @Test fun theFocusGoingDoesNotEndIt() { open(); rule.runOnUiThread { input.requestInputMode(InputMode.Keyboard); assertTrue(focus.moveFocus(FocusDirection.Next)) }; hold { focus.clearFocus(true) } }
}
