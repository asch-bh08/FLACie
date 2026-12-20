package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Owner, 20 Dec, 3g4: the same song showed the Kryptonite cover in Now Playing and the Nextlevelism one on its Lyrics page. The phone keeps a row
 *  size and a Now Playing size of each cover; when the server sends one size a new picture (the song's file swapped for another album's copy), the
 *  other size must be fetched again too, never left showing the old album. */
class CoverSizesAgreeTest {
    @Test fun the_other_size_of_a_cover() {
        assertEquals("Fjfa", CoverPlan.otherSize("jfa"))
        assertEquals("jfa", CoverPlan.otherSize("Fjfa"))
    }

    @Test fun a_new_picture_for_the_big_size_sends_the_row_size_back_to_the_server() {
        val idx = CoverIndex().apply { saved("jfa", "t1", "e1"); saved("Fjfa", "t1", "e1") }
        // the row size's saved file is thrown away (ArtCache deletes it), so the next draw asks the server again
        assertEquals("jfa", CoverPlan.newPicture(idx, "Fjfa"))
        assertTrue(idx.needsFetch("jfa", fileExists = false))
    }

    @Test fun a_new_picture_for_the_row_size_sends_the_big_size_back_too() {
        val idx = CoverIndex().apply { saved("jfa", "t1", "e1"); saved("Fjfa", "t1", "e1") }
        assertEquals("Fjfa", CoverPlan.newPicture(idx, "jfa"))
        assertTrue(idx.needsFetch("Fjfa", fileExists = false))
    }
}
