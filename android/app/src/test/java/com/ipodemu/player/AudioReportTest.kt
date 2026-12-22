package com.ipodemu.player

import com.ipodemu.playback.ToneEngine
import com.ipodemu.playback.ToneEngine.Chan
import com.ipodemu.playback.ToneEngine.Mode
import com.ipodemu.player.AudioReport.Check
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.ln
import kotlin.math.sin

/** 3u0 (22 Dec, pick D): the four checks of Audio test ask, hear and say the same as the web's. */
class AudioReportTest {
    private fun hear(c: Check, hz: Double, vararg said: String) = AudioReport.hear(c, said.toList(), hz)

    @Test fun leftAndRightAsksBothSides() {
        assertEquals(Chan.L, (AudioReport.sound(Check.SIDES, emptyList()) as Mode.Tone).chan)
        assertEquals(Chan.R, (AudioReport.sound(Check.SIDES, listOf("Left")) as Mode.Tone).chan)
        assertEquals(null, hear(Check.SIDES, 440.0, "Left"))
        assertTrue(hear(Check.SIDES, 440.0, "Left", "Right")!!.fine)
        assertTrue(hear(Check.SIDES, 440.0, "Right", "Left")!!.words.startsWith("Swapped"))
        assertTrue(hear(Check.SIDES, 440.0, "Both", "Right")!!.words.startsWith("One side leaks"))
    }

    @Test fun theOthersAnswerAtOnce() {
        assertEquals("Louder on the left: check the balance and the fit", hear(Check.MID, 330.0, "Left")!!.words)
        assertEquals("You hear from 25 Hz: deep enough for all music", hear(Check.BASS, 25.0, "I hear it")!!.words)
        assertEquals("You hear from 20 Hz: deep enough for all music", hear(Check.BASS, 0.0, "I hear it")!!.words)   // a tap at once
        assertTrue(!hear(Check.BASS, 100.0, "I hear it")!!.fine)
        assertEquals("You hear up to 10 kHz: high sounds are soft on these", hear(Check.TREBLE, 10000.0, "It is gone")!!.words)
        assertTrue(hear(Check.TREBLE, 13000.0, "It is gone")!!.fine)
    }

    @Test fun theReportSaysHowFarItIs() {
        val good = AudioReport.Found(true, "x"); val bad = AudioReport.Found(false, "x")
        assertEquals("Nothing tested yet", AudioReport.say(emptyMap()))
        assertEquals("1 of 4 done", AudioReport.say(mapOf(Check.MID to bad)))
        assertEquals("Everything sounds right", AudioReport.say(Check.entries.associateWith { good }))
        assertEquals("1 thing to look at", AudioReport.say(Check.entries.associateWith { if (it == Check.MID) bad else good }))
        assertEquals("4 things to look at", AudioReport.say(Check.entries.associateWith { bad }))
    }

    @Test fun theWordsAreTheWebs() {
        val js = File("../../ipodsync/src/FLACie.Server/wwwroot/headphones.js").readText(); val page = File("../../ipodsync/src/FLACie.App/Components/Pages/Headphones.razor").readText()
        for (c in Check.entries) {
            assertTrue(c.ask, js.contains("ask: \"${c.ask}\"")); for (a in c.answers) assertTrue(a, js.contains("\"$a\""))
            assertTrue(c.title, page.contains("<b>${c.title}</b><em>${c.about}</em>")); AudioReport.end(c)?.let { assertTrue(it.words, js.contains(it.words)) }
        }
        assertTrue(js.contains("LOW = [${AudioReport.LOW.joinToString(", ") { it.toInt().toString() }}]")); assertTrue(js.contains("HIGH = [${AudioReport.HIGH.joinToString(", ") { it.toInt().toString() }}]"))
    }

    @Test fun thePictureStandsWhereTheToneIs() {
        val sr = 96000
        for (f in listOf(60.0, 1000.0, 12000.0)) {
            val bars = ToneEngine.spectrum(FloatArray(4096) { sin(2 * PI * f * it / sr).toFloat() }, 0, sr)
            val top = bars.indices.maxBy { bars[it] }; val want = ln(f / ToneEngine.BAND_LOW) / ln(ToneEngine.BAND_HIGH / ToneEngine.BAND_LOW) * ToneEngine.BANDS
            assertTrue("$f Hz stands at bar $top, not $want", abs(top + .5 - want) <= 1.0)
        }
        assertTrue(ToneEngine.spectrum(FloatArray(4096), 0, sr).all { it == 0f })
    }
}
