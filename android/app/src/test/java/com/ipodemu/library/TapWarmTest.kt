package com.ipodemu.library

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class TapWarmTest {
    private val seen = listOf("a", "b", "c", "d", "e")

    @Test fun theTopRowsOnScreenAreWarmed() {
        assertTrue(TapWarm.wanted("a", seen, pressed = false))
        assertTrue(TapWarm.wanted("c", seen, pressed = false))
    }

    // kept cheap: a few rows at most, not every row on screen
    @Test fun rowsFurtherDownAndRowsOffScreenAreNot() {
        assertFalse(TapWarm.wanted("d", seen, pressed = false))
        assertFalse(TapWarm.wanted("z", seen, pressed = false))
    }

    @Test fun aRowAFingerWentDownOnIsWarmedWherever() {
        assertTrue(TapWarm.wanted("e", seen, pressed = true))
        assertTrue(TapWarm.wanted("z", emptyList(), pressed = true))
    }
}
