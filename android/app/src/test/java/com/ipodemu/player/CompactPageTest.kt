package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Owner, 20 Dec (3k2 / 3k4: "…"; "…"): the list pages' cover
 *  sits beside the name on the plain background, the buttons are one row of squares and Play, and more songs show without scrolling. */
class CompactPageTest {
    @Test fun theCoverSitsBesideTheNameWithRoomForIt() {
        assertEquals(150f, FullPage.heroCover(390f), 0f)
        assertEquals(150f, FullPage.heroCover(360f), 0f)
        for (w in listOf(300f, 320f, 360f, 390f, 411f)) {
            val c = FullPage.heroCover(w)
            assertTrue("$w: cover $c", c >= 96f)
            assertTrue("$w: name gets ${w - 2 * FullPage.SIDE - FullPage.GAP - c} dp", w - 2 * FullPage.SIDE - FullPage.GAP - c >= 140f)
        }
    }

    @Test fun sixSongsShowOnA390x844PhoneUnderTheHeaderNotTwo() {
        // the screen less the status bar, the mini player and the tabs (about 160 dp), less the header; a song row is 60 dp
        val rows = (844f - 160f - FullPage.headerHeight(390f)) / 60f
        assertTrue("rows $rows", rows >= 6f)
        // the old page: the cover edge to edge (390), the name under it and the buttons with their words, about 2 rows
        val before = (844f - 160f - (FullPage.coverHeight(390f, 844f) + 60f + 90f)) / 60f
        assertTrue("before $before, now $rows", rows >= before * 2)
    }
}
