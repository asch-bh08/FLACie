package com.ipodemu.player

import com.ipodemu.library.ListeningWeek
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** 4j5 (24 Dec): the phone's greeting stands beside the half circle's top cover, in room no cover takes, at every width. */
class HelloCornerTest {
    @Test fun the_corner_is_free_on_every_phone() {
        for (w in 300..440 step 4) {
            val a = DialLayout.arc(w.toFloat()); val (wide, high) = DialLayout.corner(w.toFloat())
            assertTrue("$w: $wide x $high", wide >= 96f && high >= 32f)
            for (o in listOf(1f, 2f)) {
                val top = a.cy + a.radius * Math.sin(DialLayout.angle(o)).toFloat() - a.cover * DialLayout.scale(o) / 2
                assertTrue("$w: cover $o", top >= high - .01f)
            }
            assertTrue(12f + wide <= a.cx - a.cover * DialLayout.scale(0f) / 2 - 8f)
        }
    }
    @Test fun the_week_in_a_few_words() {
        assertEquals("41 min this week\nmostly Radiohead", ListeningWeek.short(ListeningWeek.words(41, "Radiohead", 3)))
        assertEquals("2 h this week\nmostly Tyler, the Creator", ListeningWeek.short(ListeningWeek.words(120, "Tyler, the Creator", 2)))
        assertEquals("5 min this week", ListeningWeek.short(ListeningWeek.words(5, "Radiohead", 1)))
        assertEquals("Nothing played this week yet", ListeningWeek.short(ListeningWeek.words(0, null, 0)))
    }
}
