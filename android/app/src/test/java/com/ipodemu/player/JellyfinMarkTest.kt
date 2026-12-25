package com.ipodemu.player

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** 4j3 (24 Dec): Jellyfin's mark wears the page's theme colour and reads on its chip whatever that colour is. */
class JellyfinMarkTest {
    @Test fun reads_on_every_theme_colour() {
        val chip = JellyfinMark.CHIP.copy(alpha = 1f).luminance() + .05f
        for (r in 0..255 step 51) for (g in 0..255 step 51) for (b in 0..255 step 51) {
            val c = JellyfinMark.lit(Color(r, g, b)); assertTrue("$r $g $b", (c.luminance() + .05f) / chip >= 4.5f)
        }
    }
    @Test fun a_light_enough_colour_is_left_as_it_is() { for (c in listOf(Color(0xFFE8774F), Color(0xFFFAF0C8))) assertEquals(c, JellyfinMark.lit(c)) }
    /** 4d2: the phone draws the same mark as the web, both paths of Jellyfin's own icon. */
    @Test fun it_is_the_same_mark_as_the_webs() {
        val web = File("../../ipodsync/src/FLACie.App/Components/Shared/JellyfinMark.razor").readText()
        assertEquals(listOf(JellyfinMark.INNER, JellyfinMark.OUTER), Regex(" d=\"([^\"]+)\"").findAll(web).map { it.groupValues[1] }.toList())
    }
}
