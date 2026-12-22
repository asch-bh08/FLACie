package com.ipodemu.playback

import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.log10
import kotlin.math.sin
import kotlin.math.sqrt

/** "Make a version" heard at once on the phone (3r1): the bass lift and the room, and nothing at all when no version is on. */
class VersionSoundTest {
    private val rate = 44100
    private fun open() = VersionSound().apply { configure(AudioProcessor.AudioFormat(rate, 2, C.ENCODING_PCM_16BIT)); flush() }
    private fun VersionSound.run(x: ShortArray): ShortArray {
        val out = ArrayList<Short>(x.size)
        for (from in x.indices step 4096) {
            val n = minOf(4096, x.size - from); val b = ByteBuffer.allocateDirect(n * 2).order(ByteOrder.nativeOrder()); for (i in 0 until n) b.putShort(x[from + i]); b.flip()
            queueInput(b); val o = output.order(ByteOrder.nativeOrder()); while (o.remaining() >= 2) out += o.short
        }
        return out.toShortArray()
    }
    private fun tone(hz: Double, level: Double, secs: Double) = ShortArray((secs * rate).toInt() * 2) { (sin(2 * PI * hz * (it / 2) / rate) * level * 32767).toInt().toShort() }
    private fun rms(x: ShortArray, from: Int = 0) = sqrt((from until x.size).sumOf { (x[it] / 32768.0).let { v -> v * v } } / (x.size - from))
    private fun gain(v: String, hz: Double): Double { val x = tone(hz, .2, 2.0); val y = open().also { it.set(SongVersionSound.of(v)) }.run(x); return 20 * log10(rms(y, rate) / rms(x, rate)) }

    @Test fun with_no_version_not_one_sample_changes() { val x = tone(300.0, .9, .5); assertArrayEquals(x, open().run(x)) }
    @Test fun the_two_that_only_change_the_speed_leave_the_samples_alone() { val x = tone(300.0, .9, .3); for (id in listOf("deeper", "sped")) assertArrayEquals(x, open().also { it.set(SongVersionSound.of(id)) }.run(x)) }

    @Test fun bass_boosted_lifts_the_bass_against_the_middle_as_on_the_web() {
        val lift = gain("bass", 50.0) - gain("bass", 2000.0)
        assertTrue("$lift dB", lift in 7.0..9.5)
    }

    @Test fun a_loud_song_with_lifted_bass_stays_under_the_top() {
        val y = open().also { it.set(SongVersionSound.of("bass")) }.run(tone(45.0, 1.0, 1.0))
        assertTrue(y.maxOf { it.toInt() } in 20000..32200)
    }

    @Test fun the_room_rings_on_about_as_loud_as_the_web_s_and_dies_away() {
        val x = ShortArray(rate * 2 * 5); for (i in 0 until 200) x[i] = 12000
        val y = open().also { it.set(SongVersionSound.of("slowed")) }.run(x)
        val into = (0 until 200 step 2).sumOf { 12000.0 * 12000.0 }
        // what comes after the burst is the room alone: its gain on the way out is 0.2
        val after = (400 until y.size step 2).sumOf { y[it].toDouble() * y[it] } / into
        assertTrue("$after", after in 0.0015..0.03)
        fun part(from: Double) = rms(y.copyOfRange((from * rate).toInt() * 2, ((from + .3) * rate).toInt() * 2))
        assertTrue("it dies away", part(.2) > part(1.2) * 4 && part(1.2) > 0 && part(4.5) < part(.2) / 50)
    }

    @Test fun turning_it_off_glides_back_to_the_song_untouched() {
        val p = open(); val x = tone(200.0, .5, 1.0); p.set(SongVersionSound.of("slowed")); p.run(x); p.set(null)
        val y = p.run(x); val jump = (2 until y.size step 2).maxOf { kotlin.math.abs(y[it] - y[it - 2]) }
        assertTrue("no click: $jump", jump < 1500)
        repeat(2) { p.run(x) }; assertArrayEquals(x, p.run(x))
    }

    @Test fun the_figures_are_the_web_s() {
        val js = java.io.File("../../ipodsync/src/FLACie.Server/wwwroot/flacie.js").readText()
        for (v in SongVersionSound.ALL) {
            val m = Regex("""\b${v.id}: \{ r: ([\d.]+), keep: (\w+), bass: ([\d.]+), wet: ([\d.]+) }""").find(js)!!.groupValues
            assertEquals(v.id, listOf(m[1].toFloat(), m[2] == "true", m[3].toDouble(), m[4].toDouble()), listOf(v.speed, v.keepPitch, v.bassDb, v.wet))
        }
        assertEquals(.85f, SongVersionSound.of("deeper")!!.pitch); assertEquals(1f, SongVersionSound.of("slowed")!!.pitch)
    }
}
