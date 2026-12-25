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

    private fun look(name: String, c: SleeveColours) = ThemeColour.Look(name, c)
    private val r = look("red", red); private val b = look("blue", blue); private val g = look("grey", grey); private val y = look("yellow", yellow); private val gr = look("green", green)
    private fun plain(own: ThemeColour.Look? = null, song: ThemeColour.Look? = null, seen: ThemeColour.Look? = null, last: ThemeColour.Look? = null, pick: ThemeColour.Look? = null) =
        ThemeColour.wear(own, false, song, seen, last, pick)?.art

    @Test fun a_page_wears_its_own_then_the_songs_then_the_last_seen() {
        assertEquals("red", plain(r, b, y, gr, gr)); assertEquals("blue", plain(null, b, y, gr, r)); assertEquals("yellow", plain(null, null, y, gr, r))
        assertEquals("green", plain(null, null, null, gr, r)); assertEquals("red", plain(null, null, null, null, r)); assertEquals("the fixed colour", null, plain())
    }

    @Test fun a_pages_buttons_wear_its_own_cover_or_what_is_around_it() {
        // an album of the library and one found online alike
        assertSame(blue, ThemeColour.buttons(blue, red) { yellow })
        assertSame("a grey cover leaves the colour around it", red, ThemeColour.buttons(grey, red) { yellow })
        assertSame("no cover yet", red, ThemeColour.buttons(null, red) { yellow })
        assertSame(yellow, ThemeColour.buttons(grey, null) { yellow })
    }

    @Test fun a_grey_cover_is_passed_over() {
        assertEquals("blue", plain(g, b)); assertEquals("yellow", plain(g, g, y)); assertEquals("yellow", plain(null, g, y)); assertEquals(null, plain(g, g, g, g, g))
    }

    @Test fun home_and_now_playing_show_the_song_as_it_is() {
        fun home(song: ThemeColour.Look?, last: ThemeColour.Look?, pick: ThemeColour.Look? = null) = ThemeColour.wear(null, true, song, r, last, pick)?.art
        assertEquals("blue", home(b, y)); assertEquals("grey", home(g, y)); assertEquals("yellow", home(null, y, gr)); assertEquals("green", home(null, null, gr))
        assertEquals("the cover seen last is not Home's", null, home(null, null))
    }

    @Test fun a_cover_with_a_bit_of_everything_has_no_colour_that_leads() {
        fun hsl(h: Int): Int { fun f(n: Int): Int { val k = (n + h / 30.0) % 12; return (255 * (.5 - .4 * maxOf(-1.0, minOf(k - 3, 9 - k, 1.0)))).toInt() }; return argb(f(0), f(8), f(4)) }
        assertFalse(SleeveColours.extract(IntArray(576) { hsl(it * 360 / 576) }).leads)
        assertTrue("two colours", SleeveColours.extract(IntArray(576) { hsl(if (it % 2 == 0) 10 else 200) }).leads)
        assertTrue("mostly one", SleeveColours.extract(IntArray(576) { if (it % 3 == 0) hsl(it * 360 / 576) else hsl(200) }).leads)
        assertTrue("black with a green sign", SleeveColours.extract(IntArray(576) { if (it % 10 == 0) argb(20, 200, 60) else argb(0, 0, 0) }).leads)
        assertFalse(grey.leads); assertFalse("no picture", SleeveColours.DEFAULT.leads); assertTrue(red.leads)
    }

    @Test fun the_fixed_colour_reads_on_its_own_buttons() {
        val f = ThemeColour.fixed(0xFFFF4D73.toInt()); assertFalse(f.leads)
        assertTrue((lum(f.toneFg) + .05) / (lum(f.tone) + .05) > 4.5)
        assertTrue((lum(f.main) + .05) / (lum(DesignColour.readableOn(f.main)) + .05) > 4.5)
    }

    @Test fun hues_meet_across_the_top_of_the_wheel() {
        fun at(h: Double) = SleeveColours(1, 1, true, hue = h, sat = .5)
        assertTrue(ThemeColour.near(at(355.0), at(10.0)))
        assertFalse(ThemeColour.near(at(355.0), at(25.0)))
    }
}
