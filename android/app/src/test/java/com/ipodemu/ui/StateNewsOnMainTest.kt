package com.ipodemu.ui

import android.os.Looper
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.snapshots.Snapshot
import androidx.compose.ui.test.junit4.createComposeRule
import com.ipodemu.player.BareScreen
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.util.concurrent.ConcurrentLinkedQueue

/**
 * 23 Dec, behind a red PhoneFitTest.everyWidth: Compose's test library told the screen of changed state from the background thread whose work had just ended
 * (Home's mood covers). A page with a shared cover throws at that ("multithreaded access to SnapshotStateObserver"). On a phone the news always comes on the
 * main thread, so the tests do the same: see ApplyingContinuationInterceptor$SendApplyContinuation.java in this source set.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class StateNewsOnMainTest {
    @get:Rule(order = 0) val screen = BareScreen()
    @get:Rule(order = 1) val rule = createComposeRule()

    // The work starts once the page stands. It used to start inside setContent, which itself waits for the first layout on Robolectric's paused main thread: once
    // in some 2000 tests that layout never came (24 Dec: 60 s of waiting, not one frame), and this test is about the news, not about the first layout.
    @Test fun workEndingInTheBackgroundTellsTheScreenOnTheMainThread() {
        val state = mutableIntStateOf(0); val go = mutableStateOf(false); val elsewhere = ConcurrentLinkedQueue<String>(); var done = 0
        val watch = Snapshot.registerApplyObserver { changed, _ -> if (state in changed && Looper.myLooper() != Looper.getMainLooper()) elsewhere += Thread.currentThread().name }
        try {
            rule.setContent { if (go.value) LaunchedEffect(Unit) { repeat(50) { withContext(Dispatchers.Default) { state.intValue++ }; done++ } } }
            go.value = true
            rule.waitUntil(20_000) { done == 50 }
        } finally { watch.dispose() }
        assertEquals(50, state.intValue)
        assertTrue("told on ${elsewhere.toSet()}", elsewhere.isEmpty())
    }
}
