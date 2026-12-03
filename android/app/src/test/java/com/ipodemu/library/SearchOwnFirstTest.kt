package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Test

/** Owner, 3 Dec: "golddust" put Danny Brown's "Golddust" above their own favourite, offline "Gold Dust" by DJ Fresh (the web's SearchOwnFirstTests). */
class SearchOwnFirstTest {
    private val songs = listOf("Golddust" to "Danny Brown", "Gold Dust" to "DJ Fresh")
    private fun d(s: Pair<String, String>) = SearchRank.Doc(s.first, s.second, "")

    @Test fun theTitleTypedWithoutItsSpaceIsAsGoodAsTheWord() =
        assertEquals(SearchRank.score(SearchRank.Query("golddust"), d(songs[0]), false), SearchRank.score(SearchRank.Query("golddust"), d(songs[1]), false))

    @Test fun yourOwnSongComesFirst() =
        assertEquals("DJ Fresh", SearchRank.rank(songs, ::d, "golddust", 10, boost = { if (it.second == "DJ Fresh") 30 else 0 })[0].second)

    @Test fun theBoostNeverMakesAMatch() =
        assertEquals(1, SearchRank.rank(listOf("Gold Dust" to "DJ Fresh", "Kryptonite" to "DJ Fresh"), ::d, "gold dust", 10, boost = { 40 }).size)

    @Test fun noWordStartOverAnExactTitle() =
        assertEquals("Stranger", SearchRank.rank(listOf("Golden Days" to "Mine", "Gold" to "Stranger"), ::d, "gold", 10, boost = { if (it.second == "Mine") SearchRank.MAX_BOOST else 0 })[0].second)
}
