package com.ipodemu.player

import com.ipodemu.playback.RepeatCycle
import org.junit.Assert.assertEquals
import org.junit.Test

/** 2g3/2g7/2g9 (owner, 18 Dec): holding the song's chip grows one even rounded square out of it: the song, then Pause, Shuffle, Repeat and Stop, two by two. */
class ChipHoldTest {
    @Test fun four_buttons_two_by_two_pause_first() {
        val t = ChipHold.tiles(playing = true, shuffle = false, repeat = RepeatCycle.ALL, station = false)
        assertEquals(listOf("Pause", "Shuffle", "Repeat", "Stop"), t.map { it.label })
        assertEquals(listOf(false, false, true, false), t.map { it.on })
    }

    @Test fun paused_it_says_play() = assertEquals("Play", ChipHold.tiles(false, false, RepeatCycle.OFF, false)[0].label)

    @Test fun it_fits_a_320_phone() {
        // 232 x 222, 16 from the edges (the mockup): on a 320 dp phone it keeps 16 dp clear on the left too
        assertEquals(232, ChipHold.WIDTH_DP); assertEquals(222, ChipHold.HEIGHT_DP)
        assert(320 - ChipHold.WIDTH_DP - 2 * ChipHold.EDGE_DP >= 16)
    }
}
