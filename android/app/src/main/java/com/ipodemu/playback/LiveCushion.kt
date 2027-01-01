package com.ipodemu.playback

import java.util.Locale

/**
 * How many seconds of sound a station is kept behind its live moment as a cushion (1w7), by the server's rule (LiveCushion.cs). A line nobody knows yet starts with
 * [MOST], so a hold-up of 8 s is not heard; each stretch of calm listening takes half a second off, for the next time a station is joined, down to [LEAST]; one
 * hold-up of [LONG_MS] puts all of it back, and what it lasted is remembered: for many hours of listening the cushion stays big enough for another like it.
 * Never in the middle of listening: nothing is skipped or sped up.
 */
class LiveCushion {
    @Volatile var keep = MOST; private set
    private var calm = 0L
    private var floor = LEAST
    private var last = -1L

    /** More sound had come by [now] (ms, any clock). True when something worth remembering changed. */
    fun came(now: Long): Boolean {
        val since = if (last < 0) 0L else now - last
        last = now
        if (since < 0 || since > AWAY_MS) return false
        if (since >= LONG_MS) return heldUp(since / 1000.0)
        calm += since
        if (keep > floor) { if (calm < CALM_MS) return false; calm = 0; keep = maxOf(floor, keep - STEP); return true }
        if (floor <= LEAST || calm < FORGET_MS) return false
        calm = 0; floor = maxOf(LEAST, floor - STEP); return true
    }
    /** The line held the sound up for [secs]; without them, the sound ran out. */
    fun heldUp(secs: Double = MOST): Boolean {
        val k = keep; val f = floor
        calm = 0; keep = MOST; floor = maxOf(floor, minOf(MOST, secs + SPARE))
        return k != keep || f != floor
    }
    /** Paused, another station, another network: the time until the next sound says nothing. */
    fun rest() { last = -1L }

    fun encode(): String = String.format(Locale.ROOT, "%.1f %.1f", keep, floor)

    companion object {
        const val MOST = 10.0
        const val LEAST = 5.5
        const val STEP = 0.5
        const val LONG_MS = 3_000L
        const val AWAY_MS = 60_000L
        /** The calm each [STEP] costs, and each [STEP] below what the longest hold-up asked for. */
        const val CALM_MS = 150_000L
        const val FORGET_MS = 7_200_000L
        /** A cushion for a hold-up is this much longer than it. */
        const val SPARE = 2.0

        fun decode(s: String?): LiveCushion {
            val c = LiveCushion(); val p = (s ?: "").split(' ')
            val k = p.getOrNull(0)?.toDoubleOrNull() ?: return c; val f = p.getOrNull(1)?.toDoubleOrNull() ?: return c
            if (k in LEAST..MOST && f in LEAST..MOST) { c.keep = k; c.floor = f }
            return c
        }

        /** What to ask the server for: nothing (then it keeps [MOST]) on a line that costs by the megabyte, which is one on the move, or while the cushion is whole. */
        fun ask(keep: Double, metered: Boolean): Double? = if (metered || keep >= MOST) null else keep
    }
}
