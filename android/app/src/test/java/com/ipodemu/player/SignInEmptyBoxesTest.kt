package com.ipodemu.player

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import com.ipodemu.App
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** 3r2: a sign-in button pressed with an empty box says what it needs, in the web's words, instead of doing nothing; no request is made. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w412dp-h915dp")
class SignInEmptyBoxesTest {
    @get:Rule(order = 0) val screen = BareScreen()
    @get:Rule(order = 1) val rule = createComposeRule()

    private fun says(words: String) { rule.waitForIdle(); assertEquals(words, 1, rule.onAllNodesWithText(words).fetchSemanticsNodes().size) }
    private fun quiet() { rule.waitForIdle(); assertEquals(0, rule.onAllNodesWithText("Enter the", substring = true).fetchSemanticsNodes().size) }
    private fun tap(words: String) { rule.onNode(hasText(words) and hasClickAction()).performScrollTo().performSemanticsAction(SemanticsActions.OnClick); rule.waitForIdle() }
    private fun back() { rule.onNodeWithContentDescription("Back").performClick(); rule.waitForIdle() }

    @Test fun eachStepSaysWhatItNeeds() {
        val app = RuntimeEnvironment.getApplication() as App
        app.prefs.accountServer = ""; app.prefs.jellyfinUrl = ""
        rule.setContent { CompositionLocalProvider(LocalApp provides app) { LoginScreen() } }

        tap("Sign in with Jellyfin"); quiet()
        rule.onNodeWithContentDescription("Continue: Sign in with Quick Connect").performScrollTo().performClick()
        says("Enter the server's address.")
        // the next step starts clean
        tap("Use a password instead"); quiet()
        tap("Sign in"); says("Enter the server and your username.")
        rule.onNodeWithContentDescription("Address").performTextInput("https://jellyfin.example.com")
        tap("Sign in"); says("Enter the server and your username.")
        back(); quiet(); back()
        tap("Sign in with a NAS"); quiet()
        tap("Sign in"); says("Enter the NAS address and share.")
        assertEquals(false, app.account.busy)
    }
}
