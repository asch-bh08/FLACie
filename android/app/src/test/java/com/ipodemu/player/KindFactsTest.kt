package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test
import java.io.File

/** 3n5: no small words over a title; the page's kind is its icon in the facts under it (the web's 3m0-page-kinds.spec.ts). */
class KindFactsTest {
    @Test fun anAlbumsYearIsSaidOnce() = assertEquals("2017 · 12 songs", PageKind.facts("Album · 2017", "2017 · 12 songs"))
    @Test fun whoseAPlaylistIsComesAfterItsFacts() = assertEquals("12 songs · 45 min · from Files", PageKind.facts("Playlist · from Files", "12 songs · 45 min"))
    @Test fun aPlainKindAddsNothing() = assertEquals("3 albums", PageKind.facts("Artist", "3 albums"))
    @Test fun withNoFactsYetWhatTheKindAddsStands() = assertEquals("from Files", PageKind.facts("Playlist · from Files", ""))

    @Test fun aNumberStaysWithItsWord() {
        assertEquals("16\u00a0songs · 1\u00a0h\u00a09\u00a0min", PageKind.whole("16 songs · 1 h 9 min"))
        assertEquals("from a folder with a long name", PageKind.whole("from a folder with a long name"))
    }

    @Test fun eachKindHasItsOwnIcon() {
        assertEquals(listOf(Glyph.ALBUM, Glyph.ARTIST, Glyph.LIST, Glyph.HEART_FILLED, Glyph.CLOCK),
            listOf("Album · 2017", "Artist", "Playlist · from Files", "Liked songs", "History").map { PageKind.glyph(it) })
    }

    @Test fun noPageDrawsItsKindOverItsTitle() {
        for (f in listOf("PlayerUi.kt", "FullPageUi.kt", "RadioUi.kt", "JamUi.kt")) {
            val lines = File("src/main/java/com/ipodemu/player/$f").readLines()
            lines.forEachIndexed { i, l ->
                if ("SerifTitle(" in l && i > 0) assertFalse("$f:${i + 1} has a small label over its title", Regex("^\\s*(if \\(.*\\) )?MonoLabel\\(").containsMatchIn(lines[i - 1]))
            }
        }
    }
}
