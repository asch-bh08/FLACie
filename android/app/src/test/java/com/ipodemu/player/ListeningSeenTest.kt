package com.ipodemu.player

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** 4v1: while "What's this song?" listens, the panel shows it: bars that say whether the mic hears anything, and the way to stop; no Listen button is left to press again. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w390dp-h844dp-mdpi")
class ListeningSeenTest {
    @get:Rule(order = 0) val screen = BareScreen()
    @get:Rule(order = 1) val rule = createComposeRule()

    private fun panel(phase: Phase, level: Float, onClose: () -> Unit = {}) = rule.setContent {
        ListenPanel(phase, hum = false, canHum = true, levels = List(40) { level }, elapsed = 3_000, round = 0, problem = "", onHum = {}, onListen = {}, onClose = onClose)
    }

    @Test fun listeningWithMusicNearby() {
        var closed = 0
        panel(Phase.LISTEN, .7f) { closed++ }
        rule.onNodeWithContentDescription("Sound level: the mic hears it").assertIsDisplayed()
        rule.onNodeWithText("Listen").assertDoesNotExist()
        rule.onNodeWithText("Stop listening").assertIsDisplayed().performClick()
        assertEquals(1, closed)
    }

    @Test fun listeningToNothingSaysSo() {
        panel(Phase.LISTEN, 0f)
        rule.onNodeWithContentDescription("Sound level: the mic hears nothing").assertIsDisplayed()
    }

    @Test fun beforeItListensThereIsAButtonAndNoStop() {
        panel(Phase.IDLE, 0f)
        rule.onNodeWithText("Listen").assertIsDisplayed()
        rule.onNodeWithText("Stop listening").assertDoesNotExist()
    }
}
