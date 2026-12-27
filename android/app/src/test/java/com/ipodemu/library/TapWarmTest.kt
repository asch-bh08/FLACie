package com.ipodemu.library

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class TapWarmTest {
    private val seen = listOf("a", "b", "c", "d", "e")

    @Test fun theRowsOnTheScreenAreWarmed() { for (k in seen) assertTrue(k, TapWarm.wanted(k, seen, pressed = false, paid = false)) }

    // kept cheap: a screen's rows at most
    @Test fun rowsOffTheScreenAreNot() {
        assertFalse(TapWarm.wanted("z", seen, pressed = false, paid = false))
        assertFalse(TapWarm.wanted("r40", (0..60).map { "r$it" }, pressed = false, paid = false))
    }

    // (4r7) on mobile data only the link is found ahead: no part of a song nobody asked for
    @Test fun nothingIsWarmedOnALineThatIsPaidFor() {
        assertFalse(TapWarm.wanted("a", seen, pressed = false, paid = true))
        assertFalse(TapWarm.wanted("a", seen, pressed = true, paid = true))
    }

    @Test fun aRowAFingerWentDownOnIsWarmedWherever() {
        assertTrue(TapWarm.wanted("e", seen, pressed = true, paid = false))
        assertTrue(TapWarm.wanted("z", emptyList(), pressed = true, paid = false))
    }
}
