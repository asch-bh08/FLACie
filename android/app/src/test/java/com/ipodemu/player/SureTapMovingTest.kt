package com.ipodemu.player

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.graphicsLayer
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

/** The profile button takes a tap while its page is still sliding in (owner, 21 Dec, 3t8: "…"). */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class SureTapMovingTest {
    @get:Rule(order = 0) val screen = BareScreen()
    @get:Rule(order = 1) val rule = createComposeRule()
    private val slid = mutableFloatStateOf(0f)
    private var taps = 0

    private fun page() = rule.setContent {
        Box(Modifier.fillMaxSize().testTag("screen")) {
            Box(Modifier.graphicsLayer { translationX = slid.floatValue }) { Box(Modifier.size(56.dp).sureTap("Account") { taps++ }) }
        }
    }

    @Test fun aStillFingerOnAMovingButtonIsATap() {
        page(); rule.runOnIdle { slid.floatValue = 40f }; rule.waitForIdle()
        rule.onNodeWithTag("screen").performTouchInput { down(Offset(60f, 20f)) }
        // the page slides 40 px under the finger before it is lifted
        rule.runOnIdle { slid.floatValue = 0f }; rule.waitForIdle()
        rule.onNodeWithTag("screen").performTouchInput { move(); up() }
        rule.runOnIdle { assertEquals(1, taps) }
    }

    @Test fun aFlickThatStartsOnItIsNot() {
        page()
        rule.onNodeWithTag("screen").performTouchInput { down(Offset(20f, 20f)); moveBy(Offset(0f, 60f)); up() }
        rule.runOnIdle { assertEquals(0, taps) }
    }

    @Test fun everyOneOfTenQuickTapsCounts() {
        page()
        repeat(10) { rule.onNodeWithTag("screen").performTouchInput { down(Offset(25f, 25f)); moveBy(Offset(6f, 5f)); up() } }
        rule.runOnIdle { assertEquals(10, taps) }
    }
}
