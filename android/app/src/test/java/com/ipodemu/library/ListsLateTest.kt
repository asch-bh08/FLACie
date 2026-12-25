package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test

/** The words that nobody sees a change yet belong to the playlist that did not go, not to every sheet (25 Dec, 1y5). */
class ListsLateTest {
    private fun list(id: String, mtime: Long, pub: Boolean = false) = ListsLate.Tried(id, ListsLate.stamp(id, listOf("a"), pub, emptyList()), mtime)

    @Test fun only_the_changed_list_that_failed_is_late() {
        val carried = mutableMapOf<String, String>()
        assertEquals(emptySet<String>(), ListsLate.after(listOf(list("own", 1), list("trip", 1)), emptySet(), carried, emptySet(), 0))
        // the server goes away, Trip is made public: both requests fail, only Trip was changed
        val now = listOf(list("own", 1), list("trip", 9, pub = true))
        assertEquals(setOf("trip"), ListsLate.after(now, setOf("own", "trip"), carried, emptySet(), 5))
        // and it stays said on the next failed try, until it has gone
        assertEquals(setOf("trip"), ListsLate.after(now, setOf("own", "trip"), carried, setOf("trip"), 5))
        assertEquals(emptySet<String>(), ListsLate.after(now, emptySet(), carried, setOf("trip"), 5))
    }

    @Test fun another_list_or_the_profile_failing_says_nothing_of_this_one() {
        assertEquals(setOf("trip"), ListsLate.after(listOf(list("own", 9), list("trip", 9)), setOf("trip"), mutableMapOf(), emptySet(), 0))
        assertEquals(emptySet<String>(), ListsLate.after(listOf(list("own", 9)), emptySet(), mutableMapOf(), emptySet(), 0))
    }

    @Test fun after_a_restart_what_changed_since_the_last_sync_or_was_late_already() {
        val lists = listOf(list("old", 1), list("new", 9), list("waiting", 1))
        assertEquals(setOf("new", "waiting"), ListsLate.after(lists, setOf("old", "new", "waiting"), mutableMapOf(), setOf("waiting"), 5))
    }

    @Test fun the_stamp_is_what_Jellyfin_would_get() {
        assertEquals(ListsLate.stamp("n", listOf("a"), true, listOf("x", "y")), ListsLate.stamp("n", listOf("a"), true, listOf("y", "x")))
        assertNotEquals(ListsLate.stamp("n", listOf("a"), true, emptyList()), ListsLate.stamp("n", listOf("a"), false, emptyList()))
    }

    @Test fun nobody_is_said_to_see_it_without_a_sign_in() {
        assertEquals("Everyone on this server can see it", ListsLate.publicWords(true, signedIn = true, notYet = false))
        assertEquals("For everyone on this server, once you sign in to Jellyfin", ListsLate.publicWords(true, signedIn = false, notYet = false))
        assertEquals("For everyone on this server, once Jellyfin has taken it", ListsLate.publicWords(true, signedIn = true, notYet = true))
        assertEquals("Only you, and the people below", ListsLate.publicWords(false, signedIn = false, notYet = false))
    }
}
