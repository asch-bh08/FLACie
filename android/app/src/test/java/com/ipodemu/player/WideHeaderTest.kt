package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** 4a4 and 4a5 (23 Dec): where the window is wide the covers lie across the top and an album's or playlist's header is bigger; a phone upright and a
 *  small window stay as they were, and the first song starts no lower. */
class WideHeaderTest {
    @Test fun aPhoneUprightAndASmallWindowStayCompact() {
        for (w in listOf(320f, 390f, 412f, 599f)) { assertFalse("$w", FullPage.roomy(w)); assertFalse("$w", FullPage.big(w, 915f)) }
    }

    @Test fun aTabletHasBothAPhoneOnItsSideOnlyTheCovers() {
        assertTrue(FullPage.big(720f, 1600f)); assertTrue(FullPage.big(673f, 841f)); assertTrue(FullPage.big(1600f, 720f))
        assertTrue(FullPage.roomy(914f)); assertFalse(FullPage.big(914f, 411f))   // Play would go off the screen (4a6)
        assertTrue(DetailFit.sideWidth(1520f, true) > DetailFit.sideWidth(1520f))
        assertEquals(DetailFit.sideWidth(834f), DetailFit.sideWidth(834f, false), 0f)
        for (w in listOf(560f, 700f, 900f, 1280f)) assertTrue("$w: never narrower", DetailFit.sideWidth(w, true) >= DetailFit.sideWidth(w))
    }

    @Test fun theBiggerHeaderIsNoHigherThanTheCompactOne() {
        // (without the status bar: the room on top, the cover, what is under it; 244 dp is where the songs started before the cover was Play, 4e9)
        assertTrue(FullPage.BIG_TOP + FullPage.BIG_COVER + FullPage.PLAY_EDGE + FullPage.HEAD_AIR <= 244f); assertTrue(FullPage.headerHeight(720f) <= 244f)
        assertTrue(FullPage.BIG_COVER > FullPage.heroCover(720f))
    }

    @Test fun theNameIsBigAndGetsSmallerAsItGetsLonger() {
        assertEquals(52f, FullPage.bigTitleSp(10, 490f), 0f)
        val sizes = listOf(10, 24, 40, 60, 90, 140).map { FullPage.bigTitleSp(it, 490f) }
        assertEquals(sizes.sortedDescending(), sizes)
        assertTrue("$sizes", sizes.last() >= 26f)
        for (fs in listOf(1f, 1.3f, 1.5f, 2f)) assertTrue("$fs", FullPage.bigTitleSp(10, 370f, fs) * fs <= 68f || FullPage.bigTitleSp(10, 370f, fs) == 26f)
        assertTrue("bigger than the compact one", FullPage.bigTitleSp(30, 490f) > FullPage.heroTitleSp(true))
    }

    @Test fun onlyAlbumsAndListsHaveCoversAcross() {
        assertEquals(listOf("a"), bandCovers(DetailKind.ALBUM, "a", emptyList(), false))
        assertEquals(emptyList<String>(), bandCovers(DetailKind.ARTIST, "a", emptyList(), false))
        assertEquals("Liked songs has the page of a playlist (4y7)", listOf("a"), bandCovers(DetailKind.FAVORITES, "a", emptyList(), true))
        assertEquals(listOf("a"), bandCovers(DetailKind.USER, "a", emptyList(), true))
        assertEquals(emptyList<String>(), bandCovers(DetailKind.USER, "a", emptyList(), false))
    }
}
