package com.ipodemu.library

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** 4u8: the rules by which an account's hearts in Jellyfin and its liked songs are one thing, as on the web (HeartSyncTests.cs). */
class HeartSyncTest {
    private fun id(n: Int) = n.toString(16).padStart(32, '0')
    private fun like(n: Int, w: Long) = FavoriteSync.Fav("http://jf.test/Audio/${id(n)}/stream?static=true", "Song $n", "Artist", w)
    private fun heart(n: Int) = HeartSync.Heart(id(n), "http://jf.test/Audio/${id(n)}/stream?static=true", "Song $n", "Artist")
    private fun agreed(at: Long, vararg n: Int) = HeartSync.Agreed(at, n.map { id(it) }.toSet(), emptySet())
    private fun plan(likes: List<FavoriteSync.Fav>, gone: List<FavoriteSync.Fav>, was: HeartSync.Agreed?, hearts: List<HeartSync.Heart>, unhearted: List<HeartSync.Heart> = emptyList()) =
        HeartSync.plan(likes, gone, was, hearts, unhearted, 1000) { f -> Regex("/Audio/(\\w+)/").find(f.p)?.groupValues?.get(1) }

    @Test fun the_first_time_only_joins() {
        val p = plan(listOf(like(1, 5)), listOf(like(2, 50)), null, listOf(heart(2), heart(3)))
        assertEquals(listOf(id(1)), p.put); assertTrue(p.take.isEmpty()); assertTrue(p.gone.isEmpty())
        // (un-liked here once, but when its heart was given is not known: kept, just after the un-like; one never un-liked comes after the dated likes)
        assertEquals(listOf("Song 2" to 51L, "Song 3" to 0L), p.added.map { it.t to it.w })
    }

    @Test fun later_each_side_follows_the_other() {
        val p = plan(listOf(like(1, 5), like(2, 5), like(4, 500)), listOf(like(3, 300)), agreed(100, 1, 2, 3, 6), listOf(heart(2), heart(3), heart(5), heart(6)), listOf(heart(1)))
        assertEquals(listOf("Song 1" to 1000L), p.gone.map { it.t to it.w })
        assertEquals(listOf(id(4)), p.put); assertEquals(listOf(id(3)), p.take)
        assertEquals(listOf("Song 5" to 1000L, "Song 6" to 0L), p.added.map { it.t to it.w })
    }

    @Test fun liked_again_since_beats_a_heart_taken_away() {
        val p = plan(listOf(like(1, 500), like(2, 5)), emptyList(), agreed(100, 1, 2), listOf(heart(2)), listOf(heart(1)))
        assertTrue(p.gone.isEmpty()); assertEquals(listOf(id(1)), p.put)
    }

    @Test fun no_hearts_or_most_gone_at_once_takes_nothing() {
        val likes = (1..4).map { like(it, 5) }; val was = agreed(100, 1, 2, 3, 4)
        val none = plan(likes, emptyList(), was, emptyList())
        assertTrue(none.gone.isEmpty()); assertTrue(none.put.isEmpty()); assertEquals(was.ids, HeartSync.after(none, was, emptyList(), emptyList(), emptyList(), 1000).ids)
        val most = plan(likes, emptyList(), was, listOf(heart(4)), listOf(heart(1), heart(2), heart(3)))
        assertTrue(most.gone.isEmpty()); assertEquals(3, most.put.size)
    }

    @Test fun a_song_jellyfin_no_longer_has_stays_liked() =
        assertTrue(plan(listOf(like(1, 5), like(2, 5)), emptyList(), agreed(100, 1, 2), listOf(heart(2))).gone.isEmpty())

    @Test fun what_another_account_agreed_on_counts_for_nothing() {
        val theirs = HeartSync.toJson("two", agreed(100, 1)); val own = HeartSync.toJson("ONE", agreed(50, 2))
        assertNull(HeartSync.agreedOf(theirs, "one")); assertEquals(setOf(id(2)), HeartSync.agreedOf(own, "one")!!.ids)
        assertEquals(own, HeartSync.later(own, theirs, "one")); assertNull(HeartSync.later(null, theirs, "one")); assertNull(HeartSync.agreedOf(JSONObject(), "one"))
    }
}
