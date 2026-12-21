package com.ipodemu.player

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Owner, 21 Dec (3l5): Liked songs is the playlist page without the playlist parts, no Radio or Share, as the web's (3l5-song-menu.spec.ts). */
class LikedPageTest {
    @Test fun likedIsPlain() = assertTrue(LikedPage.plain(DetailKind.FAVORITES))
    @Test fun albumsAreNot() = assertFalse(LikedPage.plain(DetailKind.ALBUM))
    @Test fun radioAndShareSkipIt() {
        val src = java.io.File("src/main/java/com/ipodemu/player/PlayerUi.kt").readText()
        assertFalse("Radio is still a page button", "add(PageAction(\"Radio\"" in src)
        assertTrue("Radio is not in ⋯", "SheetItem(PageRadio.LABEL, Glyph.RADIO, detail = PageRadio.WHAT)" in src)
        assertTrue("if (!plain) add(PageAction(\"Share\"" in src)
    }
}
