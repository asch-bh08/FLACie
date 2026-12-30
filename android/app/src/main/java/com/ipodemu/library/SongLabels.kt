package com.ipodemu.library

/**
 * A song's one label (4u6): where it plays from (the mark in front) and its quality, or for a song that is not in the library its state.
 * [kind] is the colour (hires, lossless, lossy, cloud, dl), [mark] the sign in front (jf, nas, phone, cloud, dl), [more] what only a wide row adds.
 */
data class SongLabel(val kind: String, val mark: String, val word: String, val more: String = "") {
    /** What TalkBack reads, as the web's. */
    val spoken: String get() = when (mark) { "jf" -> "Jellyfin"; "nas" -> "Server"; "phone" -> "On this phone"; "dl" -> "Download"; else -> "Online" } +
        (if (word.isEmpty()) "" else ", $word") + (if (more.isEmpty()) "" else " $more")
}

/** What that label says, the one rule for every list on the phone (the web's: SongLabels.cs, tested the same way). */
object SongLabels {
    /**
     * [quality]: the short format ("FLAC", "Hi-Res", "" while it is not known). [stream]: no file here, it plays by its name. [running]: the stage of its download.
     * [heard]: an album's song that is no file here, the format it can be heard in once there is one (4l8). [album]: an album's page: such a song says nothing until then, and a
     * file just in says no Streaming (4l0, 4l8). [plain]: a list that never says where a song comes from: only the library's own songs have a label (4l0).
     * [kept]: the song is on this phone for listening without signal: the phone with its tick stands where the source's mark would (4z4).
     */
    fun of(
        source: TrackSource, quality: String, hiRes: Boolean = false, lossless: Boolean = true, stream: Boolean = false, streamQuality: String = "",
        running: String? = null, heard: String? = null, album: Boolean = false, plain: Boolean = false, kept: Boolean = false,
    ): SongLabel? {
        val kind = if (hiRes) "hires" else if (lossless || quality.isEmpty()) "lossless" else "lossy"
        if (kept) return SongLabel(kind, "phone", quality.ifEmpty { heard ?: "" })
        if (stream && plain) return null
        if (source == TrackSource.CLOUD || stream) {
            if (running != null && !plain) return SongLabel("dl", "dl", percent(running)?.let { "$it %" } ?: "Downloading")
            if (stream && album && heard == null) return null
            if (stream || !album && !plain) return SongLabel("cloud", "cloud", SourceLabel.NEW_DOWNLOAD, if (stream) heard ?: streamQuality else quality)
            // a file just in: it is on the server, and looks like the songs round it
            return if (quality.isEmpty()) null else SongLabel(kind, "nas", quality)
        }
        return SongLabel(kind, when (source) { TrackSource.JELLYFIN -> "jf"; TrackSource.LOCAL, TrackSource.IPOD -> "phone"; else -> "nas" }, quality)
    }

    /** How far a running download is, out of its stage message ("Downloading 55%..."); null while it says no number. */
    fun percent(said: String?): Int? = Regex("""(\d{1,3})(?:[.,]\d+)?\s?%""").find(said ?: "")?.groupValues?.get(1)?.toInt()?.takeIf { it <= 100 }
}
