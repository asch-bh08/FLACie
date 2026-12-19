package com.ipodemu.player

import com.ipodemu.playback.RepeatCycle
import org.junit.Assert.assertEquals
import org.junit.Test

/** 1z1 (owner, 17 Dec: "hold the bar ... yeah hold", mockup pick A): holding the player bar unrolls Shuffle, Repeat and Stop as three big buttons (Stop: 2g3, 18 Dec). */
class HoldBarTest {
    @Test fun three_big_buttons_in_order_saying_their_state() {
        val t = HoldBar.tiles(shuffle = true, repeat = RepeatCycle.OFF, station = false)
        assertEquals(listOf("Shuffle", "Repeat", "Stop"), t.map { it.label })
        assertEquals(listOf("On", "Off", "Stop playing"), t.map { it.sub })
        assertEquals(listOf(true, false, false), t.map { it.on })
    }

    @Test fun repeat_says_all_or_one_and_lights_up() {
        assertEquals("All", HoldBar.tiles(false, RepeatCycle.ALL, false)[1].sub)
        val one = HoldBar.tiles(false, RepeatCycle.ONE, false)[1]
        assertEquals("One", one.sub); assertEquals(true, one.on)
        assertEquals("Off", HoldBar.tiles(false, RepeatCycle.OFF, false)[0].sub)
    }

    @Test fun on_a_station_the_order_is_the_station_s() {
        val t = HoldBar.tiles(true, RepeatCycle.ALL, station = true)
        assertEquals(listOf("Station's order", "Station's order", "Stop playing"), t.map { it.sub })
        assertEquals(listOf(false, false, false), t.map { it.on })
    }
}
