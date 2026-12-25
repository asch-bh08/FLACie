package com.ipodemu.player

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** 4j3 (24 Dec): Jellyfin's mark wears the page's theme colour and reads on its chip whatever that colour is. */
class JellyfinMarkTest {
    @Test fun reads_on_every_theme_colour() {
        for (r in 0..255 step 51) for (g in 0..255 step 51) for (b in 0..255 step 51) {
            val t = Color(r, g, b); val c = JellyfinMark.lit(t); val chip = JellyfinMark.ground(t).luminance() + .05f; assertTrue("$r $g $b", (c.luminance() + .05f) / chip >= 4.5f)
        }
    }
    /** 4k9: the ground follows the theme too, and stays dark. */
    @Test fun its_ground_follows_the_theme() {
        val red = JellyfinMark.ground(Color(0xFFD03030)); val blue = JellyfinMark.ground(Color(0xFF3050D0))
        assertTrue(red.red > red.blue && blue.blue > blue.red); assertTrue(JellyfinMark.ground(Color.White).luminance() < .12f)
    }
    @Test fun a_light_enough_colour_is_left_as_it_is() { for (c in listOf(Color(0xFFE8774F), Color(0xFFFAF0C8))) assertEquals(c, JellyfinMark.lit(c)) }
}
