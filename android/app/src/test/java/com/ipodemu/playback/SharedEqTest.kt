package com.ipodemu.playback

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Test

// plan D5 (13 Dec): the phone's EQ is the web's: the same seven presets by the same words (SceneEq.cs + SceneEq.Word), five bands at the same
// frequencies, -12 to +12 dB, and anything else is Custom
class SharedEqTest {
    @Test fun the_presets_are_the_webs() {
        assertEquals(listOf("Flat", "Rock", "Pop", "Jazz", "Classical", "Vocal", "Bass boost"), SharedEq.PRESETS.map { it.first })
        assertArrayEquals(intArrayOf(5, 2, -2, 2, 5), SharedEq.bandsOf("Rock"))
        assertArrayEquals(intArrayOf(8, 3, 0, 0, 0), SharedEq.bandsOf("Bass boost"))
        assertEquals(listOf(100f, 400f, 1000f, 3000f, 8000f), SharedEq.HZ.toList())
    }

    @Test fun a_setting_is_named_by_its_preset_or_custom() {
        assertEquals("Pop", SharedEq.nameOf(intArrayOf(-1, 2, 4, 2, -1)))
        assertEquals("Custom", SharedEq.nameOf(intArrayOf(1, 0, 0, 0, 0)))
        assertEquals("Flat", SharedEq.nameOf(intArrayOf(0, 0, 0, 0, 0)))
    }

    @Test fun bands_are_kept_as_text_and_clamped() {
        assertEquals("5,2,-2,2,5", SharedEq.write(intArrayOf(5, 2, -2, 2, 5)))
        assertArrayEquals(intArrayOf(12, -12, 0, 0, 3), SharedEq.read("40,-99,0,0,3"))
        assertEquals(null, SharedEq.read(""))
        assertEquals(null, SharedEq.read("1,2"))
    }
}
