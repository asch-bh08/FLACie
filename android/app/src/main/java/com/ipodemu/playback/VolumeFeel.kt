package com.ipodemu.playback

import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.min

/**
 * How the volume moves under a finger (owner, 3 Dec: "exponential, so if I swipe fast it goes faster") and the volume dial's numbers: the web's
 * FLACie.Core.VolumeFeel, the same rules and the same tests. A slow drag follows the finger; a fast one goes up to four times as far.
 */
object VolumeFeel {
    /** Below this speed (dp a millisecond) the level follows the finger one for one. */
    const val CALM = 0.3f
    const val MAX_GAIN = 4f
    /** The dial's sweep: 270 degrees, from 7:30 (silent) round to 4:30 (max); angles clockwise from 3 o'clock. */
    const val SWEEP = 270f
    const val START = 135f

    fun gain(speed: Float): Float = min(MAX_GAIN, exp(max(0f, abs(speed) - CALM) * 1.6f))
    fun move(level: Float, moved: Float, speed: Float): Float = (level + moved * gain(speed)).coerceIn(0f, 1f)
    fun angle(level: Float): Float = START + SWEEP * level.coerceIn(0f, 1f)
    fun tick(level: Float): Int = floor(level.coerceIn(0f, 1f) * 20 + 1e-6f).toInt()

    fun db(level: Float): String = when {
        level <= 0.0005f -> "Silent"
        level >= 0.9995f -> "0 dB"
        else -> String.format(java.util.Locale.ROOT, "%.1f dB", 20 * log10(level))
    }
}
