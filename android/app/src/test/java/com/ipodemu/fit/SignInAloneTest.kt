package com.ipodemu.fit

import androidx.compose.ui.input.key.Key
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isFocused
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.pressKey
import androidx.test.core.app.ActivityScenario
import androidx.test.platform.app.InstrumentationRegistry
import com.ipodemu.App
import com.ipodemu.player.FitHooks
import com.ipodemu.player.Screen
import com.ipodemu.ui.MainActivity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** 4d5 (23 Dec): while the sign-in screen is up, the app drawn under it is not there for TalkBack or the Tab key: on a phone on its side Home's Search box was read out. */
@OptIn(ExperimentalTestApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class SignInAloneTest {
    @get:Rule val rule = createEmptyComposeRule()

    @Test fun onlyTheSignInScreenIsThereUntilSomeoneIsIn() = withApp { app ->
        assertTrue(rule.onAllNodes(hasText("Sign in with Jellyfin")).fetchSemanticsNodes().isNotEmpty())
        assertTrue("Home is read out under it", search().isEmpty())
        rule.runOnUiThread { app.ui.setLogin("account") }; settle()
        assertTrue("and Home is back once someone is in", search().isNotEmpty())
        rule.runOnUiThread { app.ui.setLogin("") }; settle()
        assertTrue("and hidden again after signing out", search().isEmpty())
    }

    @Test fun theTabKeyStaysOnSignInThenMovesInTheApp() = withApp { app ->
        // the focused thing is one of the sign-in screen's: had the focus gone under it, nothing focused would be in the tree
        val seen = LinkedHashSet<String>()
        repeat(12) { i ->
            val on = focused()
            assertEquals("after $i Tabs one thing has the focus (seen $seen)", 1, on.size)
            seen += PhoneFit.name(on[0])
            tab()
        }
        assertEquals(setOf("\"Sign in with Jellyfin\"", "\"Sign in with a NAS\"", "\"Music on this phone\""), seen)
        rule.runOnUiThread { app.ui.setLogin("account") }; settle()
        val inApp = LinkedHashSet<String>()
        repeat(8) { tab(); focused().forEach { inApp += PhoneFit.name(it) + it.boundsInRoot } }
        assertTrue("the Tab key moves about the app once someone is in: $inApp", inApp.size > 3)
    }

    @Test fun aTapWorksInTheAppAfterSigningIn() = withApp { app ->
        rule.runOnUiThread { app.ui.setLogin("account") }; settle()
        rule.onAllNodes(hasText("Library")).onFirst().performClick(); settle()
        assertEquals(Screen.Library, FitHooks.nav?.top)
    }

    private fun withApp(body: (App) -> Unit) {
        RuntimeEnvironment.setQualifiers("w914dp-h411dp-land-xxhdpi")
        val app = RuntimeEnvironment.getApplication() as App
        app.prefs.welcomed = true; app.prefs.adminGuided = true
        app.ui.setLogin("")
        InstrumentationRegistry.getInstrumentation().setInTouchMode(false)   // as with a keyboard: buttons take the focus
        ActivityScenario.launch(MainActivity::class.java).use { settle(); body(app) }
    }

    private fun settle() { rule.mainClock.advanceTimeBy(1500); rule.waitForIdle() }
    private fun focused() = rule.onAllNodes(isFocused()).fetchSemanticsNodes()
    private fun tab() { rule.onAllNodes(isRoot()).onFirst().performKeyInput { pressKey(Key.Tab) }; settle() }
    private fun search() = rule.onAllNodes(hasContentDescription("Search").or(hasText("Search")), useUnmergedTree = true).fetchSemanticsNodes()
}
