package com.ipodemu.fit

import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.test.core.app.ActivityScenario
import com.ipodemu.player.BareScreen
import com.ipodemu.App
import com.ipodemu.ui.MainActivity
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** 4d5 (23 Dec): while the sign-in screen is up, the app drawn under it is not there for TalkBack: on a phone on its side Home's Search box was read out. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class SignInAloneTest {
    @get:Rule val screen = BareScreen()
    @get:Rule val rule = createEmptyComposeRule()

    @Test fun onlyTheSignInScreenIsThereUntilSomeoneIsIn() {
        RuntimeEnvironment.setQualifiers("w914dp-h411dp-land-xxhdpi")
        val app = RuntimeEnvironment.getApplication() as App
        app.prefs.welcomed = true; app.prefs.adminGuided = true
        app.ui.setLogin("")
        ActivityScenario.launch(MainActivity::class.java).use {
            rule.mainClock.advanceTimeBy(1500); rule.waitForIdle()
            assertTrue(rule.onAllNodes(hasText("Sign in with Jellyfin")).fetchSemanticsNodes().isNotEmpty())
            assertTrue("Home is read out under it", search().isEmpty())
            rule.runOnUiThread { app.ui.setLogin("account") }
            rule.mainClock.advanceTimeBy(1500); rule.waitForIdle()
            assertTrue("and Home is back once someone is in", search().isNotEmpty())
        }
    }

    /** What TalkBack is given. (Compose's unmerged test tree also lists what clearAndSetSemantics took away from TalkBack, so it always found Home.) */
    private fun search() = rule.onAllNodes(hasContentDescription("Search").or(hasText("Search"))).fetchSemanticsNodes()
}
