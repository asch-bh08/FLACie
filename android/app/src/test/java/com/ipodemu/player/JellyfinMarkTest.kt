package com.ipodemu.player

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** 4j3, 4k9: Jellyfin's mark wears the page's theme colour and reads on the page's tone, whatever the two are. */
class JellyfinMarkTest {
    private fun contrast(a: Color, b: Color): Float { val x = a.luminance() + .05f; val y = b.luminance() + .05f; return maxOf(x, y) / minOf(x, y) }
    @Test fun reads_on_every_theme_colour_and_tone() {
        val tones = listOf(Color.Black, Color(0xFF24525A), Color(0xFF6B2650), Color(0xFF5A543C), Color(0xFF808080), Color(0xFFE8E0D0), Color.White)
        for (r in 0..255 step 51) for (g in 0..255 step 51) for (b in 0..255 step 51) for (tone in tones) assertTrue("$r $g $b on $tone", contrast(JellyfinMark.lit(Color(r, g, b), tone), tone) >= 4.5f)
    }
    @Test fun a_light_enough_colour_is_left_as_it_is() { for (c in listOf(Color(0xFFFFC8E4), Color(0xFFFAF0C8))) assertEquals(c, JellyfinMark.lit(c, Color(0xFF24525A))) }
    /** 4d2: the phone draws the same mark as the web, both paths of Jellyfin's own icon. */
    @Test fun it_is_the_same_mark_as_the_webs() {
        val web = File("../../ipodsync/src/FLACie.App/Components/Shared/JellyfinMark.razor").readText()
        assertEquals(listOf(JellyfinMark.INNER, JellyfinMark.OUTER), Regex(" d=\"([^\"]+)\"").findAll(web).map { it.groupValues[1] }.toList())
    }
}
