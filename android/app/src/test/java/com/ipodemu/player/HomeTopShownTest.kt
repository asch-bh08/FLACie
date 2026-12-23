package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** A new account still gets the big cover (3r4): it is the first of the random picks, so the top and the picks show under the same rule. */
class HomeTopShownTest {
    @Test fun shelvesAloneAreEnough() = assertTrue(HomeTopShown.on(quickPicks = false, playlists = false, shelves = true))
    @Test fun anEmptyLibraryShowsNothing() = assertFalse(HomeTopShown.on(quickPicks = false, playlists = false, shelves = false))
    @Test fun theTopAndThePicksAskTheSameQuestion() {
        val src = java.io.File("src/main/java/com/ipodemu/player/PlayerUi.kt").readText()
        assertEquals(2, Regex("""HomeTopShown\.on\(qp != null, lists\.isNotEmpty\(\), shelves\.isNotEmpty\(\)\)""").findAll(src).count())
    }
}
