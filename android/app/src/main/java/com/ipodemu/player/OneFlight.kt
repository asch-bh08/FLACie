package com.ipodemu.player

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.async

/** One job per key while it runs (RemoteArt: one download per picture); it leaves the table when it ends, so a failure is tried again later. */
class OneFlight<K : Any, V>(private val scope: CoroutineScope) {
    private val inflight = java.util.concurrent.ConcurrentHashMap<K, Deferred<V>>()
    val size get() = inflight.size

    suspend fun get(key: K, work: suspend () -> V): V {
        inflight[key]?.let { return it.await() }
        // made stopped, put in the table, and only then started: a job that ends at once (a cover that fails straight away) used to finish inside
        // the table's own update and take itself out there, which crashed the app ("Recursive update", Info on a DAB station, 19 Dec)
        val mine = scope.async(start = kotlinx.coroutines.CoroutineStart.LAZY) { work() }
        val other = inflight.putIfAbsent(key, mine)
        if (other != null) { mine.cancel(); return other.await() }
        mine.invokeOnCompletion { inflight.remove(key, mine) }
        mine.start()
        return mine.await()
    }
}
