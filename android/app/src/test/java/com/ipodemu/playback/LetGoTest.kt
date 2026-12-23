package com.ipodemu.playback

import org.junit.Assert.assertEquals
import org.junit.Test

/** A song kept offline goes, or a bigger copy takes over (3j7), while it is in the queue: no queued song may be left pointing at a deleted file. */
class LetGoTest {
    @Test fun queued_songs_move_off_the_file_and_the_playing_one_keeps_it() {
        val p = LetGo.plan(listOf("/a", null, "/b", "/a", "/c"), playing = 0, going = setOf("/a", "/b"))
        assertEquals(listOf(2, 3), p.refresh); assertEquals(setOf("/a"), p.held)
    }
    @Test fun nothing_is_held_once_another_song_plays() {
        val p = LetGo.plan(listOf("/a", "/c"), playing = 1, going = setOf("/a"))
        assertEquals(listOf(0), p.refresh); assertEquals(emptySet<String>(), p.held)
        assertEquals(emptySet<String>(), LetGo.plan(emptyList(), playing = -1, going = setOf("/a")).held)
    }
}
