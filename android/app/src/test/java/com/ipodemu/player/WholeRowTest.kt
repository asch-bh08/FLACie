package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Test

/** Now Playing's tags at big text (fit check, 21 Dec): "JELLYFIN" was squeezed to "J". A tag that won't fit whole is left out, never cut. */
class WholeRowTest {
    @Test fun theTagsThatFitWholeShowAndTheRestAreLeftOut() {
        assertEquals(2, WholeRow.fitting(listOf(100, 80, 60), gap = 8, max = 190))   // 100 + 8 + 80 = 188
        assertEquals(1, WholeRow.fitting(listOf(160, 80), gap = 8, max = 200))
        assertEquals(3, WholeRow.fitting(listOf(50, 50, 50), gap = 8, max = 300))
        assertEquals(0, WholeRow.fitting(listOf(300), gap = 8, max = 200))
    }
}
