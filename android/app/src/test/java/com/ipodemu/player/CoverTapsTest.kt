package com.ipodemu.player

import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** Home's big cover (4b1): one tap plays, two spin, a slide turns the half circle, and none is taken for another. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class CoverTapsTest {
    @get:Rule(order = 0) val screen = BareScreen()
    @get:Rule(order = 1) val rule = createComposeRule()
    private var firsts = 0; private var plays = 0; private var spins = 0; private var turns = 0

    private fun cover(spin: Boolean = true) {
        rule.mainClock.autoAdvance = false
        rule.setContent {
            // the half circle round it takes a sideways slide before its covers see it (InfinityPair)
            Box(Modifier.pointerInput(Unit) { awaitEachGesture {
                val d = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial); var on = false
                while (true) { val c = awaitPointerEvent(PointerEventPass.Initial).changes.first(); if (!c.pressed) break; if (kotlin.math.abs(c.position.x - d.position.x) > viewConfiguration.touchSlop) { if (!on) turns++; on = true; c.consume() } }
            } }) { Box(Modifier.testTag("cover").size(110.dp).coverTaps("Play", "Spin to a random one", { firsts++ }, { plays++ }, if (spin) ({ spins++; Unit }) else null)) }
        }
        rule.mainClock.advanceTimeBy(100)
    }
    private fun tap() = rule.onNodeWithTag("cover").performTouchInput { down(center); advanceEventTime(40); up() }
    private fun after(ms: Long) { rule.mainClock.advanceTimeBy(ms); rule.waitForIdle() }
    private fun saw(what: String, first: Int, play: Int, spin: Int) = assertEquals(what, listOf(first, play, spin), listOf(firsts, plays, spins))

    @Test fun oneTapReadiesTheSongAtOnceAndPlaysOnceNoSecondCame() {
        cover(); tap(); after(60); saw("right after the tap", 1, 0, 0); after(500); saw("after the double tap time", 1, 1, 0)
    }

    @Test fun twoTapsSpinAndNeverPlay() {
        cover(); tap(); after(120); tap(); after(800); assertEquals(1, spins); assertEquals(0, plays)
    }

    @Test fun aSlowSecondTapIsTwoSingleOnes() {
        cover(); tap(); after(600); tap(); after(600); assertEquals(2, plays); assertEquals(0, spins)
    }

    @Test fun aTurnThatStartsOnTheCoverIsNoTap() {
        cover(); rule.onNodeWithTag("cover").performTouchInput { down(center); repeat(6) { moveBy(Offset(-20f, 0f)) }; up() }; after(800)
        assertEquals(1, turns); saw("a slide", 0, 0, 0)
    }

    @Test fun withNothingToSpinATapPlaysAtOnce() { cover(spin = false); tap(); after(60); saw("one cover only", 1, 1, 0) }

    @Test fun bothAreNamedForAScreenReader() {
        cover(); val c = rule.onNodeWithTag("cover").fetchSemanticsNode().config
        assertEquals("Play", c.getOrNull(SemanticsActions.OnClick)?.label)
        val named = c.getOrNull(SemanticsActions.CustomActions).orEmpty(); assertTrue(named.map { it.label } == listOf("Play", "Spin to a random one"))
        rule.runOnIdle { named[1].action() }; assertEquals(1, spins)
    }
}
