package com.ipodemu.playback

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class OfflineDjLineTest {
    @Test fun everyOtherSongGetsALineInThePhonesVoice() {
        val c = OfflineDjLine.cue("Zero", "Yeah Yeah Yeahs", "Spitfire", "The Prodigy", 0)
        assertNotNull(c); c!!
        assertNull("no clip: the phone says it", c.clip)
        assertTrue(c.backup)
        assertEquals("That was Zero. Next, Spitfire by The Prodigy.", c.text)
        assertNull(OfflineDjLine.cue("Zero", "Yeah Yeah Yeahs", "Spitfire", "The Prodigy", 1))
    }
    @Test fun theWordsChangeAndBlanksAreFilled() {
        val a = OfflineDjLine.cue("A", "", "B", "", 2)!!.text
        assertEquals("A by them there. Here's B.", a)
        assertNull("nothing to name: quiet", OfflineDjLine.cue("A", "x", "", "y", 0))
    }
}
