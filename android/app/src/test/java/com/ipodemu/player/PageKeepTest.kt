package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Test

/** A page's place is kept while it is on the back stack, and forgotten once it is closed (24 Dec, 4e9). */
class PageKeepTest {
    private val list = Screen.Made("p1", "Late night drive")
    private val song = Screen.Made("p2", "Another")

    @Test fun `a page under the one on screen keeps its place, so Back returns to it`() {
        val kept = listOf(PageKeep.key(1, Screen.Library), PageKeep.key(2, list))
        assertEquals(emptyList<String>(), PageKeep.gone(kept, listOf(Screen.Library, list, song)))
        assertEquals(emptyList<String>(), PageKeep.gone(kept, listOf(Screen.Library, list)))
    }

    @Test fun `a page that was closed starts at its top the next time`() {
        val kept = listOf(PageKeep.key(1, Screen.Library), PageKeep.key(2, list), PageKeep.key(3, song))
        assertEquals(listOf(PageKeep.key(3, song)), PageKeep.gone(kept, listOf(Screen.Library, list)))
        assertEquals(listOf(PageKeep.key(2, list), PageKeep.key(3, song)), PageKeep.gone(kept, listOf(Screen.Library)))
    }

    @Test fun `a tab keeps its place when another tab is opened`() {
        assertEquals(emptyList<String>(), PageKeep.gone(listOf(PageKeep.key(1, Screen.Library)), listOf(Screen.Home)))
    }

    @Test fun `another page at the same depth does not hold the first one's place`() {
        assertEquals(listOf(PageKeep.key(2, list)), PageKeep.gone(listOf(PageKeep.key(2, list)), listOf(Screen.Library, song)))
    }
}
