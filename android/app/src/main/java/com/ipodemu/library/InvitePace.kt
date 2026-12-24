package com.ipodemu.library

/**
 * How often the open line for invites is made anew (3y8, 23 Dec). In the pocket each new one wakes the phone's radio, so there it is held longer; and with no
 * server in reach (a plane, a tunnel, away from home with songs saved on the phone) it was tried every 5 s for as long as the music played.
 */
object InvitePace {
    /** Seconds the server may hold the line. */
    fun hold(onScreen: Boolean): Int = if (onScreen) 25 else 80

    /** The wait after the [failed]th failure in a row: 5 s at first, twice as long each time, at most 10 s on the screen and 2 minutes in the pocket. */
    fun retryMs(failed: Int, onScreen: Boolean): Long =
        (5_000L shl (failed - 1).coerceIn(0, 6)).coerceAtMost(if (onScreen) 10_000L else 120_000L)
}
