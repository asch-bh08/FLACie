package com.ipodemu.playback

import com.ipodemu.library.SearchRank
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** 3s4 (24 Dec): signs and accents in names, and a shuffle of thousands of songs. */
class OddNamesShuffleTest {
    @Test fun accentsAndSignsReadAsTheirPlainWords() {
        assertEquals(listOf("beyonce"), SearchRank.words("Beyoncé"))
        assertEquals(listOf("sigur", "ros"), SearchRank.words("Sigur Rós"))
        assertEquals(listOf("simon", "and", "garfunkel"), SearchRank.words("Simon & Garfunkel"))
        assertTrue(SearchRank.words("!!! ??? ---").isEmpty())
        assertTrue(SearchRank.words("").isEmpty())
    }

    @Test fun thousandsOfSongsAreAllStillThereOnce() {
        val songs = (0 until 13_000).map { it to listOf("Beyoncé", "AC/DC", "!!!", "Sigur Rós", "")[it % 5] }
        val out = ShuffleRules(spreadArtists = true).order(songs, { it.second }, { false })
        assertEquals(songs.size, out.size)
        assertEquals(songs.toSet(), out.toSet())
        for (k in 1 until out.size) assertTrue("same artist back to back at $k", out[k].second != out[k - 1].second)
    }
}
