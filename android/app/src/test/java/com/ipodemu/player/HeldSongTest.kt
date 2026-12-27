package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** 4n6 (26 Dec), in place of 3k5: a song's menu has no head and its row no ring; the menu's name is there for a screen reader. */
class HeldSongTest {
    private fun src(name: String) = java.io.File("src/main/java/com/ipodemu/player/$name").readText()
    @Test fun aMenuSaysItsNameToAScreenReader() {
        assertEquals("More for Harbour", SheetSpec("Harbour", null, emptyList(), art = "").spoken)
        assertEquals("Sleep timer", SheetSpec("Sleep timer", null, emptyList()).spoken)
        assertTrue("paneTitle = s.spoken" in src("Kit.kt"))
    }
    @Test fun theRowBehindItIsNotMarked() { assertFalse("heldPath" in src("PlayerUi.kt")); assertFalse("HeldSong" in src("PlayerUi.kt")) }
}
