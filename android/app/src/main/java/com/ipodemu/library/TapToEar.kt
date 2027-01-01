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

    private val infos = java.util.concurrent.ConcurrentHashMap<String, Info>()
    fun remember(t: Track, i: Info) { infos[t.path] = i }
    fun known(t: Track): Info? = infos[t.path]

    /**
     * What Now Playing says after "Streaming": the codec and the rate really being streamed ("AAC 131 kbps"), "" while neither is known (5c7; the web's StreamLabel.Facts).
     * [mime]: the sound the player found in the stream. The rate is measured from the stream's whole size and length; while the size is not known, the average the stream itself
     * names ([averageBps]). What FLACie Web's finder said ([known]) is a promise and never shown here: its number is the song's highest rate, or a guess.
     */
    fun facts(mime: String?, averageBps: Int, bytes: Long, durationMs: Long): String {
        val m = (mime ?: "").lowercase()
        val codec = when {
            m.isEmpty() -> return ""
            "flac" in m -> "FLAC"; "alac" in m -> "ALAC"; "mp4a" in m || "aac" in m -> "AAC"; "mpeg" in m -> "MP3"
            "opus" in m -> "OPUS"; "vorbis" in m -> "OGG"; "raw" in m || "wav" in m -> "WAV"; else -> ""
        }
        val kbps = if (bytes > 0 && durationMs > 0) Math.round(bytes * 8.0 / durationMs).toInt() else if (averageBps > 0) Math.round(averageBps / 1000.0).toInt() else 0
        return listOf(codec, if (kbps > 0) "$kbps kbps" else "").filter { it.isNotEmpty() }.joinToString(" ")
    }

    /** "AAC 131k", or nothing when it is not known (the web's StreamLabel.Quality). */
    fun quality(i: Info): String = formatOf(i) ?: ""

    private fun formatOf(i: Info): String? = listOf(i.format, if (i.kbps > 0) "${i.kbps}k" else "").filter { it.isNotBlank() }.joinToString(" ").ifBlank { null }

    /** Set by the player: called on the main thread when the lossless file of a streaming song lands (see PlayerController.swapToLossless). */
    @Volatile var swapper: ((stream: Track, file: Track) -> Unit)? = null

    /** Set by the player: puts the first [TapWarm.HEAD_BYTES] of a stream address into its cache; cancelled with the coroutine ([TapWarm]). */
    @Volatile var warm: (suspend (url: String) -> Unit)? = null

    private class Ready(val info: Info, val at: Long)
    private val ready = java.util.concurrent.ConcurrentHashMap<String, Ready>()
    /** FLACie Web found [key]'s link ([aheadKey]) while its row was on the screen. */
    fun found(key: String, i: Info, nowMs: Long) { if (ready.size >= 400) ready.entries.sortedBy { it.value.at }.take(100).forEach { ready.remove(it.key) }; ready[key] = Ready(i, nowMs) }
    /** What [key] plays as when its link is known: the tap plays it at once, instead of asking FLACie Web once more whether it can (4r7). Null: ask. */
    fun readyFor(key: String, nowMs: Long): Info? = ready[key]?.takeIf { nowMs - it.at in 0..READY_MS }?.info
    /** A link that did not play after all: its next tap asks again. */
    fun lost(key: String) { ready.remove(key) }
    /** FLACie Web keeps a link for longer than this, and finds a new one by itself when it has ended. */
    const val READY_MS = 45 * 60_000L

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
