package com.ipodemu

import com.ipodemu.library.Track
import com.ipodemu.library.UserData
import com.ipodemu.playback.QueueStore
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.util.concurrent.atomic.AtomicInteger

/** What the app reads at its start is read beside the main thread (4i2): the same answer as before, once, and an error is the asker's. */
class AheadTest {
    private fun song(i: Int, path: String = "https://music.example/Audio/$i/stream") = Track(
        path = path, title = "Song $i", artist = "Artist", album = "Album", albumArtist = "Artist", genre = "", trackNo = i, discNo = 1,
        durationMs = 180_000L, year = 2020, isMusic = true, artKey = null, mtime = 0L, size = 0L)

    @Test fun theWorkIsDoneOnceHoweverOftenItIsAskedFor() {
        val times = AtomicInteger()
        val a = Ahead("test") { times.incrementAndGet(); "read" }
        assertEquals("read", a.get()); assertEquals("read", a.get())
        assertEquals(1, times.get())
    }

    @Test fun nothingSavedIsAnAnswerToo() {
        val a = Ahead<String?>("test") { null }
        assertNull(a.get())
    }

    @Test fun anErrorReachesWhoeverAsks() {
        val a = Ahead<String>("test") { throw IllegalStateException("broken") }
        try { a.get(); throw AssertionError("no error came") } catch (e: IllegalStateException) { assertEquals("broken", e.message) }
    }

    @Test fun aLongListComesBackInItsOrder() {
        for (n in listOf(0, 1, 119, 120, 121, 1000)) {
            val list = List(n) { it }
            assertEquals("$n", list.map { it * 2 }, Ahead.map("test", list) { it * 2 })
        }
    }

    @Test fun theSavedQueueIsReadAsItWasWritten() {
        val dir = kotlin.io.path.createTempDirectory("ahead").toFile()
        val file = File(dir, "queue.json")
        assertNull("no file", QueueStore.read(file))
        file.writeText("not a queue"); assertNull("a broken file", QueueStore.read(file))
        val gone = song(9, File(dir, "gone.flac").path)
        file.writeText(QueueStore.encode(listOf(song(1), gone, song(2)), 2, 42_000L), Charsets.UTF_8)
        val s = Ahead("test") { QueueStore.read(file) }.get()!!
        assertEquals("the song whose file is gone is left out", listOf("Song 1", "Song 2"), s.tracks.map { it.title })
        assertEquals(1, s.index); assertEquals(42_000L, s.positionMs)
    }

    @Test fun playlistsAndHistoryAreAllThereWhenAskedFor() {
        val dir = kotlin.io.path.createTempDirectory("ahead").toFile()
        File(dir, "userdata.json").writeText("""{"fav":["/a"],"playlog":[["k",10.0,20.0,5]],"lists":[{"id":"u1","n":"Gym","p":["/b"],"m":7}]}""")
        val d = Ahead("test") { UserData(dir) }.get()
        assertTrue(d.isFavorite("/a")); assertEquals(listOf("/b"), d.playlists.first { it.name == "Gym" }.paths); assertEquals(1, d.playLog.size)
    }
}
