package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.abs
import kotlin.math.pow

/** The theme colour (3u8, 22 Dec): every cover's accent weighs the same, and the bar joins the page's colour when the two are nearly one. */
class ThemeColourTest {
    private fun argb(r: Int, g: Int, b: Int) = (0xFF shl 24) or (r shl 16) or (g shl 8) or b
    private fun cover(c: Int) = SleeveColours.extract(IntArray(576) { c })
    private fun lum(c: Int): Double {
        fun l(v: Int) = (v / 255.0).let { if (it <= .04045) it / 12.92 else ((it + .055) / 1.055).pow(2.4) }
        return .2126 * l((c shr 16) and 255) + .7152 * l((c shr 8) and 255) + .0722 * l(c and 255)
    }
    private val red = cover(argb(200, 30, 30)); private val yellow = cover(argb(240, 210, 20)); private val blue = cover(argb(30, 50, 220)); private val green = cover(argb(20, 200, 60))
    private val grey = cover(argb(120, 120, 120))

    @Test fun every_accent_is_as_bright_as_the_next() {
        val all = listOf(red, yellow, blue, green, grey).map { lum(it.main) }
        assertTrue("$all", all.max() - all.min() < .12)
        // and dark words on it read (4.5 to 1)
        assertTrue("$all", all.all { (it + .05) / .05 > 4.5 })
    }

    @Test fun every_glow_is_dark_and_much_the_same() {
        val all = listOf(red, yellow, blue, green, grey).map { lum(it.glow) }
        assertTrue("$all", all.all { it in .03..0.12 })
    }

    @Test fun a_grey_stays_grey() {
        val c = grey.main
        assertTrue(abs(((c shr 16) and 255) - (c and 255)) <= 2)
        assertEquals(0.0, grey.sat, 0.0)
    }

    @Test fun nearly_the_same_colours_are_one_and_others_are_not() {
        val orangeRed = cover(argb(200, 60, 30))
        assertSame(red, ThemeColour.bar(red, orangeRed))
        assertSame(blue, ThemeColour.bar(red, blue))
        assertSame(grey, ThemeColour.bar(red, grey))
        assertTrue(ThemeColour.near(grey, cover(argb(60, 60, 60))))
        assertSame("a page with no colour of its own", blue, ThemeColour.bar(null, blue))
        assertFalse(ThemeColour.near(SleeveColours.DEFAULT, SleeveColours.DEFAULT))
    }

    @Test fun hues_meet_across_the_top_of_the_wheel() {
        fun at(h: Double) = SleeveColours(1, 1, true, hue = h, sat = .5)
        assertTrue(ThemeColour.near(at(355.0), at(10.0)))
        assertFalse(ThemeColour.near(at(355.0), at(25.0)))
    }
}
