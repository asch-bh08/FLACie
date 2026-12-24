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

/** 4d6: the breathing cover is a switch over the visualisers, on unless switched off; the choice is kept, and one saved before it was a switch leaves it on. */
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
            assertTrue(VizCover.behind("ribbons", VizCover.on(prefs)))
        } finally { prefs.carVisual = kept }
    }

    @Test fun behindEveryOtherOneButTheTwoThatCannotHaveIt() {
        val all = infoGraphs(0, 2).map { it.first }
        assertEquals(setOf("halo", "rate"), all.filterNot { VizCover.behind(it, true) }.toSet())
        assertTrue(all.none { VizCover.behind(it, false) })
    }

    @Test fun theCoverBeginsUnderTheNameWithEveryGraph() {
        for (m in infoGraphs(0, 2).map { it.first }.filter { VizCover.behind(it, true) }) assertEquals(m, 120, VizCover.top(m, true))
        assertEquals(0, VizCover.top("dust", false)); assertEquals(120, VizCover.top("ribbons", false))   // without it Dust fills the whole height as before
    }

    @Test fun theCoverAndTheGraphNeverShareRoom() {
        for (beside in listOf(true, false)) for (h in listOf(300f, 460f, 700f)) { val (c, g) = VizCover.shares(beside, h); assertTrue(c + g < 1f); assertTrue(c > .3f && g > .5f) }
        assertTrue(VizCover.shares(false, 372f).second * 372f >= .35f * 640f)   // a 360x640 phone's full screen: the graph has at least a third of it
        assertFalse(VizCover.beside(390f, 420f)); assertTrue(VizCover.beside(800f, 300f))
    }

    @Test fun aPageSavedOnTheOldBreathingCoverOpensTheWall() {
        assertNull(VizCover.opened("breathe")); assertEquals("ribbons", VizCover.opened("ribbons"))
        assertFalse(infoGraphs(0, 2).any { it.first == "breathe" })
    }
}
