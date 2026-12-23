package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The breathing cover as a switch (4d6): behind every picture of the sound while it is on, and a page kept from before opens sensibly. */
class VizCoverTest {
    @Test fun behindEveryGraphButTheOnesWithTheCoverOrNoPicture() {
        val without = infoGraphs(320, 2).map { it.first }.filterNot { VizCover.behind(it, true) }
        assertEquals(listOf("halo", "rate"), without)
        assertTrue(infoGraphs(320, 2).none { VizCover.behind(it.first, false) })
        assertFalse(VizCover.behind("breathe", true))   // car mode's own: never the cover behind the cover
    }

    @Test fun aPageLeftOnTheBreathingCoverOpensOnTheWall() {
        assertNull(VizPick("breathe", true).graph); assertNull(VizPick(null, true).graph); assertEquals("dust", VizPick("dust", true).graph)
    }
}
