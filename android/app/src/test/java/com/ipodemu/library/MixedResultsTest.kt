package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The same cases as the web's MixedResultsTests: one list, best match first, rows already shown stay put. */
class MixedResultsTest {
    private data class S(val title: String, val artist: String, val album: String = "")
    private val names: (S) -> Triple<String, String, String> = { Triple(it.title, it.artist, it.album) }

    @Test fun aCloserOutsideMatchComesBeforeAWeakerLibraryOne() {
        val rows = MixedResults.merge("velvet", listOf(S("Velvet Morning", "Grace Petrie")), listOf(S("Velvet", "Pale Waves")), names)
        assertEquals(listOf("Velvet", "Velvet Morning"), rows.map { it.item.title })
        assertFalse(rows[0].local); assertTrue(rows[1].local)
    }

    // owner, 12 Dec: being in your library never influences a search: equal matches take turns, the catalog's first
    @Test fun equalMatchesTakeTurnsAndTheLibraryWinsNoTie() {
        val rows = MixedResults.merge("velvet", listOf(S("Velvet", "The Big Pink"), S("Velvet", "Jodie Abacus")), listOf(S("Velvet", "Pale Waves"), S("Velvet", "Afro Bob")), names)
        assertEquals(listOf(false, true, false, true), rows.map { it.local })
    }

    @Test fun eachSideKeepsItsOwnOrder() {
        val rows = MixedResults.merge("velvet", listOf(S("Velvet Ditch", "Pink Martini"), S("Velvet", "The Big Pink")),
            listOf(S("Crushed Velvet", "Cheryl Lynn"), S("Velvet", "Pale Waves")), names)
        assertEquals(listOf("Velvet Ditch", "Velvet"), rows.filter { it.local }.map { it.item.title })
        assertEquals(listOf("Crushed Velvet", "Velvet"), rows.filter { !it.local }.map { it.item.title })
        assertEquals(4, rows.size)
    }

    @Test fun rowsAlreadyShownStayPutWhenMoreArrive() {
        val mine = listOf(S("Velvet Morning", "Grace Petrie"), S("Velvet Ditch", "Pink Martini"))
        val first = MixedResults.merge("velvet", mine, emptyList(), names)
        val later = MixedResults.merge("velvet", mine, listOf(S("Velvet", "Pale Waves")), names, keep = listOf(first[0].key))
        assertEquals(listOf("Velvet Morning", "Velvet", "Velvet Ditch"), later.map { it.item.title })
    }

    @Test fun anOutsideSongTheLibraryHasIsLeftOut() {
        val rows = MixedResults.merge("velvet", listOf(S("Velvet", "The Big Pink")), listOf(S("Velvet", "The Big Pink"), S("Velvet", "Pale Waves")), names)
        assertEquals(2, rows.size); assertEquals(1, rows.count { it.local })
    }

    @Test fun outsideSongsThatDoNotMatchStillComeAfterTheMatches() {
        val rows = MixedResults.merge("velvet", listOf(S("Velvet", "The Big Pink")), listOf(S("Something Else", "Someone"), S("Velvet Ditch", "Pink Martini")), names)
        assertEquals(listOf("Velvet", "Velvet Ditch", "Something Else"), rows.map { it.item.title })
    }

    private data class D(val title: String, val artist: String, val ms: Long)
    private val dn: (D) -> Triple<String, String, String> = { Triple(it.title, it.artist, "") }

    @Test fun oneRowPerRecordingAcrossEverySource() {
        val rows = MixedResults.merge("hey jude", listOf(D("Hey Jude", "The Beatles", 431_000)),
            listOf(D("Hey Jude - Remastered 2015", "The Beatles", 430_000), D("Hey Jude (Remastered)", "Beatles", 432_000)), dn, durationMs = { it.ms })
        assertEquals(1, rows.size); assertTrue(rows[0].local)
    }

    @Test fun anotherVersionOrAnotherLengthStaysItsOwnRow() {
        val rows = MixedResults.merge("hey jude", listOf(D("Hey Jude", "The Beatles", 431_000)),
            listOf(D("Hey Jude (Live)", "The Beatles", 431_000), D("Hey Jude", "The Beatles", 215_000), D("Hey Jude", "Someone Else", 431_000)), dn, durationMs = { it.ms })
        assertEquals(4, rows.size)
    }
}
