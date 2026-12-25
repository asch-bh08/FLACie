package com.ipodemu.player

import com.ipodemu.player.DeviceState.IDLE
import com.ipodemu.player.DeviceState.OFF
import com.ipodemu.player.DeviceState.PAUSED
import com.ipodemu.player.DeviceState.PLAYING
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Devices, one big device on top (4d0, 23 Dec): which one stands there until one is picked. The web: 1z-devices.spec.ts. */
class DevicesOrderTest {
    @Test fun thisPhoneWhenItHasASong() { assertEquals(0, DevicesOrder.onTop(listOf(PLAYING, PLAYING))); assertEquals(0, DevicesOrder.onTop(listOf(PAUSED, PLAYING))) }
    @Test fun elseTheOneThatPlays() = assertEquals(2, DevicesOrder.onTop(listOf(IDLE, PAUSED, PLAYING, OFF)))
    @Test fun elseAPausedOne() = assertEquals(1, DevicesOrder.onTop(listOf(IDLE, PAUSED, IDLE)))
    @Test fun elseThisPhone() { assertEquals(0, DevicesOrder.onTop(listOf(IDLE, IDLE, OFF))); assertEquals(0, DevicesOrder.onTop(listOf(IDLE))) }
    @Test fun aFilterWhoseDeviceLeftTheDayIsDropped() { assertEquals("tablet", DevicesOrder.keptFilter("tablet", listOf("phone", "tablet"))); assertEquals(null, DevicesOrder.keptFilter("tablet", listOf("phone"))); assertEquals(null, DevicesOrder.keptFilter(null, listOf("phone"))) }
    @Test fun nothingYetOnlyOnceAnswered() { assertEquals("Looking\u2026", DevicesOrder.emptyWord(false, false)); assertEquals("Can't reach FLACie Web just now.", DevicesOrder.emptyWord(false, true)); assertTrue(DevicesOrder.emptyWord(true, false).startsWith("Nothing yet.")) }
}
