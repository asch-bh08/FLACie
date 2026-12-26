package com.ipodemu.library

import java.net.URLEncoder

/**
 * Tap-to-ear (docs/HANDOFF-2026-12-08.md, bottom): a song that isn't in the library plays from FLACie Web's /api/stream at once while the download runs.
 * No link, or one that took too long, changes nothing: only the download runs, exactly as before.
 */
object TapToEar {
    /** Past this from the tap, a link that comes is not played (the person has moved on): the old path only. */
    const val BUDGET_MS = 2_000L

    /** [url]: the exact upload (a SoundCloud remix, 9 Dec: "I want the exact SoundCloud remix"), else the song is found by name. */
    fun query(artist: String, title: String, durationMs: Long, url: String = ""): String =
        "artist=${URLEncoder.encode(artist, "UTF-8")}&title=${URLEncoder.encode(title, "UTF-8")}&dur=${durationMs / 1000}" +
            (if (url.isNotEmpty()) "&url=${URLEncoder.encode(url, "UTF-8")}" else "")

    /** What FLACie Web said would play: the live badge names the real stream (owner: badges must name the real file). */
    data class Info(val source: String, val format: String, val kbps: Int)

    fun parseInfo(json: String): Info? = try {
        val o = org.json.JSONObject(json)
        Info(o.optString("source"), o.optString("format"), o.optInt("bitrate"))
    } catch (_: Exception) { null }

    private val infos = androidx.compose.runtime.mutableStateMapOf<String, Info>()   // (a state: an album's row says it the moment it is known, 4l8)
    fun remember(t: Track, i: Info) { infos[t.path] = i }

    /** An album row's label once a song that is no file here can be heard (4l8, as the web's StreamLabel.Row): "Streaming · 131 kbps · AAC"; null while nothing is known. */
    fun rowLabel(t: Track): String? = infos[t.path]?.let(::rowLabel)
    fun rowLabel(i: Info): String = listOf("Streaming", if (i.kbps > 0) "${i.kbps} kbps" else "", i.format.trim().uppercase()).filter { it.isNotEmpty() }.joinToString(" · ")

    /** "Streaming · YouTube · AAC 131k", or plain "Streaming" for a stream we know nothing more about. */
    fun label(t: Track): String = infos[t.path]?.let { i ->
        listOfNotNull("Streaming", sourceName(i.source), listOf(i.format, if (i.kbps > 0) "${i.kbps}k" else "").filter { it.isNotBlank() }.joinToString(" ").ifBlank { null }).joinToString(" · ")
    } ?: "Streaming"

    private fun sourceName(s: String) = when (s.lowercase()) { "youtube" -> "YouTube"; "soundcloud" -> "SoundCloud"; "" -> null; else -> s }

    /** Set by the player: called on the main thread when the lossless file of a streaming song lands (see PlayerController.swapToLossless). */
    @Volatile var swapper: ((stream: Track, file: Track) -> Unit)? = null

    /** Set by the player: puts the first [TapWarm.HEAD_BYTES] of a stream address into its cache; cancelled with the coroutine ([TapWarm]). */
    @Volatile var warm: (suspend (url: String) -> Unit)? = null

    fun inTime(askedAtMs: Long, nowMs: Long): Boolean = nowMs - askedAtMs <= BUDGET_MS

    /** The latest tap that asked for a stream (its time), so a late link knows whether the person has moved on. */
    @Volatile var latestTapAtMs = 0L
    /** How late a link may still play. */
    const val LATE_MS = 15_000L
    /** A link past [BUDGET_MS] still plays while this is still the latest tap and the file has not landed: waiting for the whole download instead
     *  is what made "Hello" take ~10 s (owner, 11 Dec ~23:15). */
    fun playLate(askedAtMs: Long, nowMs: Long, latestTapAtMs: Long, fileLanded: Boolean): Boolean =
        !fileLanded && latestTapAtMs == askedAtMs && nowMs - askedAtMs <= LATE_MS

    /** A song that plays by its artist and title, with no file of its own ([track]). */
    fun byName(t: Track): Boolean = "/api/stream?" in t.path

    /** The temporary song that plays the stream; its path is the proxy address, so the player sends the account's token with it. */
    fun track(webUrl: String, artist: String, title: String, album: String, durationMs: Long, url: String = ""): Track = Track(
        path = "${webUrl.trimEnd('/')}/api/stream?${query(artist, title, durationMs, url)}", title = title, artist = artist, album = album, albumArtist = artist,
        genre = "", trackNo = 0, discNo = 0, durationMs = durationMs, year = 0, isMusic = true, artKey = CoverLookup.key(artist, album, title),
        mtime = System.currentTimeMillis(), size = 0, source = TrackSource.CLOUD,
    )
}
