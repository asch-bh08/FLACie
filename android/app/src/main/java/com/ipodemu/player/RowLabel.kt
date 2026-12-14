package com.ipodemu.player

/**
 * The format label on a song row, the same as the web's (owner, 13 Dec, 1b6/1b9: "the label jst becomes the codec if in libary ... only have it
 * [the tick] for offline"): the codec in capitals ("FLAC", "MP3", "M4A"), "✦ Hi-Res" for a Hi-Res file, and a ✓ after it only when the song is
 * kept on this phone. Null when the format isn't known yet (nothing is shown rather than a guess).
 */
object RowLabel {
    fun of(codec: String?, hiRes: Boolean, offline: Boolean): String? {
        val name = when {
            hiRes -> "✦ Hi-Res"
            codec.isNullOrBlank() -> return if (offline) "✓" else null
            else -> when (val c = codec.lowercase()) { "mpeg", "mp3" -> "MP3"; "aac", "alac", "m4a", "mp4" -> "M4A"; "vorbis", "ogg" -> "OGG"; else -> c.uppercase() }
        }
        return if (offline) "$name ✓" else name
    }
}
