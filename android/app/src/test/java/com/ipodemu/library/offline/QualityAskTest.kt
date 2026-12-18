package com.ipodemu.library.offline

import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * 2e1 (owner, 18 Dec: "it should ask every time you download and remember the last pick"): saving songs offline asks which quality, with the last
 * pick chosen; each song queued keeps the pick it was queued with, and the last pick is what automatic downloads use.
 */
class QualityAskTest {
    private fun song(id: Char) = Track(path = "http://h/Audio/${id.toString().repeat(32)}/stream?static=true", title = "S$id", artist = "A", album = "", albumArtist = "",
        genre = "", trackNo = 1, discNo = 1, year = 0, durationMs = 240_000L, isMusic = true, artKey = null, mtime = 0L, size = 30_000_000L, source = TrackSource.JELLYFIN)

    @Test fun eachSongKeepsThePickItWasQueuedWith() {
        val idx = OfflineIndex()
        val a = idx.add(song('a'), OfflineReason.MANUAL, 1L, want = 64)
        val b = idx.add(song('b'), OfflineReason.FAVORITE, 1L)
        assertEquals(64, a.want); assertEquals(-1, b.want)   // -1: the last pick, when it starts
        assertEquals(64, OfflineIndex.decode(idx.encode())[a.key]!!.want)
        // the quality it starts at: its own pick, else the last pick
        assertEquals(64, OfflineQuality.startAt(a.want, 192)); assertEquals(192, OfflineQuality.startAt(b.want, 192))
    }

    @Test fun theAskListsEveryStepWithTheLastPickChosen() {
        val items = OfflineQuality.ask(64)
        assertEquals(OfflineQuality.entries.toList(), items.map { it.first })
        assertEquals(listOf(OfflineQuality.SAVER), items.filter { it.second }.map { it.first })
    }

    // 2e2 (owner, 18 Dec: "List the tech specs and make it like a normal FLACie pop up menu")
    @Test fun eachStepListsItsTechSpecs() {
        assertEquals("Opus 64 kbps · 48 kHz stereo · about 2 MB a song", OfflineQuality.SAVER.specs)
        assertEquals("The server's own file, as it is (FLAC, MP3) · often 25 to 40 MB a song", OfflineQuality.ORIGINAL.specs)
        assertTrue(OfflineQuality.entries.none { it.specs.contains("…") || it.specs.contains("...") })
    }

    @Test fun everyDownloadYouStartAsks() {
        val root = File("src/main/java/com/ipodemu")
        // the places a person saves songs offline; a retry of a failed one keeps its pick, and the DJ by voice uses the last pick
        val starts = root.walk().filter { it.extension == "kt" && it.path.contains("player") }.flatMap { f -> f.readLines().mapIndexed { i, l -> Triple(f.name, i + 1, l) } }
            .filter { (_, _, l) -> Regex("""\.(keep|enqueue)\(""").containsMatchIn(l) && !l.contains("failed", true) && !l.contains("FAILED") && !l.contains("onRetry") }
            .toList()
        assertTrue("found the starts: ${starts.size}", starts.size >= 7)
        val missing = starts.filter { (_, _, l) -> !l.contains("want = k") }
        assertTrue("these start a download without asking: ${missing.joinToString { "${it.first}:${it.second}" }}", missing.isEmpty())
    }
}
