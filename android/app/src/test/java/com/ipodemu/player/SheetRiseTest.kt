package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * A long menu opens at about half the screen, its foot between two rows so none is cut in half, and grows as it is scrolled up (owner, 20 Dec, 3c7:
 * "…"). A short menu takes its own height.
 */
class SheetRiseTest {
    // twelve 56 px rows under a 28 px handle, a 6 px gap under the last whole row
    private val ends = (1..12).map { it * 56f }

    @Test fun aLongMenuOpensAtTheLastWholeRowThatFitsInHalfTheScreen() {
        // half = 400 px: 28 + 6 rows (336) + 6 = 370 fits; seven rows (28 + 392 + 6 = 426) would not
        assertEquals(28f + 6 * 56f + 6f, SheetRise.openingCap(ends, headPx = 28f, gapPx = 6f, halfPx = 400f)!!, 0.01f)
    }

    @Test fun theOpeningHeightNeverGoesPastHalf() {
        val cap = SheetRise.openingCap(ends, 28f, 6f, 1000f)!!
        assert(cap <= 1000f) { "opened at $cap, past half (1000)" }
    }

    @Test fun aShortMenuTakesItsOwnHeight() {
        // three rows in a half of 1000 px: as tall as the three rows, not half the screen
        assertEquals(28f + 3 * 56f + 6f, SheetRise.openingCap(listOf(56f, 112f, 168f), 28f, 6f, 1000f)!!, 0.01f)
    }

    @Test fun noRowsMeasuredYetLeavesTheHeightAsItIs() = assertNull(SheetRise.openingCap(emptyList(), 28f, 6f, 400f))
}
