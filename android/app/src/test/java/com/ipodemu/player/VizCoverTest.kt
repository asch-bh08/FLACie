package com.ipodemu.player

import com.ipodemu.App
import com.ipodemu.Prefs
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** 4d6, 4j4: Now Playing's big cover breathes with the music; its switch is the last row under the visualisers, on unless switched off; the choice is kept, and one saved before it was a switch leaves it on. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class VizCoverTest {
    private val prefs get() = (RuntimeEnvironment.getApplication() as App).prefs

    @Test fun onAtFirstAndTheChoiceIsKept() {
        assertTrue(prefs.vizCover)
        try {
            VizCover.set(prefs, false); assertFalse(VizCover.on(prefs))
            assertFalse(Prefs(RuntimeEnvironment.getApplication()).vizCover)   // read afresh, as after a restart
        } finally { VizCover.set(prefs, true) }
    }

    @Test fun aChoiceSavedBeforeTheSwitchLeavesItOn() {
        // car mode keeps the graph it last showed, and that could be the breathing cover while it was one of them: that is not the switch, which stays on
        val kept = prefs.carVisual
        try {
            prefs.carVisual = "breathe"
            assertTrue(Prefs(RuntimeEnvironment.getApplication()).vizCover)
            assertTrue(VizCover.on(prefs))
        } finally { prefs.carVisual = kept }
    }

    @Test fun aGraphHasItsWholeRoom() {
        assertEquals(0, VizCover.top("dust")); assertEquals(0, VizCover.top("aura")); assertEquals(120, VizCover.top("ribbons")); assertEquals(120, VizCover.top("halo"))
    }

    @Test fun theCoverSwellsSoftlyAndDeeperWhereTheSongIsLoud() {
        val all = (0..720).map { VizCover.swell(it / 100f, 1f) }
        assertEquals(0f, VizCover.swell(0f, 1f), 1e-4f); assertEquals(.024f, all.max(), 1e-3f); assertTrue(all.min() >= 0f)
        assertTrue(all.zipWithNext().all { (a, b) -> kotlin.math.abs(a - b) < .0005f })   // no jump
        assertTrue(VizCover.swell(1.8f, 1f) > 2 * VizCover.swell(1.8f, .1f)); assertTrue(VizCover.swell(1.8f, 0f) > .005f)
        // on a 320 dp cover it grows under 4 dp each side: the bars round it stand further off
        assertTrue(320 * all.max() / 2 < NowPlayingFit.gap(false))
    }

    @Test fun aPageSavedOnTheOldBreathingCoverOpensTheWall() {
        assertNull(VizCover.opened("breathe")); assertEquals("ribbons", VizCover.opened("ribbons"))
        assertFalse(infoGraphs(0, 2).any { it.first == "breathe" })
    }

    /** 4j0 (24 Dec): its second line says what it does now, to a screen reader too; no word of "behind". */
    @Test fun theSwitchSaysWhatItDoes() {
        assertEquals("Breathing cover, on. Moves softly with the music", VizCover.says(true))
        assertEquals("Breathing cover, off. Moves softly with the music", VizCover.says(false))
        assertFalse(VizCover.LINE.contains("behind", ignoreCase = true))
    }
}
