package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** 4l1: the hearts of a list are looked up, not worked out again per row; the answers are [FavoriteMatch]'s. */
class LikeIndexTest {
    private val likes = linkedSetOf("/a", "/b", "/c", "/nameless")
    private val meta = hashMapOf("/a" to ("One" to "X"), "/b" to ("Two" to "Y"), "/c" to ("One" to "X"), "/nameless" to ("" to ""))

    @Test fun it_answers_as_the_plain_match_does() {
        val ix = LikeIndex()
        for ((p, k) in listOf("/a" to "", "/c" to matchKey("One", "X"), "/z" to matchKey("One", "X"), "/z" to matchKey("Two", "Y"), "/z" to matchKey("Three", "Y"), "/z" to "", "/z" to matchKey("", "")))
            assertEquals("$p $k", FavoriteMatch.storedFor(p, k, likes, meta), ix.storedFor(p, k, likes, meta))
    }

    @Test fun more_rows_work_out_no_more_keys() {
        var made = 0; val ix = LikeIndex { t, a -> made++; matchKey(t, a) }
        repeat(500) { ix.storedFor("/row$it", matchKey("Row $it", "Z"), likes, meta) }
        assertEquals(3, made)
        likes.remove("/a"); ix.changed(); assertEquals("/c", ix.storedFor("/z", matchKey("One", "X"), likes, meta)); assertEquals("known keys are kept", 3, made)
    }

    @Test fun a_name_that_comes_later_counts() {
        val ix = LikeIndex(); val l = setOf("/new"); val m = HashMap<String, Pair<String, String>>()
        assertNull(ix.storedFor("/z", matchKey("Late", "X"), l, m)); m["/new"] = "Late" to "X"
        assertEquals("/new", ix.storedFor("/z", matchKey("Late", "X"), l, m))
    }

    private fun song(path: String) = Track(path = path, title = "Song", artist = "Art", album = "Al", albumArtist = "Art", genre = "", trackNo = 1, discNo = 1,
        durationMs = 1000, year = 0, isMusic = true, artKey = null, mtime = 0, size = 0, source = TrackSource.JELLYFIN)

    /** A playlist's page is worked out again when a list changes, not at every song that starts. */
    @Test fun a_song_that_starts_is_no_change_of_the_lists() {
        val ud = UserData(kotlin.io.path.createTempDirectory("lists").toFile()); val lists = ud.listsRev; val rev = ud.rev
        ud.recordPlay("/a"); ud.recordHeard("k", 100.0, 200.0); assertEquals(lists, ud.listsRev); assertEquals(rev + 2, ud.rev)
        val id = ud.createPlaylist("Pop").id; assertEquals(lists + 1, ud.listsRev)
        ud.addToPlaylist(id, "/a"); ud.toggleFavorite("/a"); assertEquals(lists + 3, ud.listsRev)
    }

    @Test fun a_heart_on_one_copy_shows_on_the_other_at_once() {
        val ud = UserData(kotlin.io.path.createTempDirectory("likes").toFile()); val here = song("/here"); val there = song("/there")
        val shown = ud.favState(there); assertFalse(shown.value)
        ud.toggleFavorite(here); assertTrue(shown.value); assertTrue(ud.isFavorite(there))
        ud.toggleFavorite(there); assertFalse(shown.value); assertFalse(ud.isFavorite(here))
        ud.toggleFavorite(here); ud.clearFavorites(); assertFalse(ud.isFavorite(there))
        ud.restoreFavorites(listOf("/here")); assertTrue(ud.isFavorite(there))
        ud.clearPersonal(); assertFalse(ud.isFavorite(there))
    }
}
