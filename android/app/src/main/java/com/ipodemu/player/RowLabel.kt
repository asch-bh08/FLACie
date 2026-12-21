package com.ipodemu.player

import com.ipodemu.library.hiRes
import com.ipodemu.library.AudioFacts

/**
 * The format label on a song row, the same as the web's (owner, 13 Dec, 1b6/1b9: "…"): the codec in capitals ("FLAC", "MP3", "M4A"), "✦ Hi-Res" for a Hi-Res file, and a ✓ after it only when the song is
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

/** The label for one song row or card, remembered per song: the same everywhere a song is listed (owner, 21 Dec, 3k9: "…"). Redraws when the song's format is read or it is kept offline or removed. */
@androidx.compose.runtime.Composable
internal fun rememberRowLabel(t: com.ipodemu.library.Track): String? {
    val app = LocalApp.current
    return androidx.compose.runtime.remember(t, AudioFacts.version, app.offline.stateRev) {
        RowLabel.of(AudioFacts.of(t)?.codec, t.hiRes, app.offline.stateOf(t.path) == com.ipodemu.library.offline.OfflineState.DONE) }
}
