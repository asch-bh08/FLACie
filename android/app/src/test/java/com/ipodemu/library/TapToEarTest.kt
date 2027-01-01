package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TapToEarTest {
    @Test fun queryEncodesNamesAndSeconds() =
        assertEquals("artist=Simon+%26+Garfunkel&title=The+Boxer&dur=308", TapToEar.query("Simon & Garfunkel", "The Boxer", 308_400))

    @Test fun lateLinkIsNotPlayed() {
        assertTrue(TapToEar.inTime(1_000, 3_000))
        assertFalse(TapToEar.inTime(1_000, 3_001))
    }

    // owner, 11 Dec ~23:15: "Hello" took ~10 s: a link that came after 2 s was dropped and the whole download was waited for instead
    @Test fun aLateLinkStillPlaysWhileThisIsTheLatestTapAndTheFileHasNotLanded() {
        assertTrue(TapToEar.playLate(askedAtMs = 1_000, nowMs = 6_000, latestTapAtMs = 1_000, fileLanded = false))
    }
    @Test fun aLateLinkIsDroppedOnceAnotherSongWasTapped() =
        assertFalse(TapToEar.playLate(askedAtMs = 1_000, nowMs = 6_000, latestTapAtMs = 3_000, fileLanded = false))
    @Test fun aLateLinkIsDroppedOnceTheFileLanded() =
        assertFalse(TapToEar.playLate(askedAtMs = 1_000, nowMs = 6_000, latestTapAtMs = 1_000, fileLanded = true))
    @Test fun aVeryLateLinkIsDropped() =
        assertFalse(TapToEar.playLate(askedAtMs = 1_000, nowMs = 17_000, latestTapAtMs = 1_000, fileLanded = false))

    @Test fun trackPointsAtTheProxy() {
        val t = TapToEar.track("https://web.example/", "Sia", "Chandelier", "1000 Forms of Fear", 216_000)
        assertEquals("https://web.example/api/stream?artist=Sia&title=Chandelier&dur=216", t.path)
        assertEquals(TrackSource.CLOUD, t.source)
    }

    /** 25 Dec, 4l0: a song played by its name was never downloaded, so its row may not say so. */
    @Test fun aSongPlayedByItsNameIsNoDownload() {
        val t = TapToEar.track("https://w", "Sia", "Chandelier", "", 216_000)
        assertTrue(TapToEar.byName(t)); assertFalse(DownloadTags.isCloud(t)); assertNull(DownloadTags.cloudAdded(t))
        val filed = t.copy(path = "https://jf/Audio/1/universal"); assertTrue(DownloadTags.isCloud(filed)); assertNotNull(DownloadTags.cloudAdded(filed))
    }

    @Test fun badgeNamesTheRealStream() {
        assertEquals("not read yet: nothing, never a guess", "", TapToEar.facts(null, 0, 0, 0)); assertEquals("", TapToEar.facts(null, 131_000, 3_536_000, 216_000))
        assertEquals("measured", "AAC 129 kbps", TapToEar.facts("audio/mp4a-latm", 0, 3_483_000, 216_000))
        assertEquals("before the stream's own number", "AAC 129 kbps", TapToEar.facts("audio/mp4a-latm", 160_000, 3_483_000, 216_000))
        assertEquals("the size is not known yet", "MP3 320 kbps", TapToEar.facts("audio/mpeg", 320_000, -1, 216_000))
        assertEquals("only the codec is known", "OPUS", TapToEar.facts("audio/opus", -1, 0, androidx.media3.common.C.TIME_UNSET))
        assertEquals("FLAC 900 kbps", TapToEar.facts("audio/flac", -1, 24_300_000, 216_000))
    }
}
