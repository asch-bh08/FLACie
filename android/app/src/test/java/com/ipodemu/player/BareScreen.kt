package com.ipodemu.player

import android.content.ComponentName
import android.os.Handler
import android.view.Choreographer
import androidx.activity.ComponentActivity
import androidx.compose.ui.platform.AndroidUiDispatcher
import org.junit.rules.TestWatcher
import org.junit.runner.Description
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import kotlin.coroutines.ContinuationInterceptor
import kotlin.coroutines.EmptyCoroutineContext

/** What every test with Compose in it needs first (order = 0, before the compose rule). The empty screen createComposeRule draws in: only the debug build brings it along,
 *  so a beta's own test run (the release build) has to be told of it. And the dispatcher Compose tells its news through, awake: see [UiDispatcher]. */
class BareScreen : TestWatcher() {
    override fun starting(description: Description) {
        val app = RuntimeEnvironment.getApplication()
        shadowOf(app.packageManager).addActivityIfNotPresent(ComponentName(app.packageName, ComponentActivity::class.java.name))
        if (UiDispatcher.wake()) println("UI DISPATCHER WAS STUCK before ${description.displayName}")
    }
}

/**
 * Compose tells the screen of changed state through one dispatcher that lives as long as the process. It posts itself to the main thread and remembers that it did.
 * Robolectric empties the main thread's queue between two tests: emptied just after such a post, the dispatcher waits for ever for a turn that is gone, and a later page
 * never comes to rest (StateNewsOnMainTest, 24 Dec: "pending recompositions" with nothing in the queue). A phone never empties that queue.
 */
object UiDispatcher {
    private val it = AndroidUiDispatcher.Main[ContinuationInterceptor] as AndroidUiDispatcher
    private fun field(name: String) = AndroidUiDispatcher::class.java.getDeclaredField(name).apply { isAccessible = true }
    private val handler = field("handler").get(it) as Handler
    private val turn = field("dispatchCallback").get(it)!!
    private fun posted() = field("scheduledTrampolineDispatch").getBoolean(it) || field("scheduledFrameDispatch").getBoolean(it)
    fun says() = "dispatcher posted=${posted()} inQueue=${handler.hasCallbacks(turn as Runnable)}"

    /** Posts the turn again when it is remembered but gone. True: it was. */
    fun wake(): Boolean {
        if (!posted() || handler.hasCallbacks(turn as Runnable)) return false
        handler.post(turn as Runnable)
        Choreographer.getInstance().let { c -> c.removeFrameCallback(turn as Choreographer.FrameCallback); c.postFrameCallback(turn as Choreographer.FrameCallback) }
        return true
    }

    /** What an emptied queue does to it, for the test. */
    fun loseTurn() {
        it.dispatch(EmptyCoroutineContext, Runnable { })
        handler.removeCallbacks(turn as Runnable); Choreographer.getInstance().removeFrameCallback(turn as Choreographer.FrameCallback)
    }
}
