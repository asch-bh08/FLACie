package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Test

/** The lyrics background's colours (owner, 10 Dec: "all the colours from the album art, not just one"). */
class CoverPaletteTest {
    private fun argb(r: Int, g: Int, b: Int) = (0xFF shl 24) or (r shl 16) or (g shl 8) or b

    @Test fun a_four_colour_cover_gives_its_four_colours_first() {
        val quads = listOf(argb(220, 30, 40), argb(30, 160, 60), argb(40, 70, 220), argb(230, 200, 30))
        val px = IntArray(24 * 24) { i -> quads[(if (i % 24 < 12) 0 else 1) + (if (i / 24 < 12) 0 else 2)] }
        val pal = SleeveColours.palette(px)
        assertEquals(6, pal.size)
        assertEquals(4, pal.take(4).distinct().size)
    }

    @Test fun no_picture_and_grey_covers_still_give_six() {
        assertEquals(6, SleeveColours.palette(IntArray(0)).size)
        assertEquals(6, SleeveColours.palette(IntArray(576) { argb(128, 128, 128) }).size)
    }
}
