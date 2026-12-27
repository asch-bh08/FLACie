package com.ipodemu.player

import androidx.compose.ui.graphics.toArgb
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** What is behind each page of Now Playing (3h3a, 23 Dec): only the Lyrics page moves; the rest stand still on the cover's colour. */
class SleeveGroundTest {
    private val pages = listOf("art", "queue", "lyrics", "viz", "info", null)

    @Test fun onlyTheLyricsMove() = assertEquals(listOf("lyrics"), pages.filter { SleeveGround.moves(it, true) })

    @Test fun onlyLyricsAndTheVisualisersHaveGlows() = assertEquals(listOf("lyrics", "viz"), pages.filter { SleeveGround.glows(it, true) })

    @Test fun coverColoursOffIsPlainEverywhere() = pages.forEach {
        assertFalse("$it moves", SleeveGround.moves(it, false)); assertFalse("$it glows", SleeveGround.glows(it, false))
    }

    @Test fun thePlayerAsksTheRuleAndHasNoPictureBehindIt() {
        val body = File("src/main/java/com/ipodemu/player/LivingSleeve.kt").readText().substringAfter("fun LivingSleeveBody(").substringBefore("private fun SleevePane(")
        val grounds = Regex(".*[^.]SleeveLyricsGround\\(.*").findAll(body).map { it.value }.toList()
        assertEquals(2, grounds.size)
        assertTrue(grounds.toString(), grounds.all { "SleeveGround." in it || "wholeGround" in it })
        assertFalse("SleeveHero(" in body)
    }

    /** 4d4: the still ground has the website's colours, dimmed by the same shares (living-sleeve.css: 62% of the tone, 52% of the ground, the rest #0a0a0f). */
    @Test fun theStillGroundIsTheWebsites() {
        val css = File("../../ipodsync/src/FLACie.Server/wwwroot/living-sleeve.css").readText()
        assertTrue("--ls-top: color-mix(in srgb, var(--tone) 62%, #0a0a0f)" in css && "--ls-foot: color-mix(in srgb, var(--ground) 52%, #0a0a0f)" in css && "var(--ls-foot) 75%" in css)
        assertEquals("ff804206", Integer.toHexString(SleeveGround.top(0xFFC86400.toInt())))
        assertEquals("ff05050f", Integer.toHexString(SleeveGround.foot(0xFF00000F.toInt())))
        assertEquals(.75f, SleeveGround.SHARE)
    }

    /** 4j4: no cover behind a graph at any size. The Visualisers' ground is the calm one, and the calm ground draws no picture of the cover. */
    @Test fun noCoverOnTheGroundBehindAGraph() {
        assertFalse(SleeveGround.moves("viz", true))   // so it is asked for as calm
        val src = File("src/main/java/com/ipodemu/player/LivingSleeve.kt").readText()
        val ground = src.substringAfter("internal fun SleeveLyricsGround(").substringBefore("internal fun LyricsSyncButton(")
        val pictures = ground.lines().filter { "ArtImage(" in it }
        assertEquals(1, pictures.size)
        assertTrue(pictures[0], pictures[0].trim().startsWith("if (!calm) ArtImage("))
        // (whole lines: "viz" stands before the call, so the part from the call on never had it and the list was always empty)
        val calls = src.lines().filter { "SleeveLyricsGround(" in it && "t: Track" !in it && "\"viz\"" in it }
        assertTrue(calls.toString(), calls.isNotEmpty() && calls.all { "calm = true" in it })
    }

    /** 3h3a: whatever the cover, the page's quiet words read on the still ground, at its top (the cover's tone) and its foot (4.5 to 1, as the web's spec asks). */
    @Test fun quietWordsReadOnEveryCover() {
        fun lum(c: Int): Double { fun p(v: Int): Double { val x = v / 255.0; return if (x <= .04045) x / 12.92 else Math.pow((x + .055) / 1.055, 2.4) }; return .2126 * p((c shr 16) and 255) + .7152 * p((c shr 8) and 255) + .0722 * p(c and 255) }
        fun over(ink: Int, on: Int): Int {
            val a = (ink ushr 24) / 255.0
            fun m(s: Int) = Math.round(((ink shr s) and 255) * a + ((on shr s) and 255) * (1 - a)).toInt() shl s
            return (0xFF shl 24) or m(16) or m(8) or m(0)
        }
        val covers = mapOf("white" to 0xFFFFFFFF, "black" to 0xFF000000, "yellow" to 0xFFFFEB3B, "red" to 0xFFD8402C, "green" to 0xFF40FF60, "cyan" to 0xFF30FFFF, "pink" to 0xFFFFB0D8, "blue" to 0xFF2040FF)
        val ink = InkDim.toArgb()
        val poor = covers.flatMap { (name, rgb) ->
            val c = SleeveColours.extract(IntArray(24 * 24) { rgb.toInt() })
            listOf("top" to SleeveGround.top(c.tone), "foot" to SleeveGround.foot(c.ground)).mapNotNull { (where, bg) ->
                val k = (lum(over(ink, bg)) + .05) / (lum(bg) + .05); if (k < 4.5) "$name, $where: %.1f".format(k) else null }
        }
        assertEquals("under 4.5 to 1", emptyList<String>(), poor)
    }
}
