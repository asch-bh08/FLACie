package com.ipodemu.player

import androidx.compose.ui.graphics.toArgb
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

    private fun ratio(a: Int, b: Int) = (maxOf(lum(a), lum(b)) + .05) / (minOf(lum(a), lum(b)) + .05)
    /** [top] at [a] of its strength over [under]. */
    private fun over(top: Int, a: Double, under: Int): Int {
        fun m(shift: Int) = (((top shr shift) and 255) * a + ((under shr shift) and 255) * (1 - a)).toInt()
        return argb(m(16), m(8), m(0))
    }
    private fun hsl(h: Int, s: Double, l: Double): Int {
        val c = s * minOf(l, 1 - l)
        fun f(n: Int): Int { val k = (n + h / 30.0) % 12; return (255 * (l - c * maxOf(-1.0, minOf(k - 3, 9 - k, 1.0)))).toInt() }
        return argb(f(0), f(8), f(4))
    }

    /** Covers of every kind: white, black, greys, neons, every hue pale, deep and strong, and two colours in one. */
    private fun everyKindOfCover(): List<SleeveColours> {
        val plain = listOf(argb(255, 255, 255), argb(0, 0, 0), argb(20, 20, 20), argb(128, 128, 128), argb(235, 235, 235))
        val neon = listOf(argb(57, 255, 20), argb(255, 0, 255), argb(0, 255, 255), argb(255, 255, 0), argb(255, 0, 0), argb(0, 0, 255), argb(255, 16, 240))
        val hues = (0 until 360 step 3).flatMap { h -> listOf(.2, .5, 1.0).flatMap { s -> listOf(.12, .3, .5, .7, .9).map { l -> hsl(h, s, l) } } }
        val two = (0 until 360 step 30).map { h -> SleeveColours.extract(IntArray(576) { hsl(if (it % 2 == 0) h else (h + 150) % 360, .9, .5) }) }
        return (plain + neon + hues).map(::cover) + two + SleeveColours.DEFAULT
    }

    @Test fun words_read_on_every_cover() {
        val bg = Palette.bg.toArgb(); val ink = Palette.ink.toArgb(); val dim = Palette.dim.toArgb()
        for (c in everyKindOfCover()) {
            fun reads(what: String, words: Int, ground: Int) = assertTrue("$what at hue ${c.hue}, ${c.sat}: ${ratio(words, ground)}", ratio(words, ground) >= 4.5)
            reads("a main button's words", DesignColour.readableOn(c.main), c.main)
            reads("the colour as words on the page", c.main, bg)
            reads("a tinted button's words", c.toneFg, c.tone)
            reads("words on the ground", ink, c.ground); reads("quiet words on the ground", dim, c.ground)
            // the page's light is at .75 at the very top edge and 460 dp long; words begin under the status bar, where it is down to .68
            reads("words in the light", ink, over(c.glow, .75, bg)); reads("quiet words in the light", dim, over(c.glow, .68, bg))
        }
    }

    /** A colour is worked out off the main thread and then kept, so no page waits for it (3u8). */
    @Test fun no_page_waits_for_its_colour() {
        val code = java.io.File("src/main/java/com/ipodemu").walkTopDown().filter { it.extension == "kt" }.flatMap { f -> f.readLines().map { f.name to it.trim() } }.toList()
        val reads = code.filter { (_, l) -> "coverReading(" in l && "fun coverReading(" !in l }
        assertTrue("$reads", reads.size >= 4 && reads.all { (_, l) -> "withContext(Dispatchers.Default)" in l })
        // the only other readers: coverReading itself, and the home screen widget, which is drawn away from the app's pages
        val others = code.filter { (_, l) -> "SleeveColours.extract(" in l }.map { it.first }.toSet()
        assertEquals(setOf("LivingSleeve.kt", "WidgetRender.kt"), others)
        val memo = CoverColourMemo(4); val first = memo.remember("a", red, emptyList())
        assertSame("kept: the next page takes it as it is", first, memo.remember("a", blue, emptyList()))
        assertSame(first, memo.startFor("a")); assertSame("a cover still coming starts from the last one", first, memo.startFor("new"))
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
