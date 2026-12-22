package com.ipodemu.player

import com.ipodemu.player.AudioChecks.Check
import com.ipodemu.player.AudioChecks.Found
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The Audio test's report (3u0): the same answers as the web's for the same taps. */
class AudioChecksTest {
    @Test fun theTwoSidesAreAskedOneAfterTheOther() {
        assertNull(AudioChecks.hear(Check.SIDES, listOf("Left"), 440.0))
        assertEquals("Left and right are correct", AudioChecks.hear(Check.SIDES, listOf("Left", "Right"), 440.0)!!.words)
        assertTrue(AudioChecks.hear(Check.SIDES, listOf("Right", "Left"), 440.0)!!.words.startsWith("Swapped"))
        assertTrue(AudioChecks.hear(Check.SIDES, listOf("Both", "Right"), 440.0)!!.words.startsWith("One side leaks"))
    }

    @Test fun whatIsHeardIsSaidInWords() {
        assertEquals(Found(false, "Louder on the left: check the balance and the fit"), AudioChecks.hear(Check.MIDDLE, listOf("Left"), 330.0))
        assertEquals(Found(true, "You hear from 25 Hz: deep enough for all music"), AudioChecks.hear(Check.BASS, listOf("I hear it"), 25.0))
        assertEquals(Found(false, "You hear from 100 Hz: the bass is thin, check the fit"), AudioChecks.hear(Check.BASS, listOf("I hear it"), 100.0))
        assertEquals(Found(false, "You hear up to 10 kHz: high sounds are soft on these"), AudioChecks.hear(Check.TREBLE, listOf("It is gone"), 10000.0))
        assertEquals(Found(true, "You hear up to 13 kHz: normal for a grown-up"), AudioChecks.hear(Check.TREBLE, listOf("It is gone"), 13000.0))
    }

    @Test fun theLineUnderTheReportCounts() {
        val ok = Found(true, ""); val bad = Found(false, "")
        assertEquals("Nothing tested yet", AudioChecks.say(emptyMap()))
        assertEquals("1 of 4 done", AudioChecks.say(mapOf(Check.BASS to bad)))
        assertEquals("1 thing to look at", AudioChecks.say(Check.entries.associateWith { if (it == Check.BASS) bad else ok }))
        assertEquals("2 things to look at", AudioChecks.say(Check.entries.associateWith { if (it < Check.BASS) bad else ok }))
        assertEquals("Everything sounds right", AudioChecks.say(Check.entries.associateWith { ok }))
    }
}
