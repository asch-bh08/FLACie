package com.ipodemu.player

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** 24 Dec: a press on the player bar while Now Playing still shrinks into it was lost, or met the closing player's own button. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class PressWhileClosingTest {
    @get:Rule(order = 0) val screen = BareScreen()
    @get:Rule(order = 1) val rule = createComposeRule()
    private var bar = 0; private var pause = 0; private var player = 0
    private var closing by mutableStateOf(false)

    private fun page() {
        val spot = Spot()
        rule.setContent {
            Box(Modifier.testTag("all").fillMaxSize()) {
                Box(Modifier.offset(10.dp, 300.dp).size(280.dp, 60.dp).spot(spot).clickable { bar++ }) { Box(Modifier.offset(220.dp, 0.dp).size(60.dp).clickable { pause++ }) }
                if (closing) Box(Modifier.fillMaxSize().clickable { player++ })
                PressWhileClosing({ closing }) { spot.rect() }
            }
        }
        rule.runOnIdle { closing = true }; rule.waitForIdle()
    }
    private fun press(x: Float, y: Float = 330f, by: Float = 0f) = rule.onNodeWithTag("all").performTouchInput { val d = density; down(Offset(x * d, y * d)); if (by != 0f) { advanceEventTime(30); moveTo(Offset(x * d, (y + by) * d)) }; advanceEventTime(40); up() }
    private fun closed() { rule.runOnIdle { closing = false }; rule.mainClock.advanceTimeBy(500); rule.waitForIdle() }

    @Test fun theBarGetsItAsSoonAsThePlayerIsGone() { page(); press(60f); rule.waitForIdle(); assertEquals(listOf(0, 0, 0), listOf(bar, pause, player)); closed(); assertEquals(listOf(1, 0, 0), listOf(bar, pause, player)) }
    @Test fun aButtonInTheBarGetsItsOwn() { page(); press(260f); closed(); assertEquals(listOf(0, 1, 0), listOf(bar, pause, player)) }
    @Test fun aPullIsNoPress() { page(); press(60f, by = -25f); closed(); assertEquals(listOf(0, 0, 0), listOf(bar, pause, player)) }
    @Test fun afterwardsTheBarIsItselfAgain() { page(); closed(); press(60f); rule.waitForIdle(); assertEquals(1, bar) }
}
