package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Owner, 20 Dec (3k2 / 3k4: "…"; "…"): the list pages' cover
 *  sits beside the name on the plain background, the buttons are one row of squares and Play, and more songs show without scrolling. */
class CompactPageTest {
    @Test fun theCoverSitsBesideTheNameWithRoomForIt() {
        assertEquals(112f, FullPage.heroCover(390f), 0f)
        assertEquals(96f, FullPage.heroCover(320f), 0f)
        for (w in listOf(300f, 320f, 360f, 390f, 411f)) {
            val c = FullPage.heroCover(w)
            assertTrue("$w: cover $c", c >= 96f)
            assertTrue("$w: name gets ${w - 2 * FullPage.SIDE - FullPage.GAP - c} dp", w - 2 * FullPage.SIDE - FullPage.GAP - c >= 140f)
        }
    }

    @Test fun sevenSongsShowOnA390x844PhoneUnderTheHeaderNotTwo() {
        // the screen less the status bar, the mini player and the tabs (about 160 dp), less the header; a song row is 60 dp
        val rows = (844f - 160f - FullPage.headerHeight(390f)) / 60f
        assertTrue("rows $rows", rows >= 7f)
        // the old page: the cover edge to edge (390), the name under it and the buttons with their words, about 2 rows
        val before = (844f - 160f - (390f + 60f + 90f)) / 60f
        assertTrue("before $before, now $rows", rows >= before * 2)
    }

    /** 4a6: Shuffle, Share and More in 48 dp targets, Play wide, and clear room between them, down to the narrowest phone. */
    @Test fun theButtonRowFitsWithRoomRoundPlay() {
        assertEquals(80f, FullPage.playWidth(360f), 0f); assertEquals(64f, FullPage.playWidth(280f), 0f)
        for (w in listOf(280f, 320f, 360f, 412f)) {
            val left = FullPage.SIDE - (FullPage.ROUND - FullPage.BOX) / 2 + 3 * FullPage.ROUND
            assertTrue("$w", w - FullPage.SIDE - FullPage.playWidth(w) - left >= 16f)
        }
        assertTrue("the box is drawn inside its target", FullPage.BOX < FullPage.ROUND && FullPage.ROUND >= 48f)
    }

    /** 4a4: a tablet or an open fold gets the big header; a phone, also on its side, keeps the small one. */
    @Test fun onlyAWideAndTallScreenGetsTheBigHeader() {
        assertEquals(176f, FullPage.heroCover(800f, 1200f), 0f); assertEquals(112f, FullPage.heroCover(412f, 915f), 0f)
        assertEquals("a phone on its side", 112f, FullPage.heroCover(915f, 412f), 0f)
        assertTrue(FullPage.heroTitleSp(false, 1f, true) > FullPage.heroTitleSp(false, 1f)); assertTrue(FullPage.heroTitleSp(true, 1f, true) < FullPage.heroTitleSp(false, 1f, true))
        assertTrue("big text does not run away", FullPage.heroTitleSp(false, 2f, true) * 2f <= 60f)
    }
}
