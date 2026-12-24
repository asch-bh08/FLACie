package com.ipodemu

import java.util.concurrent.Callable
import java.util.concurrent.ExecutionException
import java.util.concurrent.FutureTask

/**
 * A saved file read in on a thread of its own while the main thread gets on with something else (24 Dec, 4i2: opening the app read Home's shelves, the
 * playlists and history, the queue and the list of offline songs one after the other before the first frame). [get] waits for it, so whoever asks sees
 * exactly what reading it there and then would have given: nothing is ever shown "not loaded yet". If the thread has not begun by then, [get] does the
 * work itself, so this is never slower than before.
 */
class Ahead<T>(name: String, work: () -> T) {
    private val task = FutureTask<T>(Callable { work() })
    init { Thread(task, name).start() }

    fun get(): T {
        task.run()   // does nothing when the thread has it already, or is done
        return try { task.get() } catch (e: ExecutionException) { throw e.cause ?: e }
    }

    companion object {
        /** [of] each of [list], in the same order, a long list cut in [parts] worked on side by side (the first one here). [of] must be safe off the main thread. */
        fun <A, B> map(name: String, list: List<A>, parts: Int = 3, least: Int = 120, of: (A) -> B): List<B> {
            if (parts < 2 || list.size < least) return list.map(of)
            val cut = list.chunked((list.size + parts - 1) / parts)
            val others = cut.drop(1).map { part -> Ahead(name) { part.map(of) } }
            val out = ArrayList<B>(list.size)
            out.addAll(cut[0].map(of))
            for (o in others) out.addAll(o.get())
            return out
        }
    }
}
