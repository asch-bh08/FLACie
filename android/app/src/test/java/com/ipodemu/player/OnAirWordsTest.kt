package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Test

/** 4s9: on a station the quality label says ON AIR, with the station's own quality after it. */
class OnAirWordsTest {
    @Test fun theLabelSaysOnAirThenTheQuality() {
        assertEquals("ON AIR" to "MP3 128 kbps", onAirWords(true, "MP3 128 kbps")); assertEquals("ON AIR" to "", onAirWords(true, null)); assertEquals("STOPPED" to "", onAirWords(false, " "))
    }
}
