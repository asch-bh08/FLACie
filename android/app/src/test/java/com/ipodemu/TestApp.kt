package com.ipodemu

import java.lang.reflect.Modifier
import java.util.IdentityHashMap

/** The real app, as Robolectric starts it for every test (it looks for "Test" before the app's own name).
 *  Android's AppOpsManager is loaded here, on the test's own thread, before the app begins its work in the background. First loaded by that work while the next test was being set up,
 *  its loading failed once and for good, and 86 tests after it failed with "Some resetters failed" (27 Dec, on GitHub only).
 *
 *  On a phone the app ends with its process. Here one process starts it hundreds of times, and each one stayed, with its threads, its loops and every page it had drawn: 201 of them
 *  filled the memory, and the last tests crawled until GitHub stopped them (1 Jan, run 53208887508). So at the end of a test the app stops what it started and is let go; TestAppTest. */
class TestApp : App() {
    private val handlerBefore = Thread.getDefaultUncaughtExceptionHandler()

    override fun onTerminate() {
        super.onTerminate()
        Thread.setDefaultUncaughtExceptionHandler(handlerBefore)   // (the crash page's watch keeps the one before it: a chain of every app)
        stopWhatItStarted()
    }

    /** Every scope, pool, player and waiting message in the app's own objects, found by their fields: a part added later is stopped too. */
    private fun stopWhatItStarted() {
        val seen = IdentityHashMap<Any, Boolean>(); val todo = ArrayDeque<Any>(); todo += this
        seen[com.ipodemu.library.JellyfinNet.gate] = true   // (the one line to Jellyfin of the whole process: every app borrows it)
        while (todo.isNotEmpty()) {
            val o = todo.removeFirst(); if (seen.put(o, true) != null) continue
            var c: Class<*>? = o.javaClass
            while (c != null && c.name.startsWith("com.ipodemu.")) {
                for (f in c.declaredFields) {
                    if (Modifier.isStatic(f.modifiers) || f.type.isPrimitive) continue
                    val v = runCatching { f.isAccessible = true; f.get(o) }.getOrNull() ?: continue
                    val part = if (v is Lazy<*>) { if (v.isInitialized()) v.value ?: continue else continue } else v
                    when (part) {
                        is kotlinx.coroutines.CoroutineScope -> part.coroutineContext[kotlinx.coroutines.Job]?.cancel()
                        is kotlinx.coroutines.ExecutorCoroutineDispatcher -> runCatching { part.close() }
                        is java.util.concurrent.ExecutorService -> part.shutdownNow()
                        is androidx.media3.common.Player -> runCatching { part.release() }
                        is android.os.Handler -> part.removeCallbacksAndMessages(null)
                        else -> if (part.javaClass.name.startsWith("com.ipodemu.") && !shared(part)) todo += part
                    }
                }
                c = c.superclass
            }
        }
    }

    /** One for the whole process (a Kotlin object): the next test's app uses it too. */
    private fun shared(o: Any) = runCatching { o.javaClass.getDeclaredField("INSTANCE").apply { isAccessible = true }.get(null) === o }.getOrDefault(false)

    companion object { init { Class.forName("android.app.AppOpsManager") } }
}
