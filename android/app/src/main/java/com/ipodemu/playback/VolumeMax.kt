package com.ipodemu.playback

import android.content.Context
import android.media.AudioManager

/**
 * Volume to max in one move, for "vibe moments" (owner, 30 Nov), and the same move again goes back to where it was: the web's
 * FLACie.Core.VolumeMax, same rule and same tests. On the phone it is the phone's own media volume (the app's own level is already full);
 * Android's hearing warning for headphones still applies.
 */
object VolumeMax {
    /** Where to go and what to remember, as fractions of full: below max, to max (remembering the level left); at max, back (60% if nothing). */
    fun toggle(current: Float, before: Float?): Pair<Float, Float?> =
        if (current < 0.995f) 1f to current else (before?.takeIf { it > 0f && it < 0.995f } ?: 0.6f) to null

    private var before: Float? = null
    /** The level Max goes back to (null when not at max). */
    val beforeMax: Float? get() = before

    /** Toggles the media volume; true when it is now at max. */
    fun toggle(ctx: Context): Boolean {
        val am = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        val max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
        val (to, keep) = toggle(am.getStreamVolume(AudioManager.STREAM_MUSIC) / max.toFloat(), before)
        before = keep
        am.setStreamVolume(AudioManager.STREAM_MUSIC, Math.round(to * max), AudioManager.FLAG_SHOW_UI)
        return am.getStreamVolume(AudioManager.STREAM_MUSIC) >= max
    }
}
