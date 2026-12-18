package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Queue item 0z, option C (owner, 13 Dec): the big-cover page with a sticky bar, and its one button set. */
class FullPageTest {
    private val widths = listOf(320f, 360f, 411f)

    @Test fun theOneButtonSetIsFourShapes() {
        assertEquals(132f, FullPage.PLAY_W); assertEquals(48f, FullPage.PLAY_H)
        assertEquals(48f, FullPage.ROUND)
        assertEquals(32f, FullPage.CHIP_H)
        assertEquals(24f, FullPage.ROW_ICON); assertEquals(48f, FullPage.ROW_TAP)
        // every tap area is at least the 48 dp touch size; a chip's 32 dp look is padded out to it
        assertTrue(FullPage.SET.values.all { it.tap >= 48f })
        assertEquals(listOf("play", "round", "chip", "row"), FullPage.SET.keys.toList())
    }

    @Test fun playAndAtLeastTwoRoundButtonsFitOneRowAtEveryWidth() {
        for (w in widths) {
            val n = FullPage.rounds(w)
            assertTrue("$w: $n", n >= 2)
            assertTrue("$w: $n overflows", FullPage.SIDE * 2 + FullPage.PLAY_W + n * (FullPage.GAP + FullPage.ROUND) <= w)
        }
        assertEquals(2, FullPage.rounds(320f)); assertEquals(3, FullPage.rounds(360f)); assertEquals(4, FullPage.rounds(411f))
    }

    @Test fun whatDoesNotFitGoesToTheMoreMenuInOrder() {
        val (row, more) = FullPage.split(listOf("Shuffle", "Download", "Edit", "Share"), 320f)
        assertEquals(listOf("Shuffle", "Download"), row); assertEquals(listOf("Edit", "Share"), more)
        val (row2, more2) = FullPage.split(listOf("Shuffle", "Download", "Share"), 411f)
        assertEquals(3, row2.size); assertTrue(more2.isEmpty())
    }

    @Test fun theCoverIsSquareUnlessThePhoneIsShort() {
        assertEquals(390f, FullPage.coverHeight(390f, 780f))
        assertEquals(320f, FullPage.coverHeight(320f, 640f))
        // a short window keeps the title and Play on the first screen
        assertTrue(FullPage.coverHeight(360f, 520f) < 360f)
        assertTrue(FullPage.coverHeight(360f, 300f) >= FullPage.MIN_COVER)
    }

    @Test fun theBarComesInOnceTheCoverIsUnderIt() {
        val cover = 390f
        assertFalse(FullPage.barShown(0, 0f, cover))
        assertFalse(FullPage.barShown(0, cover - FullPage.BAR_H - 1f, cover))
        assertTrue(FullPage.barShown(0, cover - FullPage.BAR_H, cover))
        // the header scrolled right away
        assertTrue(FullPage.barShown(1, 0f, cover))
    }

    @Test fun theCoverDriftsAndFadesOnlyWithMotionOn() {
        val still = FullPage.coverMotion(0f, 390f, motion = true)
        assertEquals(0f, still.shift); assertEquals(1f, still.scale); assertEquals(1f, still.alpha)
        val half = FullPage.coverMotion(195f, 390f, motion = true)
        assertTrue(half.shift > 0f && half.shift < 195f); assertTrue(half.scale > 1f); assertTrue(half.alpha < 1f && half.alpha > 0f)
        val gone = FullPage.coverMotion(2000f, 390f, motion = true)
        assertEquals(1.12f, gone.scale, .001f); assertEquals(.4f, gone.alpha, .001f)
        // reduce motion: the cover just scrolls with the page
        val off = FullPage.coverMotion(195f, 390f, motion = false)
        assertEquals(0f, off.shift); assertEquals(1f, off.scale); assertEquals(1f, off.alpha)
    }

    @Test fun aSongRowDropsItsTimeBeforeItsNameGetsSqueezed() {
        assertTrue(FullPage.rowTime(411f, 1f))
        assertFalse(FullPage.rowTime(411f, 1.3f))
        assertFalse(FullPage.rowTime(360f, 1f))
        assertFalse(FullPage.rowTime(320f, 1f))
    }

    @Test fun theStatTilesBecomeOneLine() {
        assertEquals("18 songs · 1 h 9 min · 6 artists · 4 Hi-Res", FullPage.statsLine(18, 69 * 60_000L, 6, 4))
        assertEquals("1 song · 3 min · 1 artist", FullPage.statsLine(1, 3 * 60_000L + 20_000L, 1, 0))
    }

    @Test fun theBarKeepsItsMiniCoverOnlyWhenTheTitleStillHasRoom() {
        assertFalse(FullPage.barMini(320f, 1f))
        assertTrue(FullPage.barMini(360f, 1f))
        assertTrue(FullPage.barMini(411f, 1.3f))
        assertFalse(FullPage.barMini(360f, 1.3f))
    }

    // the page buttons as on the web (owner, 15 Dec, 1j7): Play, then Shuffle, Radio, Download and More as squares with their word under, one row,
    // the squares a little smaller on a small phone so Play keeps room for its word
    @Test fun page_row_fits_play_and_four_squares_at_every_width() {
        for (w in listOf(320f, 360f, 390f, 411f, 600f)) {
            val r = FullPage.pageRow(w)
            assertTrue("play $w", r.play >= 84f)
            assertEquals(minOf(w, 552f), 2 * FullPage.SIDE + r.play + 4 * (r.square + FullPage.PAGE_GAP), .01f)
        }
        assertEquals(44f, FullPage.pageRow(320f).square, 0f); assertEquals(50f, FullPage.pageRow(390f).square, 0f)
    }

    // the fourth square was empty after More: Share takes it (owner, 18 Dec, 2e4: "the space next to it another button maybe share")
    @Test fun the_row_is_shuffle_radio_share_then_more() = assertEquals(setOf("Shuffle", "Radio", "Share"), FullPage.ROW_ACTIONS)
}
