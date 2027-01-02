package com.ipodemu.player

import androidx.compose.runtime.Composable
import androidx.compose.runtime.produceState
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext

/**
 * Something Home works out from the whole library, kept while the app is open (5d2, 2 Jan: each return to Home worked out everything again on all cores at
 * once, and the half circle stood still for 100 to 150 ms in the middle of its turn). [who] is the account it belongs to: another one never sees it.
 */
internal class HomeKept<T>(private val none: T) {
    private class Got<T>(val who: String, val songs: Any?, val keys: List<Any?>, val atMs: Long, val value: T)
    @Volatile private var got: Got<T>? = null

    /** The last one made for this account, also when it is no longer the newest. */
    fun last(who: String): T = got?.takeIf { it.who == who }?.value ?: none
    fun any(who: String) = got?.who == who
    /** Still right: the same account, the very same list of songs, the same [keys], and not older than [maxMs]. */
    fun fits(who: String, songs: Any?, keys: List<Any?>, nowMs: Long, maxMs: Long = MAX_MS): Boolean =
        got?.let { it.who == who && it.songs === songs && it.keys == keys && nowMs - it.atMs in 0..maxMs } == true
    fun put(who: String, songs: Any?, keys: List<Any?>, nowMs: Long, value: T) { got = Got(who, songs, keys, nowMs, value) }

    companion object {
        /** What was heard elsewhere (the web, another phone) is asked for again after this. */
        const val MAX_MS = 10 * 60_000L
        /** Home has come in and its half circle has turned by then: nothing heavy starts before it when there is something to show already. */
        const val ARRIVED_MS = 1500L
        /** One thing at a time, so the other cores stay free for drawing. */
        @OptIn(ExperimentalCoroutinesApi::class)
        val lane = Dispatchers.Default.limitedParallelism(1)
        fun who(app: com.ipodemu.App) = app.prefs.accountServer.trimEnd('/') + "|" + app.prefs.accountUserId
    }
}

/** [kept]'s value: at once what there is, and a new one only when the songs ([data] moves with them) or [keys] changed. */
@Composable
internal fun <T> rememberKept(kept: HomeKept<T>, app: com.ipodemu.App, data: Int, vararg keys: Any?, work: () -> T): T {
    val who = HomeKept.who(app); val all = keys.toList()
    return produceState(kept.last(who), who, data, all) {
        val songs = app.library.songs()
        if (!kept.fits(who, songs, all, System.currentTimeMillis())) {
            if (kept.any(who)) delay(HomeKept.ARRIVED_MS)
            val made = withContext(HomeKept.lane) { work() }
            kept.put(who, songs, all, System.currentTimeMillis(), made)
        }
        value = kept.last(who)
    }.value
}
