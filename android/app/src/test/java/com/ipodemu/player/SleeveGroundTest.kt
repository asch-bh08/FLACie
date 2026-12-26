package com.ipodemu.player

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
}
