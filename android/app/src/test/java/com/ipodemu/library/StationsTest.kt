package com.ipodemu.library

import com.ipodemu.library.Stations.Step
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The phone on FLACie's live stations (owner, queue 1v1, 1w2): the same second as everyone, no cutting a song's end off, who is listening. */
class StationsTest {
    private val a = Stations.Song("a", "A", "x", 200_000); private val b = Stations.Song("b", "B", "y", 180_000)
    private fun step(playing: String?, pos: Long, at: Long, song: Stations.Song = a, next: Stations.Song? = b, upNext: String? = "b", settled: Boolean = true) =
        Stations.follow(playing, pos, (if (playing == "a") 200_000 else 180_000) - pos, upNext, song, next, at, 300, settled)

    @Test fun joining_part_way_lands_on_the_stations_second() = assertEquals(Step.Load(60_300), step(null, 0, 60_000))
    @Test fun a_song_just_starting_plays_from_its_start() = assertEquals(Step.Load(0), step(null, 0, 900))
    @Test fun in_step_is_left_alone() = assertEquals(Step.Keep, step("a", 60_400, 60_000))
    @Test fun a_second_out_is_put_right_once_settled() {
        assertEquals(Step.Nudge(63_300), step("a", 60_000, 63_000))
        assertEquals(Step.Keep, step("a", 60_000, 63_000, settled = false))
    }
    @Test fun the_last_second_of_a_song_is_not_cut_off() = assertEquals(Step.Wait, step("a", 199_000, 300, song = b, next = null, upNext = "b"))
    @Test fun a_skip_moves_at_once() = assertEquals(Step.Load(0), step("a", 90_000, 200, song = b, next = null, upNext = "b"))
    @Test fun the_next_song_started_a_moment_early_is_left() = assertEquals(Step.Wait, step("b", 500, 199_000, upNext = null))

    @Test fun a_view_is_read_and_says_who_listens() {
        val v = Stations.parseView("""{"id":"s","name":"Night Drive","look":3,"alone":false,"turn":7,"positionMs":1200,"song":{"id":"a","title":"A","artist":"x","durationMs":200000},
            "next":[{"id":"b","title":"B","artist":"y","durationMs":1}],"people":["You","Sam","Jo"],"say":null,"line":{"id":"b","text":"Hi","clip":"/c"},
            "ask":{"id":9,"kind":"skip","what":"Skip","mine":false,"by":"Sam","yes":1,"needed":2,"waiting":["You"],"overrideIn":-1}}""")
        assertEquals("You, Sam and Jo listening", Stations.who(v, paused = false, lost = false)); assertEquals("b", v.line!!.id); assertEquals("Sam", v.ask!!.by); assertNull(v.say)
        assertEquals("Paused. The station plays on", Stations.who(v, paused = true, lost = false)); assertTrue(Stations.who(v, false, lost = true).startsWith("No signal"))
    }
    @Test fun no_clip_means_no_line() = assertNull(Stations.parseView("""{"song":{"id":"a"},"line":{"id":"b","text":"Hi","clip":null}}""").line)
}
