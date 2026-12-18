package com.ipodemu.playback

/** A private session (owner, 17 Dec, 2c4: "start playing it in a private session"): what plays stays out of the listening history and
 * what FLACie learns from it, until it is turned off or six hours pass, so it is never left on by mistake. A heart is still kept: it was asked for. */
object PrivateSession {
    const val HOURS = 6
    fun until(on: Boolean, now: Long = System.currentTimeMillis()): Long = if (on) now + HOURS * 3_600_000L else 0L
    fun on(until: Long, now: Long = System.currentTimeMillis()): Boolean = until > now
    fun keepsOut(kind: Int): Boolean = kind == com.ipodemu.library.ListenKind.PLAY
}
