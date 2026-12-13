package com.ipodemu.player

import com.ipodemu.library.AudioFacts
import org.junit.Assert.assertEquals
import org.junit.Test

/** Owner, 12 Dec: "wtrf is thast labe" (a raw "PCM_S16LE" chip). The phone names a format as the web's MediaInfo.PlainFormat does. */
class FormatNameTest {
    private fun name(codec: String) = buildAudioInfo(AudioFacts.Fact(codec, 44_100, 16, 0), "", null, 0, 2, 0, 0).codec

    @Test fun plainNamesMatchTheWeb() {
        mapOf("pcm_s16le" to "WAV", "pcm_s24le" to "WAV", "pcm_s16be" to "AIFF", "flac" to "FLAC", "alac" to "ALAC", "mpeg" to "MP3",
            "aac" to "AAC", "opus" to "OPUS", "vorbis" to "OGG", "wmav2" to "WMA", "dsd_lsbf" to "DSD").forEach { (c, shown) -> assertEquals(c, shown, name(c)) }
    }
}
