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
