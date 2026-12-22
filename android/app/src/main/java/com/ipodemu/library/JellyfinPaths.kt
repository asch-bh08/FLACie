package com.ipodemu.library

/**
 * A Jellyfin song's address is the server plus "/Audio/<id>/stream...": the id stays the same when the server's address changes, the rest doesn't. A playlist
 * saved under an older address (owner, 2 Nov: Wild Ones kept "…" after the server moved to its ts.net name, and never played
 * in the car) is matched by the id, or moved onto the server in use now. Pure, unit-tested.
 */
object JellyfinPaths {
    /** The song's Jellyfin id (lower case), or null for an address that is not a Jellyfin stream. */
    fun idOf(path: String): String? {
        // by hand, not with a Regex: this is asked for every song of a queue or a library, often on the main thread
        if (!path.startsWith("http")) return null
        var at = path.indexOf(AUDIO, ignoreCase = true)
        while (at >= 0) {
            val from = at + AUDIO.length; val end = from + 32
            if (end < path.length && path[end] == '/' && (from until end).all { path[it] in '0'..'9' || path[it] in 'a'..'f' || path[it] in 'A'..'F' }) return path.substring(from, end).lowercase()
            at = path.indexOf(AUDIO, at + 1, ignoreCase = true)
        }
        return null
    }
    private const val AUDIO = "/Audio/"

    /** Jellyfin's Opus 128k conversion of the song at [path] (a plain stream, not HLS), or null for an address that is not a Jellyfin stream or when [userId] is blank. */
    fun opusUrl(path: String, userId: String, deviceId: String, bitrate: Int = 128_000): String? {
        val id = idOf(path) ?: return null
        if (userId.isBlank()) return null
        val base = path.substring(0, path.indexOf("/Audio/", ignoreCase = true))
        return "$base/Audio/$id/universal?UserId=$userId&DeviceId=$deviceId&MaxStreamingBitrate=$bitrate&AudioBitRate=$bitrate" +
            "&Container=opus&TranscodingContainer=opus&TranscodingProtocol=http&AudioCodec=opus&MaxAudioChannels=2&StartTimeTicks=0"
    }

    /** [path] on the server at [base] ("https://host[:port]"), the part from "/Audio/" on kept as it is; unchanged when it is not a Jellyfin stream or [base] is blank. */
    fun rebase(path: String, base: String): String {
        val b = base.trim().trimEnd('/')
        if (b.isEmpty() || idOf(path) == null) return path
        val at = path.indexOf("/Audio/", ignoreCase = true)
        return if (at < 0) path else b + path.substring(at)
    }
}
