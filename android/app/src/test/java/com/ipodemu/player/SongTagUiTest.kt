package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Test

/** 4u6: where a row's one label goes, so the song's name keeps its room. */
class SongTagUiTest {
    @Test fun on_a_phone_it_stands_at_the_right_and_the_time_steps_aside() {
        assertEquals(listOf(false, false), listOf(TagRoom.under(390, 1f), TagRoom.time(390, 1f, label = true)))
        assertEquals(true, TagRoom.time(390, 1f, label = false)); assertEquals(true, TagRoom.time(840, 1f, label = true))
    }
    @Test fun a_very_narrow_row_or_big_text_has_it_before_the_artist() {
        for ((w, f) in listOf(320 to 1f, 390 to 1.3f)) { assertEquals(true, TagRoom.under(w, f)); assertEquals(true, TagRoom.time(w, f, label = true)) }
    }
}
