package com.ipodemu.player

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.InspectableValue
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Only a line that rolls carries the marquee (24 Dec, 4i2): on every line of a list it cost a layer and a coroutine each as the row came in. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class RollingLineTest {
    @get:Rule(order = 0) val screen = BareScreen()
    @get:Rule(order = 1) val rule = createComposeRule()

    private fun rolls(): Boolean {
        // (what the measuring notes is heard through the main thread's queue, and drawn in the frame after that)
        repeat(3) { rule.mainClock.advanceTimeBy(200); rule.waitForIdle() }
        return rule.onNodeWithTag("line").fetchSemanticsNode().layoutInfo.getModifierInfo().any { (it.modifier as? InspectableValue)?.nameFallback == "basicMarquee" || "Marquee" in it.modifier.javaClass.name }
    }

    @Test fun onlyALineThatIsTooLongRolls() {
        rule.mainClock.autoAdvance = false
        val long = "A name far too long for the little room it is given here, whatever is tried"
        var words by mutableStateOf("Short"); var told = 0
        rule.setContent { Box(Modifier.width(160.dp)) { NoCutText(words, Modifier.testTag("line"), TextStyle(fontSize = 16.sp), onTooLong = { told++ }) } }
        assertEquals("a line that fits", false, rolls()); assertEquals(0, told)
        rule.runOnUiThread { words = long }
        assertEquals("a line that is too long", true, rolls()); assertEquals("its caller hears of it", true, told > 0)
        rule.runOnUiThread { words = "Short again" }
        assertEquals("other words that fit", false, rolls())
    }
}
