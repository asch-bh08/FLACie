package com.ipodemu.playback

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.PI
import kotlin.math.sin

class ToneSpectrumTest {
    @Test fun aToneStandsWhereItsPitchIs() {
        for (hz in listOf(60.0, 1000.0, 15000.0)) {
            val s = ToneSpectrum(96000)
            for (i in 0 until 9000) s.add(sin(2 * PI * hz * i / 96000).toFloat())
            val b = s.bands(); val top = b.indices.maxByOrNull { b[it] }!!
            assertEquals("$hz Hz", ToneSpectrum.xOf(hz) * ToneSpectrum.BANDS, top.toFloat(), 3f)
            assertTrue("$hz Hz is loud", b[top] > .9f)
            assertTrue("$hz Hz is one peak", b.count { it > .5f } < 20)
        }
    }

    @Test fun silenceIsFlat() = assertTrue(ToneSpectrum(96000).bands().all { it == 0f })
}
