package com.ipodemu.playback

import com.ipodemu.library.PlayRecord
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Shuffle learns from skips (owner, 9 Dec), no hard caps: every song still plays, a skipped one tends to come later. */
class ShuffleLeanTest {
    @Test fun every_song_is_kept_whatever_its_weight() {
        val o = QueueShuffle.on(50, 4, kotlin.random.Random(1)) { if (it % 2 == 0) .25 else 4.0 }
        assertEquals((0 until 50).toList(), o.sorted())
        assertEquals(listOf(0, 1, 2, 3, 4), o.take(5).toList())   // up to the song playing stays in place
        val s = QueueShuffle.start(30, 7, kotlin.random.Random(2)) { 1.0 }
        assertEquals(7, s[0]); assertEquals((0 until 30).toList(), s.sorted())
    }

    @Test fun a_song_skipped_often_tends_to_come_later_and_one_played_through_sooner() {
        val now = 1_000_000_000_000L
        val log = (0 until 4).flatMap { listOf(PlayRecord("skipped", 5.0, 200.0, now - it * 60_000L), PlayRecord("loved", 200.0, 200.0, now - it * 60_000L)) }
        val sc = ShuffleLean.scores(log, now)
        val keys = listOf("skipped", "loved", "a", "b", "c", "d", "e", "f")
        val w = { i: Int -> ShuffleLean.weight(sc[keys[i]]) }
        assertTrue(w(0) < 1 && w(1) > 1 && w(2) == 1.0)
        var skipped = 0.0; var loved = 0.0; val r = kotlin.random.Random(7)
        repeat(2000) { val o = ShuffleLean.order(keys.indices.toList(), w, r); skipped += o.indexOf(0); loved += o.indexOf(1) }
        assertTrue("loved at ${loved / 2000}", loved / 2000 < 2.5)
        assertTrue("skipped at ${skipped / 2000}", skipped / 2000 > 5)
    }
}
