package com.ipodemu.player

import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.FocusInteraction
import androidx.compose.foundation.interaction.PressInteraction
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** 24 Dec, 4i2: a row or a cover card knows it is pressed or focused without a coroutine of its own, and a cover still leans to the finger. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class TouchesTest {
    @get:Rule(order = 0) val screen = BareScreen()
    @get:Rule(order = 1) val rule = createComposeRule()

    @Test fun pressedWhileAnyPressIsDownAndFocusedUntilItLeaves() {
        val t = Touches(); val a = PressInteraction.Press(Offset(3f, 4f)); val b = PressInteraction.Press(Offset(5f, 6f)); val f = FocusInteraction.Focus(); val said = ArrayList<Boolean>(); t.onPress = { said += it }
        assertEquals(false, t.pressed || t.focused)
        t.tryEmit(a); assertTrue(t.pressed); assertEquals(Offset(3f, 4f), t.at)
        t.tryEmit(b); t.tryEmit(PressInteraction.Release(a)); assertTrue("the other finger is still down", t.pressed)
        t.tryEmit(PressInteraction.Cancel(b)); assertEquals(false, t.pressed); assertEquals(listOf(true, false), said)
        t.tryEmit(f); assertTrue(t.focused); t.tryEmit(FocusInteraction.Unfocus(f)); assertEquals(false, t.focused)
    }

    /** A row has no layer of its own until it is pulled, and is still pulled as before. */
    @Test fun aRowPulledSidewaysStillDoesItsAction() {
        var done = 0; val act = SwipeAction("Play next", Glyph.QUEUE, { androidx.compose.ui.graphics.Color.Blue }) { done++ }
        rule.setContent { SwipeRow(act, null) { Box(Modifier.testTag("row").size(300.dp, 60.dp)) } }
        val at = { rule.onNodeWithTag("row").fetchSemanticsNode().positionInRoot.x }
        assertEquals(0f, at(), .1f)
        rule.onNodeWithTag("row").performTouchInput { down(centerLeft); repeat(10) { moveBy(Offset(20.dp.toPx(), 0f)) } }
        rule.waitForIdle(); assertTrue("it follows the finger", at() > 60f)
        rule.onNodeWithTag("row").performTouchInput { up() }
        rule.waitForIdle(); assertEquals(1, done); assertEquals("and goes back", 0f, at(), .6f)
    }

    /** A row's heart and ⋯: the press shade in a round shape of its own, and the tap arrives. */
    @Test fun aButtonWithTheRoundShadeIsStillPressed() {
        var taps = 0
        rule.setContent { Box(Modifier.testTag("heart").size(44.dp).clickable(null, RoundShade) { taps++ }) }
        rule.onNodeWithTag("heart").performTouchInput { down(center); advanceEventTime(200); up() }
        rule.waitForIdle(); assertEquals(1, taps)
    }

    @Test fun aCoverLeansWhilePressedAndRestsAgain() {
        val was = Tweaks.motion; var t: Touches? = null; var taps = 0
        try {
            rule.runOnUiThread { Tweaks.motion = true }
            rule.setContent { val s = remember { Touches() }; t = s; Box(Modifier.testTag("card").size(100.dp).pressLift(s).clickable(s, null) { taps++ }) }
            rule.waitForIdle(); assertNull("nothing until it is touched", t!!.lean)
            rule.onNodeWithTag("card").performTouchInput { down(center) }
            rule.mainClock.advanceTimeBy(1500); rule.waitForIdle()
            assertTrue(t!!.pressed); assertNotNull(t!!.lean); assertEquals(1f, t!!.lean!!.value, .02f)
            rule.onNodeWithTag("card").performTouchInput { up() }
            rule.mainClock.advanceTimeBy(1500); rule.waitForIdle()
            assertEquals(false, t!!.pressed); assertEquals(0f, t!!.lean!!.value, .02f); assertEquals("the tap still arrives", 1, taps)
        } finally { rule.runOnUiThread { Tweaks.motion = was } }
    }
}
