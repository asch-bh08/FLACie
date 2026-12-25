package com.ipodemu.player

import com.ipodemu.player.DeviceState.IDLE
import com.ipodemu.player.DeviceState.OFF
import com.ipodemu.player.DeviceState.PAUSED
import com.ipodemu.player.DeviceState.PLAYING
import org.junit.Assert.assertEquals
import org.junit.Test

/** Devices, one big device on top (4d0, 23 Dec): which one stands there until one is picked. The web: 1z-devices.spec.ts. */
class DevicesOrderTest {
    @Test fun thisPhoneWhenItHasASong() { assertEquals(0, DevicesOrder.onTop(listOf(PLAYING, PLAYING))); assertEquals(0, DevicesOrder.onTop(listOf(PAUSED, PLAYING))) }
    @Test fun elseTheOneThatPlays() = assertEquals(2, DevicesOrder.onTop(listOf(IDLE, PAUSED, PLAYING, OFF)))
    @Test fun elseAPausedOne() = assertEquals(1, DevicesOrder.onTop(listOf(IDLE, PAUSED, IDLE)))
    @Test fun elseThisPhone() { assertEquals(0, DevicesOrder.onTop(listOf(IDLE, IDLE, OFF))); assertEquals(0, DevicesOrder.onTop(listOf(IDLE))) }

    @Test fun a_filter_goes_when_its_device_has_nothing_left() {
        org.junit.Assert.assertEquals("tv", DevicesOrder.filterStill("tv", listOf("phone", "tv")))
        org.junit.Assert.assertNull(DevicesOrder.filterStill("tv", listOf("phone")))
        org.junit.Assert.assertNull(DevicesOrder.filterStill(null, listOf("phone")))
    }
}
