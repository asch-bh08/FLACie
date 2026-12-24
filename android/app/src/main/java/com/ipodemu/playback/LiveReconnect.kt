package com.ipodemu.playback

/**
 * Live radio never cuts out (owner, 13 Dec: "…"), the web's flacie.js isLive handling: a dropped stream, one
 * that ends or one with nothing more coming is opened again on the same station at once, then after 0.5, 1, 2, then 3 s, for ever (23 Dec, 2c9: it was 1 s, then
 * up to 8, all of it silence). It never skips to the next
 * station and never says the station wouldn't play. A song (not live) is left to the player's own patience ([NetPatience]).
 */
class LiveReconnect {
    enum class Event { ERROR, ENDED, AUTO_ADVANCE, STALL }
    enum class Act { NONE, RECONNECT }

    private var tries = 0

    /** The stream dropped again: how long to wait before opening it once more. */
    fun failed(): Long { tries++; return delayMs(tries) }
    /** The line was given up as [dead]: at once, then a quarter of a second. The wait for an answer was already the pause between two tries. */
    fun died(): Long { tries++; return if (tries == 1) 0L else 250L }
    /** Sound is coming: the next drop is taken up at once again. */
    fun playing() { tries = 0 }

    companion object {
        /** Waiting this long for a station's first sound counts as a drop. */
        const val STALL_MS = 8_000L

        /** The wait before try [attempt] (none, 0.5, 1, 2, then 3 s for every try after). */
        fun delayMs(attempt: Int): Long = longArrayOf(0, 500, 1000, 2000, 3000)[attempt.coerceIn(1, 5) - 1]

        /** The line is dead without having said so (another network, a tunnel): the station had been [heard], nothing more has come for [quietMs] (stations send
         *  a piece every 0.4 to 1.6 s) and only [leftMs] of sound is left. [begun]: this connection has given sound; a new one gets longer to answer ([patienceMs]). */
        fun dead(heard: Boolean, begun: Boolean, quietMs: Long, leftMs: Long, upAgoMs: Long = -1L): Boolean =
            heard && leftMs < 700 && quietMs >= patienceMs(begun, quietMs, upAgoMs)

        /** How long a silent connection is left open. A line that dies without a word takes every connection the phone keeps open with it, and a try that goes over
         *  one of those gets no answer. So a new connection (opened [quietMs] ago) from before the server last answered ([upAgoMs] ago, -1: it hasn't) is soon
         *  given up; one from after that is good, and its silence is the station's own. */
        fun patienceMs(begun: Boolean, quietMs: Long, upAgoMs: Long): Long = when {
            begun -> 3_000L
            upAgoMs < 0 || openedSince(quietMs, upAgoMs) -> 6_000L
            else -> 1_200L
        }

        /** The connection silent for [quietMs] was opened after the server last answered: given up all the same, the line is in doubt again. */
        fun openedSince(quietMs: Long, upAgoMs: Long): Boolean = upAgoMs >= 0 && quietMs <= upAgoMs

        /** Whether to ask the server something small now: nothing has come for 3 s, whatever sound is still in hand. The questions use up the kept connections that
         *  died, so a good one is ready before the sound runs out. Again every 3 s until it answers ([proven]). */
        fun askLine(heard: Boolean, quietMs: Long, sinceAskMs: Long, proven: Boolean): Boolean = heard && !proven && quietMs >= 3_000 && sinceAskMs >= 3_000

        /** Questions at once: as many as Android keeps connections open to one server. */
        const val ASKS = 5
        /** A question without an answer by then is closed, and its connection with it. */
        const val ASK_MS = 1_000

        /** Whether to try the station's own address instead of the server: it has failed [fails] times in a row for [sinceMs], and the phone is on a network
         *  (without one its own address fails as well). A quick restart of the server is waited out. */
        fun ownAddress(fails: Int, sinceMs: Long, online: Boolean): Boolean = online && fails >= 3 && sinceMs >= 4_000

        fun act(live: Boolean, @Suppress("UNUSED_PARAMETER") e: Event): Act = if (live) Act.RECONNECT else Act.NONE

        /** [bufferingSinceMs] -1 when not waiting for sound. */
        fun stalled(bufferingSinceMs: Long, nowMs: Long): Boolean = bufferingSinceMs >= 0 && nowMs - bufferingSinceMs >= STALL_MS
    }
}
