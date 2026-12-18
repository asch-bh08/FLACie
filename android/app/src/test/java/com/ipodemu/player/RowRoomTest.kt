package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * A song row in a side column decides how much to show by the column's width, not the screen's (2e0, 18 Dec: on an unfolded Fold, Home's
 * side Up next drew "Song 48" one letter wide, its badges kept at the right because the SCREEN was wide).
 */
class RowRoomTest {
    @Test fun aSideColumnOnAWideScreenIsNarrow() {
        assertTrue(RowRoom.narrow(room = 290, screen = 690))
        assertFalse(RowRoom.narrow(room = null, screen = 690))
        assertTrue(RowRoom.narrow(room = null, screen = 412))
        assertEquals(290, RowRoom.width(room = 290, screen = 690))
        assertEquals(690, RowRoom.width(room = null, screen = 690))
    }

    @Test fun aSideColumnUnder340dpLetsTheTimeStepAside() {
        // its words had about 70 dp beside heart, time, + and more: the artist showed as "0·" (2e0)
        assertFalse(RowRoom.keepsTime(room = 300))
        assertTrue(RowRoom.keepsTime(room = 360))
        assertTrue("a whole-screen list keeps ListFit's own rule", RowRoom.keepsTime(room = null))
    }

    private val src = File("src/main/java/com/ipodemu/player")
    private fun read(f: String) = File(src, f).readText()

    @Test fun theRowsReadTheirRoomNotTheScreen() {
        val row = read("PlayerUi.kt").substringAfter("fun TrackRow(").substringBefore("SwipeRow(right = right")
        assertFalse("TrackRow: no screen-width narrow", row.contains("screenWidthDp < 520"))
        assertTrue(row.contains("LocalRowRoom.current"))
        assertFalse("Up next drawer rows: no screen-width narrow", read("UpNextDrawer.kt").contains("screenWidthDp < 520"))
    }

    @Test fun theSideColumnsSayHowWideTheyAre() {
        val home = read("HomeTopUi.kt").substringAfter("if (wide) {").substringBefore("return")
        assertTrue("Home's side column", home.contains("LocalRowRoom provides"))
        val panel = read("LivingSleeve.kt").substringAfter("private fun SleevePanel(").substringBefore("private fun TabSwap(")
        assertTrue("the wide Now Playing panel", panel.contains("LocalRowRoom provides"))
    }
}
