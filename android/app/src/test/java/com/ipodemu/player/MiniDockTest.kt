package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Test

class MiniDockTest {
    @Test fun barUnlessClosedOrCoverOnly() {
        assertEquals(false, MiniDock.docked(tucked = false, coverOnly = false))
        assertEquals(true, MiniDock.docked(tucked = true, coverOnly = false))
        assertEquals(true, MiniDock.docked(tucked = false, coverOnly = true))
    }

    @Test fun sidewaysSkipsUpBringsTheBarBack() {
        assertEquals(MiniDock.Fling.NEXT, MiniDock.fling(-50f, 5f))
        assertEquals(MiniDock.Fling.PREVIOUS, MiniDock.fling(50f, -5f))
        assertEquals(MiniDock.Fling.BAR, MiniDock.fling(4f, -40f))
        assertEquals(MiniDock.Fling.NONE, MiniDock.fling(10f, -10f))
        // a diagonal goes to whichever way it went most
        assertEquals(MiniDock.Fling.BAR, MiniDock.fling(-38f, -45f))
    }
}

class DockedTabsTest {
    @org.junit.Test fun devicesMovesToTheMenuWhileTheCoverIsInTheTabs() {
        org.junit.Assert.assertEquals(4, tabsFor(guest = false, docked = true).size)
        org.junit.Assert.assertFalse(Tab.DEVICES in tabsFor(guest = false, docked = true))
        org.junit.Assert.assertTrue(Tab.DEVICES in tabsFor(guest = false))
        org.junit.Assert.assertTrue(AccountPick.DEVICES in accountPicks(admin = false, signedIn = true, devices = true))
        org.junit.Assert.assertFalse(AccountPick.DEVICES in accountPicks(admin = false, signedIn = true))
    }
}

class ChipFitTest {
    @org.junit.Test fun besideTheSearchBoxBothShrinkTheSearchFaster() {
        org.junit.Assert.assertEquals(140f, ChipFit.chipWidth(380f, null), .01f)
        val w300 = ChipFit.chipWidth(300f, null)
        org.junit.Assert.assertTrue(w300 < 140f && w300 > 120f)   // the search box gave up three times as much
        org.junit.Assert.assertEquals(ChipFit.MIN, ChipFit.chipWidth(60f, null), .01f)
    }
    @org.junit.Test fun aTitleKeepsItsRoomTheChipHasTheRest() {
        org.junit.Assert.assertEquals(140f, ChipFit.chipWidth(400f, 120f), .01f)
        org.junit.Assert.assertEquals(92f, ChipFit.chipWidth(300f, 200f), .01f)
        // a long title: the chip is just its cover, never less
        org.junit.Assert.assertEquals(ChipFit.MIN, ChipFit.chipWidth(300f, 290f), .01f)
        org.junit.Assert.assertTrue(ChipFit.chipWidth(300f, 200f) >= ChipFit.WORDS)
    }

    // owner, 16 Dec: "Only tap the chip to open the nowplayong nice animation , then pull it down to move it back to a now playing bar"
    @Test fun the_tucked_bar_is_out_again_while_Now_Playing_is_pulled_down() {
        org.junit.Assert.assertTrue(MiniDock.barShows(tucked = true, coverOnly = false, pulling = true))
        org.junit.Assert.assertFalse(MiniDock.barShows(tucked = true, coverOnly = false, pulling = false))
        org.junit.Assert.assertTrue(MiniDock.barShows(tucked = false, coverOnly = false, pulling = false))
        // "Player at the top" is on: there is no bar, the player goes back into the chip
        org.junit.Assert.assertFalse(MiniDock.barShows(tucked = true, coverOnly = true, pulling = true))
    }
}
