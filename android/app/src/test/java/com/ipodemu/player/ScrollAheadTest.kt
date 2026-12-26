package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** Home is built ahead of the finger (owner, 20 Dec, 3g0): which items, and the picks grid's own places in the list. */
class ScrollAheadTest {
    @Test fun theNextFewTheWayItMovesComeFirst() {
        assertEquals(listOf(5, 6, 7, 1, 0), ScrollAhead.wanted(2, 4, 20, forward = true))
        assertEquals(listOf(1, 0, 5, 6, 7), ScrollAhead.wanted(2, 4, 20, forward = false))
    }

    @Test fun nothingPastTheEnds() {
        assertEquals(listOf(9), ScrollAhead.wanted(0, 8, 10, forward = true))
        assertEquals(emptyList<Int>(), ScrollAhead.wanted(0, 9, 10, forward = true))
        assertEquals(emptyList<Int>(), ScrollAhead.wanted(0, -1, 0, forward = true))
    }

    /** A row of covers is built whole before it comes into view: the cards a screen shows, the cut one too. */
    @Test fun aRowIsBuiltAsWideAsTheScreen() {
        assertEquals(3, ScrollAhead.cards(320))
        assertEquals(4, ScrollAhead.cards(412))
        assertEquals(6, ScrollAhead.cards(673))
        assertEquals(12, ScrollAhead.cards(2000))
        assertEquals(2, ScrollAhead.cards(0))
        assertTrue(File("src/main/java/com/ipodemu/player/Lively.kt").readText().substringAfter("fun SideRow(").substringBefore("content =").contains("rememberSideListState()"))
    }

    /** A tapped pick brings the dial back: it is the item above the heading, whichever of the two is on screen. */
    @Test fun theDialIsFoundFromTheRowOfPicks() {
        assertEquals(1, HomePicks.dialIndex(HomePicks.KEY, 2))
        assertEquals(1, HomePicks.dialIndex(HomePicks.ROW, 3))
        assertNull(HomePicks.dialIndex("mix-row", 9))
        assertNull(HomePicks.dialIndex(12, 9))
    }

    /** The picks build only the covers in view: a dozen built in a single frame was the worst stutter. */
    @Test fun thePicksAreALazyRow() {
        val top = File("src/main/java/com/ipodemu/player/HomeTopUi.kt").readText()
        assertTrue(top.contains("items(grid.size, key = { grid[it].key })"))
        assertTrue(File("src/main/java/com/ipodemu/player/PlayerUi.kt").readText().contains("rememberAheadListState()"))
    }
}
