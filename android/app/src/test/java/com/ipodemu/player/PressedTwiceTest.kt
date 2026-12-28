package com.ipodemu.player

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import com.ipodemu.App
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** 4s8 (27 Dec): the box a playlist is named in. Create pressed twice makes one (the box takes a moment to go, and took presses meanwhile); 5,000 letters, a line break, emoji and spaces alone. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w360dp-h740dp")
class PressedTwiceTest {
    @get:Rule(order = 0) val screen = BareScreen()
    @get:Rule(order = 1) val rule = createComposeRule()
    private val made = ArrayList<String>()
    private fun open() {
        var there by mutableStateOf(true)
        rule.setContent { CompositionLocalProvider(LocalApp provides RuntimeEnvironment.getApplication() as App) { if (there) NameDialog({ made += it }, null) { there = false } } }
        rule.waitForIdle()
    }
    private fun type(t: String) { rule.onNode(hasSetTextAction()).performTextReplacement(t); rule.waitForIdle() }

    @Test fun createPressedTwiceMakesOne() {
        open(); type("Party \uD83C\uDF89")
        rule.mainClock.autoAdvance = false
        rule.onNodeWithText("Create").performClick(); rule.mainClock.advanceTimeBy(48)
        try { rule.onNodeWithText("Create").performClick() } catch (_: AssertionError) { }   // (gone already is as good)
        rule.mainClock.autoAdvance = true; rule.waitForIdle()
        assertEquals(listOf("Party \uD83C\uDF89"), made)
    }

    @Test fun aPastedPageIsCutAndOneLine() {
        open(); type("One\nTwo " + "\uD83C\uDF89".repeat(2500)); rule.onNodeWithText("Create").performClick(); rule.waitForIdle()
        val n = made.single(); assertTrue("${n.length} letters", n.length <= 80); assertTrue(n.startsWith("One Two ")); assertTrue("an emoji is cut in two", !n.last().isHighSurrogate())
    }

    @Test fun spacesAloneMakeNothing() { open(); type("    "); rule.onNodeWithText("Create").performClick(); rule.waitForIdle(); assertEquals(emptyList<String>(), made) }
}
