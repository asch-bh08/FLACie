package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** 4n6 (26 Dec), in place of 3l5 and 3n4: the ⋯ menu of an album, a playlist or an artist starts with its buttons, no cover and no name over them. */
class PageMenuForTest {
    private fun src(name: String) = java.io.File("src/main/java/com/ipodemu/player/$name").readText()
    @Test fun thePagesMenusAreMenus() {
        assertTrue(SheetSpec("Album", "", emptyList(), art = "").menu)
        assertEquals(2, Regex("nav\\.sheet = SheetSpec\\(title, \"\", .*art = art \\?: \"\"\\)").findAll(src("FullPageUi.kt")).count())
    }
    @Test fun noCoverAndNoNameInAMenu() {
        val menu = src("Kit.kt").substringAfter("else if (s.menu) {").substringBefore("} else if (s.back != null)")
        assertTrue("s.tiles" in menu); assertFalse("ArtImage" in menu); assertFalse("s.title" in menu)
    }
}
