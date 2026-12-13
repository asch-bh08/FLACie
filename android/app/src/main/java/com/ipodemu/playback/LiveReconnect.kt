package com.ipodemu.playback

/**
 * Live radio never cuts out (owner, 13 Dec: "the radio streams keep just cutting out"), the web's flacie.js isLive handling: a dropped stream, one
 * that ends or one that waits for sound for 8 s is opened again on the same station after 1, 2, 4, then 8 s, for ever. It never skips to the next
 * station and never says the station wouldn't play. A song (not live) is left to the player's own patience ([NetPatience]).
 */
class LiveReconnect {
    enum class Event { ERROR, ENDED, AUTO_ADVANCE, STALL }
    enum class Act { NONE, RECONNECT }

    private var tries = 0

    /** The stream dropped again: how long to wait before opening it once more. */
    fun failed(): Long { tries++; return delayMs(tries) }
    /** Sound is coming: the next drop waits 1 s again. */
    fun playing() { tries = 0 }

    companion object {
        /** Waiting this long for sound counts as a drop. */
        const val STALL_MS = 8_000L

        /** The wait before try [attempt] (1, 2, 4, then 8 s for every try after). */
        fun delayMs(attempt: Int): Long = 1000L shl (attempt.coerceIn(1, 4) - 1)

        fun act(live: Boolean, @Suppress("UNUSED_PARAMETER") e: Event): Act = if (live) Act.RECONNECT else Act.NONE

        /** [bufferingSinceMs] -1 when not waiting for sound. */
        fun stalled(bufferingSinceMs: Long, nowMs: Long): Boolean = bufferingSinceMs >= 0 && nowMs - bufferingSinceMs >= STALL_MS
    }
}
