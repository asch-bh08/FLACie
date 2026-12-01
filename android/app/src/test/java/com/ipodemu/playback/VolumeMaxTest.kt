package com.ipodemu.playback

import org.junit.Assert.assertEquals
import org.junit.Test

/** The web's VolumeMaxTests, the same four cases. */
class VolumeMaxTest {
    @Test fun belowMaxItGoesToMaxAndRemembersWhereItWas() = assertEquals(1f to 0.35f, VolumeMax.toggle(0.35f, null))
    @Test fun atMaxItGoesBackToWhereItWas() = assertEquals(0.35f to null, VolumeMax.toggle(1f, 0.35f))
    @Test fun atMaxWithNothingRememberedItDropsToSixty() = assertEquals(0.6f to null, VolumeMax.toggle(1f, null))
    @Test fun fromMuteItGoesToMax() = assertEquals(1f, VolumeMax.toggle(0f, null).first)
}
