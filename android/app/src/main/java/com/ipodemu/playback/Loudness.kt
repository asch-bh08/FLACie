package com.ipodemu.playback

import kotlin.math.pow

/**
 * "Even out volume": Jellyfin measures each song's loudness when it scans the library and gives the gain (in dB) that brings it to a common level
 * (`NormalizationGain` on the item). Loud songs are turned down, quiet ones up as far as the volume setting leaves room. Pure, unit-tested.
 * Jellyfin's gain aims at -18 LUFS; songs play at -14, as loud as the streaming services (4w5). The web's rule: SleepAndSpeed.cs.
 */
object Loudness {
    /** Never turn a song down by more than this. */
    const val MAX_CUT_DB = 15f
    /** Never turn a song up by more than this (and never past full volume). */
    const val MAX_BOOST_DB = 6f
    /** From Jellyfin's -18 LUFS up to -14. */
    const val LIFT_DB = 4f
    /** The gain taken for a song nobody has measured yet (just landed, streamed): the middle of a library of 15,600 songs. */
    const val TYPICAL_GAIN_DB = -8.3f

    /** What a song is really turned up or down by, in dB. */
    fun db(gainDb: Float): Float = ((if (gainDb.isNaN() || gainDb.isInfinite()) TYPICAL_GAIN_DB else gainDb) + LIFT_DB).coerceIn(-MAX_CUT_DB, MAX_BOOST_DB)

    /** The multiplier for the player's volume: 1 when the setting is off. */
    fun factor(gainDb: Float, enabled: Boolean): Float = if (enabled) 10.0.pow(db(gainDb) / 20.0).toFloat() else 1f

    /** The volume to give the player: what the person set, times the fade and the levelling, never above full. */
    fun output(volume: Float, fade: Float, factor: Float): Float = (volume * fade * factor).coerceIn(0f, 1f)

    /** A Remix studio preview's volume: the app's volume and the song's evening-out, as the song itself plays (owner, 13 Dec: "…"). */
    fun preview(volume: Float, gainDb: Float, enabled: Boolean): Float = output(volume, 1f, factor(gainDb, enabled))
}
