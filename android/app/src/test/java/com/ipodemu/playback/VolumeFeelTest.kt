package com.ipodemu.playback

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class VolumeFeelTest {
    @Test fun slowDragFollowsTheFinger() { assertEquals(1f, VolumeFeel.gain(0.1f), 0f); assertEquals(1f, VolumeFeel.gain(0.3f), 0f) }
    @Test fun fastDragGoesFurther() { assertTrue(VolumeFeel.gain(0.8f) > 1.5f); assertTrue(VolumeFeel.gain(1f) > VolumeFeel.gain(0.8f)) }
    @Test fun gainIsCapped() = assertEquals(4f, VolumeFeel.gain(50f), 0f)
    @Test fun directionDoesNotMatter() = assertEquals(VolumeFeel.gain(0.9f), VolumeFeel.gain(-0.9f), 0f)
    @Test fun moveStaysInRange() { assertEquals(1f, VolumeFeel.move(0.9f, 0.3f, 2f), 0f); assertEquals(0f, VolumeFeel.move(0.1f, -0.3f, 2f), 0f); assertEquals(0.6f, VolumeFeel.move(0.5f, 0.1f, 0.1f), 1e-6f) }
    @Test fun dialSweep() { assertEquals(135f, VolumeFeel.angle(0f), 0f); assertEquals(405f, VolumeFeel.angle(1f), 0f); assertEquals(270f, VolumeFeel.angle(.5f), 0f) }
    @Test fun ticks() { assertEquals(0, VolumeFeel.tick(.04f)); assertEquals(1, VolumeFeel.tick(.05f)); assertEquals(20, VolumeFeel.tick(1f)) }
    @Test fun decibels() { assertEquals("Silent", VolumeFeel.db(0f)); assertEquals("0 dB", VolumeFeel.db(1f)); assertEquals("-6.0 dB", VolumeFeel.db(.5f)) }
}
