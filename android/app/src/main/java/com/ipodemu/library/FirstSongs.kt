package com.ipodemu.library

/**
 * The first songs after signing in (3w6, the web's UserSession.SlowAfterMs): Home says what it waits for, says so when the server is slow, and a first
 * load that failed is tried again within seconds. It stood empty without a word, and the next try came after a quarter of an hour. Pure, unit-tested.
 */
object FirstSongs {
    const val LOADING = "Loading your music…"
    const val SLOW = "Jellyfin is taking a long time to answer. FLACie is still trying."
    const val SLOW_AFTER_MS = 10_000L

    /** What Home says while there is not one song to show, or null. [answered]: the server has sent its list once (it may be an empty library). */
    fun words(songs: Int, signedIn: Boolean, answered: Boolean, failed: Boolean, waitedMs: Long): String? = when {
        songs > 0 || !signedIn || answered -> null
        failed || waitedMs >= SLOW_AFTER_MS -> SLOW
        else -> LOADING
    }

    /** How long until a failed first load is tried again: 3 s, 6, 12, 24, 48, then every minute. */
    fun retryMs(failures: Int): Long = (3_000L shl (failures - 1).coerceIn(0, 5)).coerceAtMost(60_000L)
}
