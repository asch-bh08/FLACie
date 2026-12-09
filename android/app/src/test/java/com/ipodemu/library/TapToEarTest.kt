package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class TapToEarTest {
    @Test fun queryEncodesNamesAndSeconds() =
        assertEquals("artist=Simon+%26+Garfunkel&title=The+Boxer&dur=308", TapToEar.query("Simon & Garfunkel", "The Boxer", 308_400))

    @Test fun lateLinkIsNotPlayed() {
        assertTrue(TapToEar.inTime(1_000, 3_000))
        assertFalse(TapToEar.inTime(1_000, 3_001))
    }

    @Test fun trackPointsAtTheProxy() {
        val t = TapToEar.track("https://web.example/", "Sia", "Chandelier", "1000 Forms of Fear", 216_000)
        assertEquals("https://web.example/api/stream?artist=Sia&title=Chandelier&dur=216", t.path)
        assertEquals(TrackSource.CLOUD, t.source)
    }

    @Test fun badgeNamesTheRealStream() {
        val t = TapToEar.track("https://w", "Sia", "Chandelier", "", 216_000)
        assertEquals("Streaming", TapToEar.label(t))
        TapToEar.remember(t, TapToEar.parseInfo("""{"source":"youtube","format":"AAC","bitrate":131,"durationSec":216}""")!!)
        assertEquals("Streaming · YouTube · AAC 131k", TapToEar.label(t))
    }
}
