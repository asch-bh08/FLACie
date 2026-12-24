package com.ipodemu.ui

import android.os.Looper
import android.view.View
import android.view.WindowManager
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.ui.test.junit4.createComposeRule
import com.ipodemu.player.BareScreen
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.ParameterizedRobolectricTestRunner
import org.robolectric.annotation.Config
import java.util.concurrent.TimeUnit

@RunWith(ParameterizedRobolectricTestRunner::class)
@Config(sdk = [34])
class HuntTest(private val n: Int) {
    companion object { @JvmStatic @ParameterizedRobolectricTestRunner.Parameters(name = "{0}") fun all() = (1..400).map { arrayOf<Any>(it) } }
    @get:Rule(order = 0) val screen = BareScreen()
    @get:Rule(order = 1) val rule = createComposeRule()
    private fun f(o: Any, name: String): Any? { var c: Class<*>? = o.javaClass; while (c != null) { try { return c.getDeclaredField(name).apply { isAccessible = true }.get(o) } catch (_: NoSuchFieldException) { c = c.superclass } }; return "no $name" }
    @Test fun once() {
        Class.forName("androidx.test.espresso.IdlingPolicies").getMethod("setMasterPolicyTimeout", java.lang.Long.TYPE, TimeUnit::class.java).invoke(null, 5L, TimeUnit.SECONDS)
        val state = mutableIntStateOf(0); var done = 0; val hops = if (n % 2 == 0) 50 else 0
        try { rule.setContent { LaunchedEffect(Unit) { repeat(hops) { withContext(Dispatchers.Default) { state.intValue++ }; done++ } } }; rule.waitUntil(20_000) { done == hops } }
        catch (e: Throwable) {
            val s = StringBuilder("STUCK $n hops=$hops done=$done ${e.javaClass.simpleName}\n")
            val g = Class.forName("android.view.WindowManagerGlobal").getMethod("getInstance").invoke(null)!!
            for (r in f(g, "mRoots") as List<*>) { s.append("ROOT added=${f(r!!, "mAdded")} first=${f(r, "mFirst")} trav=${f(r, "mTraversalScheduled")} layoutReq=${f(r, "mLayoutRequested")} thread=${f(r, "mThread")} barrier=${f(r, "mTraversalBarrier")}\n")
                val ch = f(r, "mChoreographer")!!; s.append("CHOREO frameScheduled=${f(ch, "mFrameScheduled")} vsync=${f(ch, "mFrameScheduled")} last=${f(ch, "mLastFrameTimeNanos")} nano=${System.nanoTime()} looper=${f(ch, "mLooper")}\n")
                fun walk(v: View, d: Int) { s.append(" ".repeat(d)).append("${v.javaClass.simpleName} att=${v.isAttachedToWindow} req=${v.isLayoutRequested} vis=${v.visibility} ${v.width}x${v.height}" + (if (v.javaClass.simpleName == "AndroidComposeView") " pend=${v.javaClass.getMethod("getHasPendingMeasureOrLayout").invoke(v)}" else "") + "\n"); if (v is android.view.ViewGroup) for (i in 0 until v.childCount) walk(v.getChildAt(i), d + 1) }
                (f(r, "mView") as? View)?.let { walk(it, 1) } }
            Looper.getMainLooper().dump({ s.append("Q $it\n") }, "")
            s.append("uptime ${android.os.SystemClock.uptimeMillis()}\n"); System.out.println(s); System.err.println(s)
            throw AssertionError(s.toString())
        }
    }
}
