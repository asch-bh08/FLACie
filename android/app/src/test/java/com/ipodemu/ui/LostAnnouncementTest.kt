package com.ipodemu.ui

import android.os.Looper
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
import com.ipodemu.player.BareScreen
import org.junit.FixMethodOrder
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.MethodSorters
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/**
 * 24 Dec, behind StateNewsOnMainTest (red four times on GitHub, never alone): Compose announces changed state by one message on the main thread and waits for that
 * one before it sends another. A test that ends with the message still waiting takes it along, and from then on nothing is announced in the whole run: the next
 * page with a change made outside it "never comes to rest", 60 s. BareScreen announces for each test by itself.
 */
@FixMethodOrder(MethodSorters.NAME_ASCENDING)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class LostAnnouncementTest {
    @get:Rule(order = 0) val screen = BareScreen()
    @get:Rule(order = 1) val rule = createComposeRule()

    @Test fun a_endsWithTheMessageStillWaiting() {
        rule.setContent { Box(Modifier.size(20.dp)) }
        rule.runOnUiThread { shadowOf(Looper.getMainLooper()).pause(); state.intValue++ }
    }

    @Test fun b_theNextPageComesToRest() {
        state.intValue++
        rule.setContent { Box(Modifier.size(20.dp)) }
        rule.waitForIdle()
    }

    private companion object { val state = mutableIntStateOf(0) }
}
