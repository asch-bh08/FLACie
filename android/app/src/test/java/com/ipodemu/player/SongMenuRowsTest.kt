package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Owner, 21 Dec (3l5): the song menu as in the mockup, as the web's (3l5-song-menu.spec.ts): Start a radio from this, and Song info. */
class SongMenuRowsTest {
    @Test fun songInfoListsTheFacts() {
        val f = SongFacts.of("Greatest Hits", 1993, 270_000, "/music/What Is Love.flac", 31_457_280, "Dance")
        assertEquals(listOf("Album" to "Greatest Hits (1993)", "Length" to "4:30", "Format" to "FLAC", "Size" to "30.0 MB", "Genre" to "Dance"), f)
    }
    @Test fun longOnesHaveHours() = assertEquals("1:01:05", SongFacts.of("", 0, 3_665_000, "x", 0, "").first { it.first == "Length" }.second)
    @Test fun theMenuHasBothRows() {
        val src = java.io.File("src/main/java/com/ipodemu/player/PlayerUi.kt").readText()
        assertTrue("Start a radio from this" in src); assertTrue("SheetItem(\"Song info\"" in src)
    }
}
