package com.ipodemu

import java.util.concurrent.ExecutionException
import java.util.concurrent.FutureTask
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit

/**
 * Something the app needs as it opens, begun on another thread while the main one gets on with the rest ([get] waits for what is left of it).
 * A thread that is slow to start costs nothing: [get] then does the work itself. A failure comes out of [get] as it was thrown (4i2, 24 Dec).
 */
class Ahead<T>(work: () -> T) {
    private val task = FutureTask(work)
    init { pool.execute(task) }

    fun get(): T {
        task.run()   // (nothing if another thread has begun it)
        try { return task.get() } catch (e: ExecutionException) { throw e.cause ?: e }
    }

    private companion object {
        /** Only for the opening: its threads go a few seconds after the last piece. */
        val pool = ThreadPoolExecutor(3, 3, 5, TimeUnit.SECONDS, LinkedBlockingQueue(), { r -> Thread(r, "ahead") }).apply { allowCoreThreadTimeOut(true) }
    }
}
