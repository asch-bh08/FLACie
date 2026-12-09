package com.ipodemu.library

import com.ipodemu.playback.SignalState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.random.Random

/** "I ask it to play my favs ... why is it playing songs not in my favs?" (owner, 9 Dec): Autoplay filled the end of the favourites with other songs. */
class FavouritesFillTest {
    private val favs = setOf("a", "b", "c", "d", "e")

    @Test fun aQueueOfFavouritesIsFilledWithFavourites() {
        assertTrue(FavouritesFill.applies(listOf("a", "b", "c")) { it in favs })
        assertFalse(FavouritesFill.applies(listOf("a", "x", "c")) { it in favs })
        // one favourite song picked on its own: Autoplay as usual
        assertFalse(FavouritesFill.applies(listOf("a")) { it in favs })
    }

    @Test fun theFavouritesNotHeardYetComeFirst() {
        val got = FavouritesFill.pick(favs.toList(), { it }, seen = setOf("a", "b"), isLocal = { true }, state = SignalState.ONLINE, n = 10, random = Random(1))
        assertEquals(setOf("c", "d", "e"), got.toSet())
    }

    @Test fun allHeardGoesRoundAgainButNotWithWhatJustPlayed() {
        val got = FavouritesFill.pick(favs.toList(), { it }, seen = favs, isLocal = { true }, state = SignalState.ONLINE, n = 10, random = Random(1), justPlayed = setOf("e"))
        assertEquals(setOf("a", "b", "c", "d"), got.toSet())
    }

    @Test fun withNoSignalOnlyDownloadedFavourites() {
        val got = FavouritesFill.pick(favs.toList(), { it }, seen = emptySet(), isLocal = { it == "b" || it == "d" }, state = SignalState.OFFLINE, n = 10, random = Random(1))
        assertEquals(setOf("b", "d"), got.toSet())
    }

    @Test fun onAWeakLineDownloadedFavouritesFirst() {
        val got = FavouritesFill.pick(favs.toList(), { it }, seen = emptySet(), isLocal = { it == "b" || it == "d" }, state = SignalState.WEAK, n = 10, random = Random(1))
        assertEquals(setOf("b", "d"), got.take(2).toSet())
        assertEquals(5, got.size)
    }

    @Test fun atMostN() {
        assertEquals(2, FavouritesFill.pick(favs.toList(), { it }, emptySet(), { true }, SignalState.ONLINE, 2, Random(1)).size)
    }
}
