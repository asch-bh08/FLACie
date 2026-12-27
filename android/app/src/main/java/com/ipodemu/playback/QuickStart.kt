package com.ipodemu.playback

/**
 * How much of a song must be there before it sounds (4q1). 1.5 s everywhere was most of the wait after a tap on a good line; a line measured to carry
 * several lossless songs at once starts on [START_US] and fills up while it plays. Should it run dry in those first seconds after all, it goes on after
 * [AGAIN_US], not after the long wait a weak line needs. A line that is weak, or not measured yet, keeps the old waits. Pure.
 */
class QuickStart {
    @Volatile private var quick = false

    /** Null: the ordinary rule decides. */
    fun start(bufferedUs: Long, rebuffering: Boolean, lineBps: Long, measuredBytes: Long): Boolean? {
        val good = lineBps >= FAST_BPS && measuredBytes >= StreamQuality.MIN_MEASURED_BYTES
        if (rebuffering) return if (quick && good) bufferedUs >= AGAIN_US else null
        if (!good) { quick = false; return null }
        return (bufferedUs >= START_US).also { if (it) quick = bufferedUs < SAFE_US }
    }

    /** Asked while the song loads: once this much is ahead the quick start is over. */
    fun buffered(us: Long) { if (us >= SAFE_US) quick = false }

    companion object {
        const val START_US = 250_000L
        const val AGAIN_US = 1_000_000L
        const val SAFE_US = 5_000_000L
        /** Eight or so CD-quality songs at once, or two of the largest files. */
        const val FAST_BPS = 10_000_000L
    }
}
