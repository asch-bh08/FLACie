package com.ipodemu.playback

import kotlin.math.pow

/**
 * "Even out volume": Jellyfin measures each song's loudness when it scans the library and gives the gain (in dB) that brings it to a common level
 * (`NormalizationGain` on the item). Loud songs are turned down, quiet ones up as far as the volume setting leaves room. Pure, unit-tested.
 * Jellyfin's gain aims at -18 LUFS; songs play at -11, Spotify's "Loud" (4x9). The web's rule: SleepAndSpeed.cs.
 */
object Loudness {
    /** Never turn a song down by more than this. */
    const val MAX_CUT_DB = 15f
    /** Never turn a song up by more than this (and never past full volume). */
    const val MAX_BOOST_DB = 6f
    /** From Jellyfin's -18 LUFS up to -11. */
    const val LIFT_DB = 7f
    /** The gain taken for a song nobody has measured yet (just landed, streamed): the middle of a library of 15,600 songs. */
    const val TYPICAL_GAIN_DB = -8.3f

    /** What a song is really turned up or down by, in dB. */
    fun db(gainDb: Float): Float = ((if (gainDb.isNaN() || gainDb.isInfinite()) TYPICAL_GAIN_DB else gainDb) + LIFT_DB).coerceIn(-MAX_CUT_DB, MAX_BOOST_DB)

    /** The multiplier for the player's volume: 1 when the setting is off. */
    fun factor(gainDb: Float, enabled: Boolean): Float = if (enabled) 10.0.pow(db(gainDb) / 20.0).toFloat() else 1f

    /** The volume to give the player: what the person set, times the levelling, never above full, then the fade. */
    fun output(volume: Float, fade: Float, factor: Float): Float = (volume * factor).coerceIn(0f, 1f) * fade.coerceIn(0f, 1f)

    /** What a quiet song needs past full volume, in hundredths of a dB for the phone's own loudness effect, whose limiter holds the peaks (4x9); 0 = nothing. */
    fun liftMb(volume: Float, factor: Float): Int = (2000 * kotlin.math.log10((volume * factor).coerceIn(1f, 2f))).toInt().let { if (it < 25) 0 else it }

    /** A Remix studio preview's volume: the app's volume and the song's evening-out, as the song itself plays (owner, 13 Dec: "…"). */
    fun preview(volume: Float, gainDb: Float, enabled: Boolean): Float = output(volume, 1f, factor(gainDb, enabled))
}
