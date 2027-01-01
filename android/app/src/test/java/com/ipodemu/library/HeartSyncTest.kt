package com.ipodemu.library

import com.ipodemu.library.HeartSync.Both
import com.ipodemu.library.HeartSync.Heart
import com.ipodemu.library.HeartSync.Like
import com.ipodemu.library.HeartSync.Met
import com.ipodemu.library.HeartSync.State
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Likes and Jellyfin's hearts, by the web's rules (4u8; HeartSyncTests.cs holds the same). */
class HeartSyncTest {
    private val now = HeartSync.MIXED_UNTIL + 1_000_000
    private fun t(n: Long) = HeartSync.MIXED_UNTIL + n
    private fun h(k: String, id: String = "id$k") = Heart(id, k)
    private fun met(vararg on: Pair<String, Long>) = Met(1, on.associate { (k, w) -> k to Both("id$k", w) })
    private val bare = State(heart = false, played = false)

    private fun run(likes: List<Like>, hearts: List<Heart>, was: Met? = null, gone: Map<String, Long> = emptyMap(), lib: (String) -> List<String> = { listOf("id$it") }, said: (String) -> State? = { bare }, pending: Boolean = false): HeartSync.Plan {
        val asked = HeartSync.ask(likes, was, hearts, lib).toSet()
        return HeartSync.decide(likes, gone, was, hearts, lib, { if (it in asked) said(it) else null }, pending, now)
    }
    private fun nothing(p: HeartSync.Plan) { assertTrue(p.like.isEmpty()); assertTrue(p.unlike.isEmpty()); assertTrue(p.heartOn.isEmpty()); assertTrue(p.heartOff.isEmpty()) }

    @Test fun the_first_time_the_two_lists_are_joined_and_nothing_goes() {
        val p = run(listOf(Like("a", t(5)), Like("b", t(6))), listOf(h("b"), h("c"), h("d")), gone = mapOf("d" to t(9)))
        assertEquals(listOf("ida"), p.heartOn.map { it.second })
        assertEquals(listOf("c" to 0L, "d" to t(9) + 1), p.like.map { it.first.key to it.second })
        assertTrue(p.unlike.isEmpty()); assertTrue(p.heartOff.isEmpty()); assertEquals(setOf("b", "c", "d"), p.on.keys)
    }

    @Test fun adding_goes_both_ways_and_a_new_heart_is_of_now() {
        val p = run(listOf(Like("a", t(5)), Like("new", t(8))), listOf(h("a"), h("heart")), met("a" to t(5)))
        assertEquals("idnew", p.heartOn.single().second); assertEquals("heart" to now, p.like.single().let { it.first.key to it.second })
    }

    @Test fun taking_away_goes_both_ways_for_songs_that_were_on_both() {
        var p = run(listOf(Like("a", t(1)), Like("b", t(2))), listOf(h("a"), h("c")), met("a" to t(1), "b" to t(2), "c" to t(3)), mapOf("c" to t(9)))
        assertEquals("b", p.unlike.single().key); assertEquals(listOf("idc"), p.heartOff.single().ids); assertEquals(setOf("a"), p.on.keys)
        p = run(listOf(Like("a", t(1)), Like("b", t(8))), listOf(h("a")), met("a" to t(1), "b" to t(2)))
        assertTrue(p.unlike.isEmpty()); assertEquals("idb", p.heartOn.single().second)
        p = run(emptyList(), listOf(h("c")), met("c" to t(3)), mapOf("c" to t(2)))
        assertTrue(p.heartOff.isEmpty()); assertEquals("c", p.like.single().first.key)
    }

    @Test fun an_answer_in_doubt_takes_nothing_away() {
        val likes = List(40) { Like("s$it", t(1)) }; val was = met(*likes.map { it.key to it.w }.toTypedArray())
        var p = run(likes, emptyList(), was); nothing(p); assertTrue(p.doubt); assertEquals(40, p.on.size)
        p = run(likes, likes.take(5).map { h(it.key) }, was); nothing(p); assertEquals(40, p.on.size)
        val most = likes.drop(1).map { h(it.key) }
        p = run(likes, most, was, said = { null }); nothing(p); assertEquals(40, p.on.size)
        p = run(likes, most, was, said = { State(heart = true, played = false) }); nothing(p); assertEquals(40, p.on.size)
        assertEquals("s0", run(likes, most, was).unlike.single().key)
    }

    @Test fun a_song_swapped_for_another_file_keeps_its_like_and_the_new_file_gets_the_heart() {
        var p = run(listOf(Like("a", t(1)), Like("b", t(1))), listOf(h("b")), met("a" to t(1), "b" to t(1)), lib = { if (it == "a") listOf("better") else listOf("id$it") }, said = { if (it == "better") bare else null })
        assertTrue(p.unlike.isEmpty()); assertEquals("better", p.heartOn.single().second)
        p = run(listOf(Like("a (live)", t(1), "ida")), listOf(h("a (live)", "ida")), met("a" to t(1)), lib = { listOf("ida") })
        nothing(p); assertEquals(setOf("a (live)"), p.on.keys)
    }

    @Test fun a_song_that_is_not_in_Jellyfin_stays_a_like_here() {
        val p = run(listOf(Like("cd", t(1)), Like("a", t(1))), listOf(h("a")), met("a" to t(1), "cd" to t(1)), lib = { if (it == "cd") emptyList() else listOf("id$it") }, said = { null })
        nothing(p); assertEquals(setOf("a"), p.on.keys)
    }

    @Test fun likes_that_may_be_another_accounts_wait_for_the_clean_up() {
        val likes = listOf(Like("copied", 5), Like("played", 6), Like("since", t(1)), Like("hearted", 7)); val said = { id: String -> State(false, id == "idplayed") }
        val p = run(likes, listOf(h("hearted")), said = said, pending = true)
        assertEquals(listOf("idplayed", "idsince"), p.heartOn.map { it.second }); assertEquals(1, p.held); assertTrue("copied" !in p.on); assertTrue(p.unlike.isEmpty())
        assertEquals(3, run(likes, listOf(h("hearted")), said = said).heartOn.size)
    }

    @Test fun every_copy_of_a_song_loses_its_heart_with_the_like() {
        val p = run(emptyList(), listOf(h("a", "one"), h("a", "two")), met("a" to t(1)), mapOf("a" to t(2)), { listOf("one", "two") })
        assertEquals(listOf("one", "two"), p.heartOff.single().ids); assertTrue(p.like.isEmpty())
    }

    @Test fun what_the_web_wrote_down_reads_the_same_here() {
        val m = HeartSync.read(org.json.JSONObject("""{"at":7,"on":{"a|b":["x",5],"bad":[1]}}"""))
        assertEquals(Met(7, mapOf("a|b" to Both("x", 5))), m); assertEquals(m, HeartSync.read(org.json.JSONObject(HeartSync.write(m!!).toString())))
    }
}
