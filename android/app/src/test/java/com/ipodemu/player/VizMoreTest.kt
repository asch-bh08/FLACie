package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** The visualisers' shared motion and beat (3t1, 22 Dec), the same rules as the web's viz-more.js. */
class VizMoreTest {
    private fun run(hz: Int, from: Float, to: Float, secs: Float): Float { var v = from; repeat((hz * secs).toInt()) { v = VizMotion.ease(v, to, .035f, 60f / hz) }; return v }

    @Test fun aBarFallsAsFastOnEveryScreen() {
        assertEquals(run(60, 1f, 0f, .25f), run(120, 1f, 0f, .25f), .03f)
        assertEquals(run(60, 1f, 0f, .25f), run(30, 1f, 0f, .25f), .05f)
    }

    @Test fun aBarRisesInAFewFramesAndNeverPastTheSound() {
        assertTrue(run(60, 0f, 1f, 1 / 60f + .001f) < .8f)
        assertTrue(run(60, 0f, 1f, .1f) in .97f..1f)
        assertEquals(.3f, run(60, .9f, .3f, 1f), .001f)
    }

    private fun beats(loud: Float, secs: Int = 8): Pair<Int, Float> {
        val b = VizBeat(); var hits = 0; var most = 0f
        for (i in 0 until secs * 60) { val t = i / 60f; b.step(loud * (.45f + .45f * kotlin.math.exp(-(t * 2 % 1) * 3.4f)), 1f); if (t > 2) { if (b.hit) hits++; most = maxOf(most, b.level) } }
        return hits to most
    }

    @Test fun everyBeatIsCountedOnceWhateverTheVolume() {
        for (loud in listOf(1f, .6f)) { val (hits, most) = beats(loud); assertTrue("$hits hits at $loud", hits in 11..13); assertTrue("level $most at $loud", most > .6f) }
    }

    @Test fun aSteadyHumAndSilenceMakeNoBeats() {
        for (v in listOf(0f, .5f)) { val b = VizBeat(); var hits = 0; repeat(600) { b.step(v, 1f); if (b.hit) hits++ }; assertEquals(0, hits); assertTrue(b.level < .1f) }
    }

    @Test fun theColoursRunFromTheFirstToTheLast() {
        val p = listOf(androidx.compose.ui.graphics.Color.Red, androidx.compose.ui.graphics.Color.Green, androidx.compose.ui.graphics.Color.Blue)
        assertEquals(p[0], hueAt(p, 0f)); assertEquals(p[2], hueAt(p, 1f))
    }
}

/** 4i8 (24 Dec): Stereo fills the room it has, wide or upright, and none of its parts lies over another. */
class StereoFitTest {
    @org.junit.Test fun itFillsItsRoom() {
        for ((w, h) in listOf(360f to 520f, 288f to 200f, 700f to 420f, 1000f to 300f, 380f to 330f)) for (small in listOf(false, true)) {
            val f = StereoFit.of(w, h, 1f, small); val at = "$w x $h small=$small"
            if (f.wide) { val left = f.cx - f.s / 2 - f.gap - f.lab - f.mw; org.junit.Assert.assertTrue("$at: inside, $left", left >= 0f); org.junit.Assert.assertTrue("$at: most of the width", (w - 2 * left) / w > .7f) }
            else { org.junit.Assert.assertTrue("$at: the meters fit under the disc", f.s + f.under + f.foot <= h + .5f || f.s == 20f); org.junit.Assert.assertTrue("$at: inside", f.s <= w) }
        }
    }
}
