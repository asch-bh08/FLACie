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

    @Test fun `a part the DJ is asked for is where the page puts it`() {
        // the song, the head of Up next, 8 songs, "Show all", then the six parts
        val items = 1 + 1 + 8 + 1 + 6
        assertEquals(1, NpView.place("queue", items, two = false)); assertEquals(0, NpView.place("queue", items - 1, two = true))
        assertEquals(11, NpView.place("lyrics", items, two = false)); assertEquals(12, NpView.place("viz", items, two = false)); assertEquals(15, NpView.place("info", items, two = false))
        assertEquals(null, NpView.place("eq", items, two = false))
    }
}
