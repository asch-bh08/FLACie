package com.ipodemu.player

import com.ipodemu.library.primaryArtist
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** What Home worked out stays while nothing it was made from changed (5d2): each return to Home worked out everything again and the half circle stood still. */
class HomeKeptTest {
    private val songs = listOf("a", "b")

    @Test fun the_same_visit_again_works_out_nothing() {
        val k = HomeKept("none"); k.put("me", songs, listOf(1, "x"), 1000, "made")
        assertTrue(k.fits("me", songs, listOf(1, "x"), 2000))
        assertEquals("made", k.last("me"))
    }

    @Test fun new_songs_a_new_play_or_ten_minutes_make_it_new() {
        val k = HomeKept("none"); k.put("me", songs, listOf(1), 1000, "made")
        assertFalse("another list of songs, even with the same songs", k.fits("me", ArrayList(songs), listOf(1), 2000))
        assertFalse(k.fits("me", songs, listOf(2), 2000))
        assertFalse(k.fits("me", songs, listOf(1), 1000 + HomeKept.MAX_MS + 1))
        assertEquals("the last one stays in sight meanwhile", "made", k.last("me"))
    }

    @Test fun another_account_never_sees_it() {
        val k = HomeKept("none"); k.put("me", songs, listOf(1), 1000, "made")
        assertFalse(k.fits("you", songs, listOf(1), 2000)); assertFalse(k.any("you"))
        assertEquals("none", k.last("you"))
    }

    @Test fun a_lead_artist_is_the_same_the_second_time() {
        for (s in listOf("Lady Gaga; Colby O'Donis", "The Black Eyed Peas", "", "Артист feat. Other")) assertEquals(primaryArtist(s), primaryArtist(s))
        assertEquals("lady gaga", primaryArtist("Lady Gaga; Colby O'Donis")); assertEquals("black eyed peas", primaryArtist("The Black Eyed Peas"))
    }
}
