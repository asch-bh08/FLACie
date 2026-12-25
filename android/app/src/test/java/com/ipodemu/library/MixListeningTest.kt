package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** What the phone's own mixes and Home rows go by when tags fail (4j9): what is played together, and how much a person looks for what is new. */
class MixListeningTest {
    private val day = 86_400_000L; private val minute = 60_000L; private val now = 1_800_000_000_000L
    private fun play(title: String, artist: String, at: Long, heard: Double = 200.0) = PlayRecord(matchKey(title, artist), heard, 200.0, at)

    @Test fun artistsPlayedInOneSittingGoTogetherAndTheRestDoNot() {
        // three evenings of Star and then Moon; Far the next morning, and Skipped in between but not heard
        val log = (0 until 3).flatMap { d -> val t = now - (3 - d) * day; listOf(play("A$d", "Star", t), play("S$d", "Skipped", t + minute, 5.0), play("B$d", "The Moon", t + 5 * minute), play("C$d", "Far", t + 600 * minute)) }
        val near = PlayedTogether(log, now)
        assertTrue("${near.artists("star", "moon")}", near.artists("star", "moon") > 0.9)
        assertTrue(near.artists("moon", "star") in 0.5..0.65)   // what led up to it counts a little less
        assertEquals(0.0, near.artists("star", "far"), 0.0); assertEquals(0.0, near.artists("star", "skipped"), 0.0); assertEquals(0.0, near.artists("star", "star"), 0.0)
        assertEquals(0.0, PlayedTogether(emptyList(), now).artists("star", "moon"), 0.0)
        // once, long ago, is next to nothing
        assertTrue(PlayedTogether(listOf(play("A", "Star", now - 120 * day), play("B", "Moon", now - 120 * day + minute)), now).artists("star", "moon") < 0.1)
    }

    @Test fun howMuchIsNewFollowsThePerson() {
        // the web's test (How_much_is_new_follows_what_the_person_does) has the same plays and answers
        val same = (0 until 600).map { play("Song ${it % 5}", "X", 100 * day + it * minute) }; val finds = (0 until 600).map { play("Song $it", "X", 100 * day + it * minute) }
        assertEquals(NewShare.USUAL, NewShare.of(emptyList()), 1e-9); assertEquals(NewShare.LEAST, NewShare.of(same), 1e-9); assertEquals(NewShare.MOST, NewShare.of(finds), 1e-9)
        assertTrue(NewShare.of(listOf(play("One", "X", 100 * day))) in 0.3..0.35)
        assertEquals(NewShare.USUAL_PICKS, NewShare.picks(emptyList()), 1e-9); assertEquals(0.2, NewShare.picks(same), 1e-9); assertEquals(0.6, NewShare.picks(finds), 1e-9)
    }
}
