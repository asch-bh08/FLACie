package com.ipodemu.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
import com.ipodemu.player.BareScreen
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.ParameterizedRobolectricTestRunner
import org.robolectric.annotation.Config

/** Scratch, never landed: does a page that draws nothing hang now and then, and one that draws something never? */
@RunWith(ParameterizedRobolectricTestRunner::class)
@Config(sdk = [34])
class ZLoopDrawnTest(val n: Int) {
    companion object { @JvmStatic @ParameterizedRobolectricTestRunner.Parameters(name = "{0}") fun all() = (1..500).map { arrayOf<Any>(it) } }
    @get:Rule(order = 0) val screen = BareScreen()
    @get:Rule(order = 1) val rule = createComposeRule()
    @Test fun opens() { rule.setContent { Box(Modifier.size(20.dp)) }; rule.waitForIdle() }
}
