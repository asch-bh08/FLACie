package com.ipodemu.playback

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Queue item 14: the phone's shuffle keeps the rules told to the DJ, as the web's does (ShuffleRules.cs). */
class ShuffleRulesTest {
    private data class S(val artist: String, val fav: Boolean = false)

    @Test fun noRulesLeavesTheShuffleAsItIs() {
        val l = listOf(S("A"), S("A"), S("B"))
        assertEquals(l, ShuffleRules().order(l, { it.artist }, { it.fav }))
    }

    @Test fun spreadNeverPutsAnArtistTwiceInARowWhileAnotherIsLeft() {
        val l = List(10) { S("Alpha") } + List(10) { S("Beta") } + List(3) { S("Gamma") }
        val out = ShuffleRules(spreadArtists = true).order(l, { it.artist }, { it.fav })
        assertEquals(l.size, out.size)
        for (k in 1 until out.size) assertTrue("same artist back to back at $k", out[k].artist != out[k - 1].artist)
    }

    @Test fun favouritesComeFirst() {
        val l = listOf(S("A"), S("B", true), S("C"), S("D", true))
        val out = ShuffleRules(favouritesFirst = true).order(l, { it.artist }, { it.fav })
        assertEquals(listOf("B", "D", "A", "C"), out.map { it.artist })
    }

    @Test fun theServersAnswerIsRead() {
        assertEquals(ShuffleRules(spreadArtists = true, favouritesFirst = false), ShuffleRules.parse("""{"noShuffle":false,"spreadArtists":true,"favouritesFirst":false}"""))
        assertEquals(ShuffleRules(), ShuffleRules.parse("nope"))
    }
}
