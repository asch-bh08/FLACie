package com.ipodemu.ui

import android.os.Looper
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.snapshots.Snapshot
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
import com.ipodemu.player.BareScreen
import com.ipodemu.player.UiDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.util.concurrent.ConcurrentLinkedQueue

/**
 * 23 Dec, behind a red PhoneFitTest.everyWidth: Compose's test library told the screen of changed state from the background thread whose work had just ended
 * (Home's mood covers). A page with a shared cover throws at that ("multithreaded access to SnapshotStateObserver"). On a phone the news always comes on the
 * main thread, so the tests do the same: see ApplyingContinuationInterceptor$SendApplyContinuation.java in this source set.
 */
/** What a first layout waits for when it does not come: Android's own frame machinery, read from inside (24 Dec, twice on GitHub and never here). */
object FirstLayout {
    private fun Any.get(name: String): Any? = generateSequence<Class<*>>(javaClass) { it.superclass }.firstNotNullOfOrNull { c -> runCatching { c.getDeclaredField(name) }.getOrNull() }?.apply { isAccessible = true }?.get(this)
    /** Why Compose's test library says "busy" while the page stands (24 Dec: laid out, nothing asked of Android, and still 60 s of waiting). */
    fun busy(rule: Any): String {
        fun <T> t(f: () -> T): Any? = runCatching(f).getOrElse { "? ${it.javaClass.simpleName}" }
        val env = t { rule.get("environment") }; val rec = t { env?.get("recomposer") }; val idle = t { env?.get("composeIdlingResource") }; val clock = t { env?.get("mainClockImpl") }
        val lists = listOf("snapshotInvalidations", "compositionInvalidations", "compositionsAwaitingApply", "movableContentAwaitingInsert", "concurrentCompositionsOutstanding", "frameClockPaused", "isClosed", "errorState")
        val threads = Thread.getAllStackTraces().filter { (th, st) -> th !== Thread.currentThread() && st.any { "compose" in it.className || "ipodemu" in it.className } }.entries.take(6).joinToString { (th, st) -> "${th.name} ${th.state} ${st.take(3).joinToString("<") { "${it.className.substringAfterLast('.')}.${it.methodName}" }}" }
        return "says=${t { idle?.javaClass?.getMethod("getDiagnosticMessageIfBusy")?.apply { isAccessible = true }?.invoke(idle) }} notifying=${t { Snapshot.Companion.javaClass.getMethod("isApplyObserverNotificationPending").invoke(Snapshot.Companion) }} changes=${t { Snapshot.current.hasPendingChanges() }} " +
            "recomposer=${t { (rec as androidx.compose.runtime.Recomposer).let { "${it.currentState.value} work=${it.hasPendingWork} count=${it.changeCount}" } }} ${lists.joinToString(" ") { n -> "$n=${t { rec?.get(n) }.toString().take(80)}" }} " +
            "clock=${t { (clock as androidx.compose.ui.test.MainTestClock).let { "${it.currentTime} auto=${it.autoAdvance}" } }} | threads: $threads"
    }
    fun stuck(): String = runCatching {
        val c = android.view.Choreographer.getInstance(); val wm = Class.forName("android.view.WindowManagerGlobal").getMethod("getInstance").invoke(null)!!
        val roots = (wm.get("mRoots") as List<*>).filterNotNull().joinToString { r ->
            val tree = ArrayList<String>(); fun walk(v: android.view.View) { tree += "${v.javaClass.simpleName}${if (v.isLayoutRequested) "*" else ""}${if (v.isAttachedToWindow) "" else "-"} ${v.width}x${v.height}"; if (v is android.view.ViewGroup) for (i in 0 until v.childCount) walk(v.getChildAt(i)) }
            (r.get("mView") as? android.view.View)?.let(::walk)
            "root traversal=${r.get("mTraversalScheduled")} layout=${r.get("mLayoutRequested")} stopped=${r.get("mStopped")} first=${r.get("mFirst")} choreographer=${if (r.get("mChoreographer") === c) "ours" else "ANOTHER"} [${tree.joinToString(" > ")}]"
        }
        val q = android.os.Looper.getMainLooper().queue; var m = q.get("mMessages") as android.os.Message?; val waits = ArrayList<String>()
        while (m != null && waits.size < 8) { waits += "${m.`when`} ${m.target?.javaClass?.simpleName ?: "BARRIER"} ${m.callback?.javaClass?.name ?: m.what}${if (m.isAsynchronous) " async" else ""}"; m = m.get("next") as android.os.Message? }
        "now=${android.os.SystemClock.uptimeMillis()} frameScheduled=${c.get("mFrameScheduled")} vsyncPending=${c.get("mDisplayEventReceiver")?.get("mHavePendingVsync")} lastFrame=${c.get("mLastFrameTimeNanos")} | $roots | queue: $waits"
    }.getOrElse { "could not be read: $it" }
}

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class StateNewsOnMainTest {
    @get:Rule(order = 0) val screen = BareScreen()
    @get:Rule(order = 1) val rule = createComposeRule()

    // The work starts once the page stands. It used to start inside setContent, which itself waits for the first layout on Robolectric's paused main thread: once
    // in some 2000 tests that layout never came (24 Dec: 60 s of waiting, not one frame; the cause is UiDispatcher's, in BareScreen.kt), and this test is about the news, not about the first layout.
    // And it needs something to lay out: with nothing on it until the work began, the page was 0 by 0 and its first drawing never came (40 of 40, 24 Dec).
    @Test fun workEndingInTheBackgroundTellsTheScreenOnTheMainThread() {
        val state = mutableIntStateOf(0); val go = mutableStateOf(false); val elsewhere = ConcurrentLinkedQueue<String>(); var done = 0
        val watch = Snapshot.registerApplyObserver { changed, _ -> if (state in changed && Looper.myLooper() != Looper.getMainLooper()) elsewhere += Thread.currentThread().name }
        try {
            try { rule.setContent { Box(Modifier.size(20.dp)); if (go.value) LaunchedEffect(Unit) { repeat(50) { withContext(Dispatchers.Default) { state.intValue++ }; done++ } } } }
            catch (e: Exception) { throw AssertionError("the page never came to rest: ${UiDispatcher.says()} | ${FirstLayout.busy(rule)} | ${FirstLayout.stuck()} | ${e.message?.take(300)}".replace('\n', ' '), e) }
            go.value = true
            // Here the test itself runs on the main thread, and waitUntil (ui-test 1.7.3) only sleeps between two looks: nothing posted to that thread gets its turn, the
            // news that "go" changed neither, so the work never began (red in every run since 24 Dec 06:25). The wait gives the main thread its turn, as a phone would.
            rule.waitUntil(20_000) { shadowOf(Looper.getMainLooper()).idle(); done == 50 }
        } finally { watch.dispose() }
        assertEquals(50, state.intValue)
        assertTrue("told on ${elsewhere.toSet()}", elsewhere.isEmpty())
    }

    /** The cause of that test's red runs of 24 Dec, made on purpose: the queue emptied while the dispatcher had its turn in it. */
    @Test fun aTurnLostBetweenTwoTestsIsGivenBack() {
        UiDispatcher.loseTurn(); assertTrue(UiDispatcher.says(), UiDispatcher.says() == "dispatcher posted=true inQueue=false")
        assertTrue("it was stuck", UiDispatcher.wake()); assertTrue("and is not any more", !UiDispatcher.wake())
        val n = mutableIntStateOf(0); n.intValue++
        rule.setContent { Box(Modifier.size((20 + n.intValue).dp)) }
        n.intValue++; rule.waitForIdle()
        assertTrue(UiDispatcher.says(), UiDispatcher.says() == "dispatcher posted=false inQueue=false")
    }
}
