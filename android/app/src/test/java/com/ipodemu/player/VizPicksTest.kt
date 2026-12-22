package com.ipodemu.player

import androidx.compose.ui.graphics.Color
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.abs

/** 3t1 (22 Dec): the five picked visualisers follow the beat, stand still while paused, and look the same whatever the screen's rate is. */
class VizPicksTest {
    private val nyq = 22050f
    private fun sound(bass: Int, rest: Int = 40) = IntArray(1024) { if (it < 8) bass else rest }
    /** [secs] of a song with a beat twice a second, at [fps] frames a second. */
    private fun play(fps: Int, secs: Float, playing: Boolean = true, each: (VizMind) -> Unit = {}): VizMind {
        val m = VizMind()
        for (i in 0..(fps * secs).toInt()) { val t = i / fps.toFloat(); m.pulse(sound(if (t % .5f < .1f) 230 else 60), nyq, 1_000_000_000L + (t * 1e9).toLong(), playing); each(m) }
        return m
    }

    @Test fun aBeatIsHeardOnceEach() {
        for (fps in listOf(30, 60, 120)) { var n = 0; play(fps, 5.95f) { if (it.hit) n++ }; assertTrue("$n beats at $fps frames a second", n in 11..12) }
    }

    @Test fun theSameAtEveryRate() {
        val a = play(60, 4.3f); val b = play(120, 4.3f)
        assertEquals(a.t, b.t, .03f); assertTrue("${a.e} and ${b.e}", abs(a.e - b.e) < .06f)
    }

    @Test fun pausedNothingMoves() {
        val m = play(60, 2f, playing = false) { it.water(false); it.roll(sound(200), nyq, false) }
        assertEquals(0f, m.t); assertTrue(m.rings.isEmpty()); assertTrue(m.rows.all { r -> r.all { it == 0f } })
    }

    @Test fun ringsComeAndGoAndHillsRoll() {
        val m = play(60, 20f) { it.water(true); it.roll(sound(200), nyq, true) }
        assertTrue("${m.rings.size} rings", m.rings.size in 1..9); assertTrue(m.rings.all { it.a < 4.2f })
        assertEquals(VizMind.ROWS + 1, m.rows.size); val row = m.rows.first(); assertTrue(row[VizMind.WIDE / 2] > .15f && row[VizMind.WIDE / 2] > row[0])
    }

    @Test fun theColoursShowOnTheDarkGround() {
        for (c in listOf(Color(0xFF000022), Color(0xFF300000), Color(0xFFFFB37A))) for (x in VizMind.three(c, Color(0xFF101010), listOf(c, Color(0xFF002010))))
            assertTrue("$c gave $x", (x.red * .2126f + x.green * .7152f + x.blue * .0722f) * 255 > 85)
    }
}
