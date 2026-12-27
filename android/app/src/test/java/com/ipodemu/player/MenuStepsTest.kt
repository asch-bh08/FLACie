package com.ipodemu.player

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.ipodemu.App
import com.ipodemu.library.LiveRadio
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** 4s8 (27 Dec): the Radio page remembered its dial the way that ended the app in Player options (key(...) { remember... } giving something back;
 *  OddPhoneTest.nowPlayingsMenuStepByStep makes that crash). This one never crashed: every kind pressed, and back. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w320dp-h569dp")
class MenuStepsTest {
    @get:Rule(order = 0) val screen = BareScreen()
    @get:Rule(order = 1) val rule = createComposeRule()
    private val app get() = RuntimeEnvironment.getApplication() as App

    @Test fun everyKindOfRadioIsPressedAndBack() {
        val dab = List(6) { LiveRadio.Station("s$it", "Station $it", "http://x/$it", "", emptyList(), "", "", "", "", 0, 0) }
        rule.setContent { CompositionLocalProvider(LocalApp provides app) { RadioTune(dab, emptyList(), List(5) { Triple("m$it", "Mix $it", "") }, null, PlayerSnap(null, false, false, 0, 0, 0)) {} } }
        repeat(3) { for (k in listOf(DialKind.MIX, DialKind.OWN, DialKind.DAB)) { rule.onNodeWithText(k.words).performClick(); rule.waitForIdle(); rule.onNodeWithText(k.say).assertExists() } }
    }
}
