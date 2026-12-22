package com.ipodemu.playback

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.log10
import kotlin.math.sin
import kotlin.math.sqrt

/** "Make a version" heard on the song playing (3r1, 22 Dec): the web's figures, and what the bass and the room do to the sound. */
class VersionSoundTest {
    private val rate = 44100
    private fun tone(hz: Double, amp: Double, secs: Double = 1.0) = FloatArray((rate * secs).toInt() * 2) { (amp * sin(2 * PI * hz * (it / 2) / rate)).toFloat() }
    private fun rms(s: FloatArray, from: Int = s.size / 2) = sqrt((from until s.size).sumOf { s[it].toDouble() * s[it] } / (s.size - from))
    private fun gainDb(v: VersionSound, hz: Double): Double { val s = tone(hz, .1); val was = rms(s); VersionDsp(rate, 2, v).run(s, s.size); return 20 * log10(rms(s) / was) }

    @Test fun the_same_speeds_and_pitches_as_the_web() {
        assertEquals(listOf(.85f, .85f, 1.25f, 1f), VersionSound.entries.map { it.rate })
        assertEquals(listOf(1f, .85f, 1f, 1f), VersionSound.entries.map { it.pitch })
        assertEquals(listOf("slowed", "deeper", "sped", "bass"), VersionSound.entries.map { it.id })
        assertNull(VersionSound.of("loud"))
        // only the two that need it touch the samples
        assertEquals(listOf(VersionSound.SLOWED, VersionSound.BASS), VersionSound.entries.filter { it.shaped })
    }

    @Test fun bass_boosted_lifts_the_low_end_against_the_middle() {
        val lift = gainDb(VersionSound.BASS, 45.0) - gainDb(VersionSound.BASS, 1000.0)
        assertTrue("$lift dB", lift in 7.0..9.5)
        assertTrue("the middle quieter by the web's figure", gainDb(VersionSound.BASS, 1000.0) in -5.8..-4.8)
    }

    @Test fun a_loud_song_never_goes_over_full_scale() {
        val s = tone(50.0, 1.0); VersionDsp(rate, 2, VersionSound.BASS).run(s, s.size)
        assertTrue(s.all { abs(it) <= 1f })
        assertTrue("turned down, not cut flat", s.drop(s.size / 2).count { abs(it) > .999f } == 0)
    }

    @Test fun the_room_rings_on_after_the_sound_and_dies_away() {
        val s = FloatArray(rate * 2 * 4); s[0] = .5f; s[1] = .5f
        VersionDsp(rate, 2, VersionSound.SLOWED).run(s, s.size)
        fun at(sec: Double) = rms(s.copyOfRange((sec * rate).toInt() * 2, ((sec + .2) * rate).toInt() * 2), 0)
        assertTrue("heard", at(.1) > 0.0); assertTrue("softer later", at(1.0) < at(.1) * .5); assertTrue("gone", at(3.6) < at(.1) * .01)
        assertTrue("wide", (2000 until 20000 step 2).any { s[it] != s[it + 1] })
    }

    @Test fun one_channel_and_a_high_rate_work_too() {
        val s = FloatArray(192000) { (.3 * sin(it * .01)).toFloat() }
        VersionDsp(192000, 1, VersionSound.SLOWED).run(s, s.size)
        assertTrue(s.all { it.isFinite() && abs(it) <= 1f })
    }
}
