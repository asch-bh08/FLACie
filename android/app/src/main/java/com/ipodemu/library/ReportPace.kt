package com.ipodemu.library

import kotlin.math.abs

/**
 * How often the phone tells Jellyfin "still playing" (3y8, 23 Dec). Jellyfin counts the seconds on by itself between two reports and lets a silent player go
 * after five minutes, so in the pocket once a minute does: the radio rests in between. A new song, a pause and a jump in the song are always told at once.
 */
object ReportPace {
    /** The least time between two of them. */
    fun everyMs(onScreen: Boolean): Long = if (onScreen) 9_000 else 55_000

    /**
     * Whether it is time for one. [queueWentLast]: the last report carried the queue. Jellyfin repeats the last report to itself every second, and looks all its
     * songs up again each time, so one without the queue follows soon.
     * [lost]: how many in a row never arrived. After the first it is tried again soon, then at the usual pace.
     */
    fun due(sinceMs: Long, onScreen: Boolean, queueWentLast: Boolean, lost: Int = 0): Boolean = sinceMs >= if (queueWentLast || lost == 1) 9_000 else everyMs(onScreen)

    /** Whether the song is somewhere else than it would be by just playing on: someone moved in it. */
    fun jumped(posMs: Long, lastPosMs: Long, sinceMs: Long, paused: Boolean): Boolean = abs(posMs - (lastPosMs + if (paused) 0 else sinceMs)) > 3_000
}

/** Whether the app is on the screen, not only playing in the pocket. */
fun appOnScreen(): Boolean = android.app.ActivityManager.RunningAppProcessInfo().also { android.app.ActivityManager.getMyMemoryState(it) }.importance ==
    android.app.ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
