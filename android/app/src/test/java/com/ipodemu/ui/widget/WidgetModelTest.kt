package com.ipodemu.ui.widget

import com.ipodemu.player.SleeveColours
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The home-screen widget's rules (6 Dec, mockups W1-W7): size to layout, the saved switches, what each layout shows, and its colours. */
class WidgetModelTest {
    // ---- size -> layout ----------------------------------------------------------------------------------------------

    @Test fun mockupSizesGetTheirLayouts() {
        // the mockup's six sizes on a 412 dp phone (DIM in the mockup page)
        assertEquals(WidgetLayout.W1, WidgetSizing.layoutFor(173, 92))
        assertEquals(WidgetLayout.W2, WidgetSizing.layoutFor(173, 196))
        assertEquals(WidgetLayout.W3, WidgetSizing.layoutFor(358, 92))
        assertEquals(WidgetLayout.W4, WidgetSizing.layoutFor(358, 196))
        assertEquals(WidgetLayout.W5, WidgetSizing.layoutFor(358, 300))
        assertEquals(WidgetLayout.W6, WidgetSizing.layoutFor(358, 404))
    }

    @Test fun narrowNeverGetsAWideLayout() {
        assertEquals(WidgetLayout.W2, WidgetSizing.layoutFor(120, 500))
        assertEquals(WidgetLayout.W1, WidgetSizing.layoutFor(40, 40))
    }

    @Test fun shortCellsStepDownRatherThanCutOff() {
        // a phone on its side reports a 2-row widget about 110 tall: the 1-row layout, whole
        assertEquals(WidgetLayout.W3, WidgetSizing.layoutFor(400, 110))
    }

    @Test fun eachLayoutsMinimumChoosesItself() {
        for (l in WidgetLayout.values()) assertEquals(l, WidgetSizing.layoutFor(maxOf(l.minWidthDp, 110), maxOf(l.minHeightDp, 40)))
    }

    // ---- settings ----------------------------------------------------------------------------------------------------

    @Test fun settingsRoundTrip() {
        val s = WidgetSettings(cover = false, title = true, controls = false, listen = true, upNext = false, dj = false,
            colour = WidgetColour.CLEAR, radius = 9, opacity = 35)
        assertEquals(s, WidgetSettings.decode(s.encode()))
        assertEquals(WidgetSettings(), WidgetSettings.decode(WidgetSettings().encode()))
    }

    @Test fun missingOrDamagedSettingsKeepDefaults() {
        assertEquals(WidgetSettings(), WidgetSettings.decode(null))
        assertEquals(WidgetSettings(), WidgetSettings.decode(""))
        assertEquals(WidgetSettings(), WidgetSettings.decode("nonsense;;=;cover=maybe;colour=purple;radius=x"))
        assertEquals(WidgetSettings(dj = false), WidgetSettings.decode("v1;dj=0"))
    }

    @Test fun outOfRangeNumbersAreClamped() {
        val s = WidgetSettings.decode("v1;radius=400;opacity=-5")
        assertEquals(WidgetSettings.MAX_RADIUS, s.radius)
        assertEquals(0, s.opacity)
    }

    // ---- what shows ----------------------------------------------------------------------------------------------------

    private val all = WidgetSettings()

    @Test fun everythingOnMatchesTheMockups() {
        val w1 = WidgetParts.of(WidgetLayout.W1, all)
        assertTrue(w1.cover && w1.play); assertFalse(w1.prevNext || w1.listen || w1.title || w1.dj); assertEquals(0, w1.upNext)
        val w2 = WidgetParts.of(WidgetLayout.W2, all)
        assertTrue(w2.cover && w2.title && w2.play && w2.listen); assertFalse(w2.prevNext || w2.dj)
        val w3 = WidgetParts.of(WidgetLayout.W3, all)
        assertTrue(w3.cover && w3.title && w3.play && w3.prevNext); assertFalse(w3.listen || w3.progress)
        val w4 = WidgetParts.of(WidgetLayout.W4, all)
        assertTrue(w4.progress && w4.listen && w4.dj && w4.djInControls); assertEquals(0, w4.upNext)
        val w5 = WidgetParts.of(WidgetLayout.W5, all)
        assertFalse(w5.djInControls); assertEquals(2, w5.upNext)
        val w6 = WidgetParts.of(WidgetLayout.W6, all)
        assertEquals(4, w6.upNext); assertTrue(w6.coverDp > w5.coverDp)
    }

    @Test fun smallLayoutsFallBackWhenPartsAreOff() {
        // W1 without the cover shows the name; without the controls, the listen button
        val w1 = WidgetParts.of(WidgetLayout.W1, all.copy(cover = false, controls = false))
        assertTrue(w1.title && w1.listen); assertFalse(w1.play)
        // W3 without the controls: the listen button takes their place
        val w3 = WidgetParts.of(WidgetLayout.W3, all.copy(controls = false))
        assertTrue(w3.listen); assertFalse(w3.play || w3.prevNext)
    }

    @Test fun switchesTurnPartsOff() {
        val off = WidgetSettings(cover = false, title = false, controls = false, listen = false, upNext = false, dj = false)
        for (l in WidgetLayout.values()) {
            val p = WidgetParts.of(l, off)
            assertFalse("$l", p.cover || p.title || p.play || p.prevNext || p.progress || p.listen || p.dj || p.djInControls)
            assertEquals(0, p.upNext)
        }
        // the DJ only drops into the controls row when there is a controls row and the listen button holds the corner
        assertFalse(WidgetParts.of(WidgetLayout.W4, all.copy(listen = false)).djInControls)
        assertFalse(WidgetParts.of(WidgetLayout.W4, all.copy(controls = false)).djInControls)
        assertEquals(0, WidgetParts.of(WidgetLayout.W6, all.copy(upNext = false)).upNext)
    }

    // ---- colours -------------------------------------------------------------------------------------------------------

    @Test fun themeIsTheSleevesDefault() {
        val l = WidgetLook.of(WidgetColour.THEME, null, 100)
        assertArrayEquals(WidgetLook.THEME_BG, l.bg)
        assertEquals(SleeveColours.DEFAULT.main, l.accent)
    }

    @Test fun coverColoursComeFromTheCover() {
        val sc = SleeveColours(0xFF33AA55.toInt(), 0xFF224466.toInt(), true, ground = 0xFF101820.toInt())
        val l = WidgetLook.of(WidgetColour.COVER, sc, 100)
        assertEquals(sc.second, l.bg[0]); assertEquals(sc.ground, l.bg[1]); assertEquals(sc.main, l.accent)
        // no cover yet: the theme's colours rather than a blank
        assertArrayEquals(WidgetLook.THEME_BG, WidgetLook.of(WidgetColour.COVER, null, 100).bg)
    }

    @Test fun opacityScalesTheBackgroundOnly() {
        val l = WidgetLook.of(WidgetColour.THEME, null, 0)
        assertTrue(l.bg.all { it ushr 24 == 0 })
        assertEquals(WidgetLook.INK, l.ink)
        assertEquals(0x80, WidgetLook.withOpacity(0xFF000000.toInt(), 50) ushr 24)
        assertTrue(WidgetLook.of(WidgetColour.CLEAR, null, 100).bg.all { it == WidgetLook.CLEAR_SCRIM })
    }

    @Test fun coverCornerFollowsTheWidgetsButStaysSmall() {
        assertEquals(6, WidgetLook.coverRadiusDp(4))
        assertEquals(14, WidgetLook.coverRadiusDp(24))
        assertEquals(14, WidgetLook.coverRadiusDp(40))
    }
}
