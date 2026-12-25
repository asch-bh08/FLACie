package com.ipodemu.player

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.ipodemu.App
import com.ipodemu.library.LiveRadio
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** The tuner's hard cases (4i4, 25 Dec): the list still coming, no answer, one that comes after Try again, a very long name on the smallest phone. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w320dp-h640dp-xhdpi")
class RadioTuneTest {
    @get:Rule(order = 0) val screen = BareScreen()
    @get:Rule(order = 1) val rule = createComposeRule()
    private val long = "The Very Longest Station Name In The Whole World Of Radio And Then Some More"
    private fun st(id: String, name: String) = LiveRadio.Station(id, name, "http://x/$id", "", emptyList(), "", "", "", "", 0, 0)

    @Test fun aListThatDoesNotAnswerCanBeAskedAgain() {
        var dab by mutableStateOf<List<LiveRadio.Station>?>(null); var asked = 0
        rule.setContent { CompositionLocalProvider(LocalApp provides RuntimeEnvironment.getApplication() as App) { RadioTune(dab, emptyList(), emptyList(), null, PlayerSnap(null, false, false, 0, 0, 0)) { asked++ } } }
        rule.onNodeWithText("Finding stations", substring = true).assertIsDisplayed()
        rule.runOnUiThread { dab = emptyList() }; rule.waitForIdle()
        rule.onNodeWithText("The station list didn't answer.").assertIsDisplayed()
        rule.onNodeWithText("Try again").assertIsDisplayed().performClick(); assertEquals(1, asked)
        rule.runOnUiThread { dab = listOf(st("a", long), st("b", "Lab FM")) }; rule.waitForIdle()
        rule.onAllNodesWithText("Try again").assertCountEquals(0)
        // on the dial and on the big Play under it, which names the station it starts (4k7)
        rule.onAllNodesWithContentDescription("Play $long").assertCountEquals(2)[0].assertIsDisplayed()
        // the other kinds say what is missing, with nothing to press that cannot help
        rule.onAllNodesWithText("Live stations").onFirst().performClick(); rule.waitForIdle()
        rule.onNodeWithText("No live stations yet", substring = true).assertIsDisplayed(); rule.onAllNodesWithText("Try again").assertCountEquals(0)
    }
}
