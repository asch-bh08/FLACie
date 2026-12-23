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

    @Test fun behindEveryOtherOneButTheTwoThatCannotHaveIt() {
        val all = infoGraphs(0, 2).map { it.first }
        assertEquals(setOf("halo", "rate"), all.filterNot { VizCover.behind(it, true) }.toSet())
        assertTrue(all.none { VizCover.behind(it, false) })
    }

    @Test fun theCoverAndTheGraphNeverShareRoom() {
        for (beside in listOf(true, false)) { val (c, g) = VizCover.shares(beside); assertTrue(c + g < 1f); assertTrue(c > .3f && g > .5f) }
        assertFalse(VizCover.beside(390f, 420f)); assertTrue(VizCover.beside(800f, 300f))
    }

    @Test fun aPageSavedOnTheOldBreathingCoverOpensTheWall() {
        assertNull(VizCover.opened("breathe")); assertEquals("ribbons", VizCover.opened("ribbons"))
        assertFalse(infoGraphs(0, 2).any { it.first == "breathe" })
    }
}
