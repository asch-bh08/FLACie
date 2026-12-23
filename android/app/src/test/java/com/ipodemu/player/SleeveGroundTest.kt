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
}
