package com.ipodemu.playback

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.random.Random

class LosslessSwapTest {
    private fun music(n: Int, seed: Int) = Random(seed).let { r -> FloatArray(n) { (r.nextFloat() - .5f) * (1 + kotlin.math.sin(it / 300.0).toFloat()) } }

    @Test fun findsTheSameRecordingAtItsOffset() {
        val song = music(LosslessSwap.RATE * 10, 1)
        val stream = song.copyOfRange(LosslessSwap.RATE * 4 + 123, LosslessSwap.RATE * 7 + 123)   // 3 s from 4.03 s
        val file = song.copyOfRange(LosslessSwap.RATE * 2, LosslessSwap.RATE * 10)                  // 8 s from 2 s
        val m = LosslessSwap.bestLag(stream, file)!!
        assertEquals(LosslessSwap.RATE * 2 + 123, m.lagSamples)
        assertTrue(m.score > .99)
    }

    @Test fun offsetIsFileTimeMinusStreamTime() {
        val song = music(LosslessSwap.RATE * 10, 2)
        val r = LosslessSwap.RATE
        // the file's copy starts 250 ms later in the song than the stream's (a longer silence before it): the same moment is 250 ms further on in the file
        val stream = song.copyOfRange(r * 5, r * 8)
        val file = FloatArray(r / 4) + song.copyOfRange(r * 2, r * 10)
        val (off, gain) = LosslessSwap.offsetMs(stream, 5_000, file, 2_000)!!
        assertEquals(250L, off)
        assertEquals(1f, gain, .01f)
    }

    @Test fun anotherVersionIsNotSwapped() =
        assertNull(LosslessSwap.offsetMs(music(LosslessSwap.RATE * 3, 3), 0, music(LosslessSwap.RATE * 8, 4), 0))

    @Test fun loudnessIsMatchedWithinThreeDb() {
        assertEquals(.5f / .5f, LosslessSwap.matchGain(.5, .5), .001f)
        assertEquals(1.41f, LosslessSwap.matchGain(1.0, .1), .001f)
        assertEquals(1.25f, LosslessSwap.matchGain(.5, .4), .001f)
    }

    @Test fun fadesAreEqualPower() {
        val o = LosslessSwap.fadeSteps(5, true); val i = LosslessSwap.fadeSteps(5, false)
        assertEquals(0f, o.last(), .001f); assertEquals(1f, i.last(), .001f)
        assertNotNull(o.zip(i).firstOrNull { (a, b) -> kotlin.math.abs(a * a + b * b - 1) < .01 })
    }
}
