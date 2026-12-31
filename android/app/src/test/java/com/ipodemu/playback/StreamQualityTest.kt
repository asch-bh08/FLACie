package com.ipodemu.playback

import com.ipodemu.library.JellyfinPaths
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class StreamQualityTest {
    private val flac = StreamQuality.Pick.FLAC
    private val opus = StreamQuality.Pick.OPUS

    @Test fun under_1_5_mbps_picks_opus() {
        assertEquals(opus, StreamQuality.pick(1_499_999, flac))
        assertEquals(opus, StreamQuality.pick(300_000, opus))
    }

    @Test fun above_4_mbps_picks_flac() {
        assertEquals(flac, StreamQuality.pick(4_000_001, opus))
        assertEquals(flac, StreamQuality.pick(40_000_000, flac))
    }

    @Test fun in_between_keeps_the_current_choice() {
        for (bps in listOf(1_500_000L, 2_500_000L, 4_000_000L)) { assertEquals(opus, StreamQuality.pick(bps, opus)); assertEquals(flac, StreamQuality.pick(bps, flac)) }
    }

    @Test fun a_guess_before_enough_bytes_is_not_the_line() {
        // a fresh install: the meter's start value can read weak, but little has been downloaded -- no switch to Opus (the b106 smoke failure)
        assertEquals(flac, StreamQuality.pick(300_000, flac, 0))
        assertEquals(flac, StreamQuality.pick(300_000, flac, StreamQuality.MIN_MEASURED_BYTES - 1))
        assertEquals(opus, StreamQuality.pick(300_000, flac, StreamQuality.MIN_MEASURED_BYTES))
        assertEquals(opus, StreamQuality.pick(40_000_000, opus, 1024))
    }

    @Test fun nothing_measured_keeps_the_current_choice() {
        assertEquals(opus, StreamQuality.pick(0, opus)); assertEquals(flac, StreamQuality.pick(-1, flac))
    }

    @Test fun only_automatic_converts() {
        assertTrue(StreamQuality.opusNow(0, opus))
        assertFalse(StreamQuality.opusNow(0, flac))
        assertFalse(StreamQuality.opusNow(1, opus))   // Always full
        assertFalse(StreamQuality.opusNow(2, opus))   // Data saver has its own copy
    }

    @Test fun a_downloaded_song_is_never_transcoded() {
        assertEquals(PlaySource.From.LOCAL, PlaySource.choose(ownAlac = false, local = true, needsTranscode = false, dataSaverPinned = false, hlsPossible = true, weakOpus = true, opusPossible = true))
        assertEquals(PlaySource.From.LOCAL, PlaySource.choose(false, true, false, true, true, weakOpus = true, opusPossible = true))
    }

    @Test fun a_streamed_song_on_a_weak_line_is_the_opus_copy_when_it_can_be_made() {
        assertEquals(PlaySource.From.OPUS, PlaySource.choose(false, false, false, false, true, weakOpus = true, opusPossible = true))
        assertEquals(PlaySource.From.STREAM, PlaySource.choose(false, false, false, false, true, weakOpus = true, opusPossible = false))
        assertEquals(PlaySource.From.STREAM, PlaySource.choose(false, false, false, false, true, weakOpus = false, opusPossible = true))
    }

    @Test fun the_opus_copy_is_jellyfins_128k_conversion() {
        val id = "0123456789abcdef0123456789abcdef"
        val url = JellyfinPaths.opusUrl("https://jf.example/jellyfin/Audio/$id/stream?static=true", "u1", "dev1")!!
        assertTrue(url.startsWith("https://jf.example/jellyfin/Audio/$id/universal?"))
        for (part in listOf("UserId=u1", "DeviceId=dev1", "Container=opus", "AudioCodec=opus", "MaxStreamingBitrate=128000", "AudioBitRate=128000")) assertTrue(part, url.contains(part))
    }

    @Test fun an_opus_song_that_fails_is_retried_once_on_flac() {
        val opusUri = "https://jf/Audio/0123456789abcdef0123456789abcdef/universal?AudioCodec=opus&Container=opus"
        val flacUri = "https://jf/Audio/0123456789abcdef0123456789abcdef/stream?static=true"
        assertTrue(StreamQuality.isOpusUri(opusUri))
        assertFalse(StreamQuality.isOpusUri(flacUri))
        assertTrue(StreamQuality.retryOnFlac(opusUri, alreadyRetried = false))
        assertFalse(StreamQuality.retryOnFlac(opusUri, alreadyRetried = true))
        assertFalse(StreamQuality.retryOnFlac(flacUri, alreadyRetried = false))
    }

    @Test fun after_an_opus_failure_flac_stays_until_the_meter_has_measured_again() {
        val heldAt = 10L * 1024 * 1024
        // a weak figure straight after the failure does not send the next songs back to Opus
        assertEquals(flac, StreamQuality.pick(300_000, flac, heldAt + StreamQuality.MIN_MEASURED_BYTES - 1, heldAt))
        assertEquals(opus, StreamQuality.pick(300_000, flac, heldAt + StreamQuality.MIN_MEASURED_BYTES, heldAt))
    }

    @Test fun no_opus_copy_for_other_addresses_or_without_a_sign_in() {
        assertNull(JellyfinPaths.opusUrl("/storage/emulated/0/Music/a.flac", "u1", "d"))
        assertNull(JellyfinPaths.opusUrl("http://nas/music/a.flac", "u1", "d"))
        assertNull(JellyfinPaths.opusUrl("https://jf.example/Audio/0123456789abcdef0123456789abcdef/stream", "", "d"))
    }

    // 31 Dec: on a weak line a live station went back to its first seconds again and again, and a drag on the seek line began the song anew
    @Test fun aJumpInTheSmallCopyNeedsAnotherVersion() {
        val copy = JellyfinPaths.opusUrl("https://jf.example/Audio/0123456789abcdef0123456789abcdef/stream?static=true", "u1", "d")!!
        assertTrue(StreamQuality.jumpNeedsOther(copy, seekable = false, whole = false))
        assertFalse(StreamQuality.jumpNeedsOther(copy, seekable = false, whole = true))
        assertFalse(StreamQuality.jumpNeedsOther(copy, seekable = true, whole = false))
        assertFalse(StreamQuality.jumpNeedsOther("https://jf.example/Audio/0123456789abcdef0123456789abcdef/stream?static=true", seekable = false, whole = false))
    }
}
