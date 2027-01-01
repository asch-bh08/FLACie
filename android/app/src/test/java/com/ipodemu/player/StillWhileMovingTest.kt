package com.ipodemu.player

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** What moves is read where it is drawn or placed (4t4): a chip that fills and a row that follows the finger are not composed again in every frame of it. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class StillWhileMovingTest {
    @get:Rule(order = 0) val screen = BareScreen()
    @get:Rule(order = 1) val rule = createComposeRule()

    /** Counts how often the piece it is given to is composed: a composed modifier is made anew each time. */
    private class Count { var n = 0; val modifier = Modifier.composed { n++; Modifier } }

    @Test fun aChipIsNotComposedAgainWhileItFills() {
        rule.mainClock.autoAdvance = false
        var on by mutableStateOf(false); val c = Count()
        rule.setContent { SmallButton("House", {}, c.modifier, selected = on, icon = Glyph.CHECK) }
        repeat(5) { rule.mainClock.advanceTimeByFrame() }
        c.n = 0
        rule.runOnUiThread { on = true }
        repeat(40) { rule.mainClock.advanceTimeByFrame(); rule.waitForIdle() }
        println("chip composed ${c.n} times in 40 frames")
        assertTrue("it heard that it was chosen", c.n > 0)
        assertTrue("composed ${c.n} times while it filled", c.n <= 4)
    }

    @Test fun aRowIsNotComposedAgainWhileItFollowsTheFinger() {
        val c = Count(); var did = 0
        val act = SwipeAction("Play next", Glyph.NEXT, { Color.Blue }) { did++ }
        rule.setContent { Box(Modifier.testTag("row")) { SwipeRow(right = act, left = act, modifier = c.modifier) { Box(Modifier.fillMaxWidth().height(56.dp)) } } }
        rule.waitForIdle(); c.n = 0
        rule.onNodeWithTag("row").performTouchInput { down(Offset(20f, 20f)); repeat(30) { moveBy(Offset(6.dp.toPx(), 0f)) }; up() }
        rule.waitForIdle()
        println("row composed ${c.n} times in a swipe")
        assertTrue("the swipe did its thing", did == 1)
        // (as the colour comes, as it is far enough, let go, and as it is back)
        assertTrue("composed ${c.n} times in one swipe", c.n in 1..8)
    }
}
