package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Owner, 21 Dec (3l5): a page's ⋯ says it is for the whole album or list, as the mockup's list menu and the web's (3l5-song-menu.spec.ts). */
class PageMenuForTest {
    @Test fun album() = assertEquals("This menu is for the whole album", PageMenuFor.label("Album"))
    @Test fun playlist() = assertEquals("This menu is for the whole playlist", PageMenuFor.label("Playlist"))
    @Test fun liked() = assertEquals("This menu is for the whole list", PageMenuFor.label("Liked songs"))
    @Test fun thePageSheetsUseIt() {
        val src = java.io.File("src/main/java/com/ipodemu/player/FullPageUi.kt").readText()
        assertEquals(2, Regex("PageMenuFor\\.label\\(kind\\)").findAll(src).count())
        assertTrue("s.forWhat ?: HeldSong.LABEL" in java.io.File("src/main/java/com/ipodemu/player/Kit.kt").readText())
    }

    /** 3n4: the menu says what it is for with the kind's icon on its cover, not a line of words. */
    @Test fun theKindIsAnIcon() {
        org.junit.Assert.assertEquals(Glyph.ALBUM, PageMenuFor.glyph("Album"))
        org.junit.Assert.assertEquals(Glyph.ARTIST, PageMenuFor.glyph("Artist"))
        org.junit.Assert.assertEquals(Glyph.LIST, PageMenuFor.glyph("Playlist"))
        val kit = java.io.File("src/main/java/com/ipodemu/player/Kit.kt").readText()
        org.junit.Assert.assertTrue("GlyphIcon(s.forGlyph ?: Glyph.NOTE" in kit)
        org.junit.Assert.assertFalse("KitTxt(s.forWhat ?: HeldSong.LABEL" in kit)
    }
}
