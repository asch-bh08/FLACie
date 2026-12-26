package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** The lyrics background's colours (owner, 10 Dec: "…"). */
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

    /** Six 24 by 24 pictures by a rule, and what the website reads from the very same pixels (flacie.js coverColours, evenly and coverPalette, run
     *  in Node on 26 Dec): main, second, ground, tone, then the six of the lyrics page. A rule changed on one side only fails here (4d4). */
    @Test fun a_cover_has_the_same_colours_as_on_the_website() {
        fun rgb(vararg v: Int) = argb(v[0], v[1], v[2])
        val poster = listOf(rgb(200, 30, 40), rgb(245, 240, 230), rgb(20, 20, 24), rgb(240, 200, 40))
        val pictures = listOf<Triple<String, (Int, Int) -> Int, String>>(
            Triple("dusk", { x, y -> rgb(60 + x * 7, 30 + y * 3, 90 + (x * y) % 50) }, "253,150,186 91,52,111 61,20,38 96,36,62 182,59,111 114,52,119 83,55,115 61,66,127 207,106,149 109,50,113"),
            Triple("sea", { x, y -> if (y > 15) rgb(200 - x * 2, 170, 120) else rgb(10 + y * 4, 80 + x * 5, 120 + y * 6) }, "65,208,227 106,98,57 20,57,61 36,89,96 38,139,170 186,177,113 20,178,136 56,89,200 66,178,213 154,143,74"),
            Triple("poster", { x, y -> poster[((x shr 3) + (y shr 2) * 3) % 4] }, "216,184,77 142,21,28 61,20,23 96,36,40 200,30,40 240,200,40 228,74,83 195,159,14 228,74,83 195,159,14"),
            Triple("dark", { x, y -> if (x + y < 8) rgb(90, 20, 16) else rgb(14 + x % 5, 12 + y % 3, 20 + x % 7) }, "254,156,142 139,31,25 61,23,20 96,40,36 139,31,25 151,33,27 139,31,25 151,33,27 139,31,25 151,33,27"),
            Triple("mono", { x, y -> ((x * 9 + y * 3) % 200 + 30).let { rgb(it, it, it) } }, "186,186,186 82,82,82 41,41,41 66,66,66 125,125,125 156,156,156 105,105,105 176,176,176 89,89,89 138,138,138"),
            Triple("pastel", { x, y -> rgb(230, 200 + x % 20, 215 + y % 24) }, "233,155,227 111,52,108 56,26,54 90,42,88 201,140,207 203,144,177 201,140,207 203,144,177 201,140,207 203,144,177"),
        )
        for ((name, at, web) in pictures) {
            val px = IntArray(576) { at(it % 24, it / 24) }; val c = SleeveColours.extract(px)
            val here = listOf(c.main, c.second, c.ground, c.tone) + SleeveColours.palette(px); val there = web.split(' ').map { it.split(',').map(String::toInt) }
            assertEquals(name, there.size, here.size)
            here.zip(there).forEachIndexed { i, (h, w) ->
                val own = listOf((h shr 16) and 255, (h shr 8) and 255, h and 255)
                assertTrue("$name, colour $i: $own here, $w on the website", own.zip(w).all { (a, b) -> kotlin.math.abs(a - b) <= 1 })
            }
        }
    }
}
