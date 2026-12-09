package com.ipodemu.library

import java.net.URLEncoder

/**
 * Tap-to-ear (docs/HANDOFF-2026-12-08.md, bottom): a song that isn't in the library plays from FLACie Web's /api/stream at once while the download runs.
 * No link, or one that took too long, changes nothing: only the download runs, exactly as before.
 */
object TapToEar {
    /** Past this from the tap, a link that comes is not played (the person has moved on): the old path only. */
    const val BUDGET_MS = 2_000L

    fun query(artist: String, title: String, durationMs: Long): String =
        "artist=${URLEncoder.encode(artist, "UTF-8")}&title=${URLEncoder.encode(title, "UTF-8")}&dur=${durationMs / 1000}"

    fun inTime(askedAtMs: Long, nowMs: Long): Boolean = nowMs - askedAtMs <= BUDGET_MS

    /** The temporary song that plays the stream; its path is the proxy address, so the player sends the account's token with it. */
    fun track(webUrl: String, artist: String, title: String, album: String, durationMs: Long): Track = Track(
        path = "${webUrl.trimEnd('/')}/api/stream?${query(artist, title, durationMs)}", title = title, artist = artist, album = album, albumArtist = artist,
        genre = "", trackNo = 0, discNo = 0, durationMs = durationMs, year = 0, isMusic = true, artKey = CoverLookup.key(artist, album, title),
        mtime = System.currentTimeMillis(), size = 0, source = TrackSource.CLOUD,
    )
}
