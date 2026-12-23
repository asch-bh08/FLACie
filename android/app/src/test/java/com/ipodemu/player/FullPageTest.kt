package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Queue item 0z, option C (owner, 13 Dec): the big-cover page with a sticky bar, and its one button set. */
class FullPageTest {
    @Test fun theOneButtonSetIsFourShapes() {
        assertEquals(60f, FullPage.PLAY); assertTrue(FullPage.disc(FullPage.heroCover(320f)) >= 48f); assertEquals(40f, FullPage.BOX); assertTrue(FullPage.ROUND >= 48f)
        assertEquals(48f, FullPage.ROUND)
        assertEquals(32f, FullPage.CHIP_H)
        assertEquals(24f, FullPage.ROW_ICON); assertEquals(48f, FullPage.ROW_TAP)
        // every tap area is at least the 48 dp touch size; a chip's 32 dp look is padded out to it
        assertTrue(FullPage.SET.values.all { it.tap >= 48f })
        assertEquals(listOf("play", "round", "chip", "row"), FullPage.SET.keys.toList())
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

    @Test fun aListSaysHowManySongsAndHowLong() {
        assertEquals("18 songs · 1 h 9 min", FullPage.statsLine(18, 69 * 60_000L))
        assertEquals("1 song · 3 min", FullPage.statsLine(1, 3 * 60_000L + 20_000L))
    }

    @Test fun theBarKeepsItsMiniCoverOnlyWhenTheTitleStillHasRoom() {
        assertFalse(FullPage.barMini(320f, 1f))
        assertTrue(FullPage.barMini(360f, 1f))
        assertTrue(FullPage.barMini(411f, 1.3f))
        assertFalse(FullPage.barMini(360f, 1.3f))
    }

    // the fourth square was empty after More: Share takes it (owner, 18 Dec, 2e4: "…")
    @Test fun the_row_is_shuffle_radio_share_then_more() = assertEquals(setOf("Shuffle", "Radio", "Share"), FullPage.ROW_ACTIONS)
}
