package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** 4u9 (29 Dec): the Simple view of Now Playing. */
class SimpleNpTest {
    @Test fun `the parts under the song stand in the drawing's order, as on the web`() =
        assertEquals(listOf("Up next", "Lyrics", "Graphs", "Sound", "Play it", "This song", "More"), NpView.PARTS)

    @Test fun `a phone upright is one page, a wide screen puts the rest beside the song`() {
        assertFalse(NpView.columns(360f, 700f))
        assertFalse(NpView.columns(412f, 850f))
        assertFalse(NpView.columns(800f, 1100f))
        assertTrue(NpView.columns(1100f, 700f))
        assertTrue(NpView.columns(851f, 384f))
    }

    @Test fun `Up next is short enough that the parts under it stay near`() = assertTrue(NpView.ROWS in 5..12)
}
