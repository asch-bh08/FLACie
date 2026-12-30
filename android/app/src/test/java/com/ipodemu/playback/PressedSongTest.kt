package com.ipodemu.playback

import android.os.Looper
import com.ipodemu.App
import com.ipodemu.library.PlayCounts
import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** 30 Dec, 4z9 and 5a0, on the real player: a song pressed in Up next or in a list plays now, the songs before it still come, and nothing but Next is a skip. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class PressedSongTest {
    private val app get() = RuntimeEnvironment.getApplication() as App
    private val p get() = app.player
    private fun songs(n: Int, genre: String = "Pop") = (1..n).map { Track("http://127.0.0.1:1/Audio/${"%032d".format(it)}/stream?static=true", "Song $it", "A$it", "LP $it", "A$it", genre, it, 1, 100_000, 2020, true, null, 0, 0, TrackSource.JELLYFIN) }
    private fun idle() = shadowOf(Looper.getMainLooper()).idle()
    /** "played|on|to come", by number. */
    private fun say(): String {
        val q = p.queueTracks(); val o = p.playOrderNow().map { q[it].title.substring(5) }; val at = p.playOrderNow().indexOf(p.exo.currentMediaItemIndex)
        return o.take(at).joinToString(" ") + "|" + o[at] + "|" + o.drop(at + 1).joinToString(" ")
    }
    private fun place(n: String) = p.queueTracks().indexOfFirst { it.title == "Song $n" }

    @Test fun pressedInAListAndInUpNext() {
        val l = songs(8); app.library.fitShow(l); app.prefs.shuffle = false; p.exo.shuffleModeEnabled = false
        p.play(l, 4, null, "Pop", "pl"); p.pause()
        assertEquals("|5|1 2 3 4 6 7 8", say())
        p.skipTo(place("3")); assertEquals("5|3|1 2 4 6 7 8", say())
        p.skipTo(place("5")); assertEquals("3|5|1 2 4 6 7 8", say())      // one of the played ones: not there twice
        p.play(l, 7, null, "Pop", "pl"); assertEquals("3 5|8|1 2 4 6 7", say())   // in the list that is playing
        p.play(l, 1, null, "Other", "pl2"); assertEquals("|2|1 3 4 5 6 7 8", say())
        p.play(l, 0, false, "Other", "pl2"); assertEquals("|1|2 3 4 5 6 7 8", say())
        val book = songs(4, "Audiobook"); p.play(book, 2, null, "Book"); assertEquals("1 2|3|4", say())   // chapters keep their places
        p.clearQueue()
    }

    @Test fun onShuffleTheShuffledOrderStands() {
        val l = songs(12); app.library.fitShow(l)
        p.play(l, 6, true, "Pop", "pl"); p.pause(); idle()
        val was = say().split("|"); val next = was[2].split(" ")
        assertEquals(11, next.size)
        p.skipTo(place(next[4]))
        assertEquals("${was[1]}|${next[4]}|${(next - next[4]).joinToString(" ")}", say())
        val rest = next - next[4]; val pick = rest.last { it != "1" }
        p.play(l, pick.toInt() - 1, null, "Pop", "pl")                     // the same, pressed on the playlist's own page
        assertEquals("${was[1]} ${next[4]}|$pick|${(rest - pick).joinToString(" ")}", say())
        p.clearQueue(); app.prefs.shuffle = false; p.exo.shuffleModeEnabled = false
    }

    @Test fun onlyNextIsASkip() {
        val l = songs(8); app.library.fitShow(l); app.prefs.shuffle = false; p.exo.shuffleModeEnabled = false
        val told = ArrayList<String>(); val had = p.onPlayEnded; p.onPlayEnded = { t, _ -> told.add(t.title) }
        try {
            p.play(l, 0, null, "Pop"); idle()
            p.skipTo(4); idle(); p.play(l, 6, null, "Pop"); idle(); p.play(songs(3), 1, null, "Other"); idle()
            assertEquals(emptyList<String>(), told)
            p.next(); idle()
            assertEquals(listOf("Song 2"), told)
        } finally { p.onPlayEnded = had; p.clearQueue() }
    }

    @Test fun whatWouldBeTakenForASkip() {
        assertTrue(PlayCounts.looksSkipped(6.0, 200.0)); assertTrue(PlayCounts.looksSkipped(35.0, 300.0))
        assertEquals(false, PlayCounts.looksSkipped(80.0, 200.0)); assertEquals(false, PlayCounts.looksSkipped(20.0, 25.0))
    }
}
