package com.ipodemu.library.offline

import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** 1h7 and 3s4 (25 Dec): the looks over every saved song stay cheap with thousands of them. The limit is generous; a look that compares all with all passes it by far. */
class OfflineSpeedTest {
    private val n = 5_000
    private fun song(i: Int, id: Int = i) = Track("http://jf/Audio/${"%032x".format(id)}/stream?static=true", "Song $i", "Artist ${i % 200}", "Album ${i % 400}", "Artist ${i % 200}", "", 1, 1,
        200_000, 2010, true, null, 0, 8_000_000, TrackSource.JELLYFIN)

    /** 4i2, 25 Dec: the saved list was read into objects twice at every start, once to see that it is whole and once to take it in. */
    @Test fun theSavedListIsReadIntoObjectsOnce() {
        val dir = java.nio.file.Files.createTempDirectory("offline").toFile()
        try {
            val ix = OfflineIndex(); for (i in 0 until 50) ix.add(song(i), OfflineReason.FAVORITE, 0L)
            java.io.File(dir, "offline.json").writeText(ix.encode())
            val once = com.ipodemu.library.OneParse()
            assertEquals(50, OfflineManager.readIndex(dir, once).size)
            assertEquals(1, once.parses)
            // a broken file is still no list, and one that is not there costs nothing
            java.io.File(dir, "offline.json").writeText("{\"v\":1,\"e\":[")
            assertEquals(0, OfflineManager.readIndex(dir).size)
            java.io.File(dir, "offline.json").delete()
            val none = com.ipodemu.library.OneParse()
            assertEquals(0, OfflineManager.readIndex(dir, none).size); assertEquals(0, none.parses)
        } finally { dir.deleteRecursively() }
    }

    /** What the check read is let go once the start is over: the file is kept for good, the objects of its whole text are not. */
    @Test fun nothingOfTheReadStaysInMemory() {
        val once = com.ipodemu.library.OneParse(); val text = "{\"v\":1}"
        once.close(); once.whole(text); once.take(text)
        assertEquals("not kept, so read again", 2, once.parses)
    }

    @Test fun thousandsOfSongsAreLookedAtQuickly() {
        val ix = OfflineIndex()
        val t0 = System.nanoTime()
        for (i in 0 until n) ix.add(song(i), OfflineReason.FAVORITE, 0L).apply { state = OfflineState.DONE; ext = "flac"; bytes = 8_000_000; total = 8_000_000 }
        val back = OfflineIndex.decode(ix.encode())
        assertEquals(emptyList<String>(), OfflineMath.orphans(back.entries.map { OfflineMath.fileName(it.key, it.ext) }, back))
        // every song got a new number on the server: each is still found by its name, and nothing is fetched or taken off
        val moved = (0 until n).map { song(it, it + n) }
        val plan = AutoDownloadPlan.plan(moved, back, 0L)
        assertEquals(0, plan.add.size); assertEquals(0, plan.removeKeys.size)
        assertEquals(n, AutoDownloadPlan.ready(moved, back).ready)
        assertEquals(n, KeepStatus.of(moved) { back[OfflineMath.keyOf(it)] }.done)
        // one row at a time, for songs that are not saved (a list being scrolled)
        for (i in 0 until 500) back.learn(listOf(song(n + i, 3 * n + i)))
        // and all of them taken off the favourites at once
        assertEquals(n, AutoDownloadPlan.plan(emptyList(), back, 0L).removeKeys.size)
        val ms = (System.nanoTime() - t0) / 1_000_000
        assertTrue("took $ms ms", ms < 20_000)
    }
}
