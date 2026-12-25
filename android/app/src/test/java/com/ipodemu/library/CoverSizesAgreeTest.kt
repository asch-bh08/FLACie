package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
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

    /** 22 Dec: the big size is mostly fetched for the first time, so there is no old one to compare; the row size saved earlier is asked about once. */
    @Test fun a_big_size_that_comes_first_has_the_row_size_asked_again_once() {
        val idx = CoverIndex().apply { saved("jfa", "t1", "e1") }
        assertFalse(idx.needsFetch("jfa", fileExists = true))
        idx.askAgain("jfa")
        assertTrue(idx.needsFetch("jfa", fileExists = true)); assertTrue(idx.asking("jfa"))
        assertEquals("the saved copy shows meanwhile", CoverPlan.SHOW_THEN_REFRESH, CoverPlan.forLoad(idx, "jfa", fileExists = true))
        assertEquals("an unchanged one costs a 304", "e1", idx.entry("jfa")?.etag)
        idx.saved("jfa", "t1", "e1")
        assertFalse(idx.needsFetch("jfa", fileExists = true)); assertFalse(idx.asking("jfa"))
    }

    @Test fun a_new_picture_for_the_row_size_sends_the_big_size_back_too() {
        val idx = CoverIndex().apply { saved("jfa", "t1", "e1"); saved("Fjfa", "t1", "e1") }
        assertEquals("Fjfa", CoverPlan.newPicture(idx, "jfa"))
        assertTrue(idx.needsFetch("Fjfa", fileExists = false))
    }

    /** 25 Dec: a picture the server no longer has (404) goes from both sizes, not only the one that was asked for. */
    @Test fun a_picture_the_server_dropped_is_kept_in_neither_size() {
        for (asked in listOf("jfa", "Fjfa")) {
            val idx = CoverIndex().apply { saved("jfa", "t1", "e1"); saved("Fjfa", "t1", "e1") }
            assertEquals(CoverPlan.otherSize(asked), CoverPlan.gone(idx, asked))
            for (key in listOf("jfa", "Fjfa")) {
                assertEquals("$key is not remembered as saved", null, idx.entry(key)?.stored)
                assertFalse("$key is not asked for again on every draw", idx.needsFetch(key, fileExists = false))
            }
        }
    }
}
