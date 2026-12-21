package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Owner, 21 Dec (3n0): lyrics showed "…" as words (the web's LyricsTagTests). */
class LyricsTagTest {
    @Test fun endTagsAndWordTimingsAreNotWords() {
        val l = LyricsProvider.parse("[02:37.10][end:02:39.046] (I can't <02:37.50>forget you, get you now)\n[02:40.00][end:02:40.289]", "lrclib")!!
        assertEquals("(I can't forget you, get you now)", l.lines.first { it.text.isNotEmpty() }.text)
        assertTrue(l.lines.none { "end:" in it.text || "<" in it.text })
    }
}
