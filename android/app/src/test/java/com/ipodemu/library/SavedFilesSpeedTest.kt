package com.ipodemu.library

import com.ipodemu.library.offline.OfflineIndex
import com.ipodemu.library.offline.OfflineManager
import com.ipodemu.library.offline.OfflineReason
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** 4k3: the phone's saved files at 14,000 songs: what opening the app and pressing a heart wait for. The limits are wide, for a slow build machine;
 *  they catch a file read or written many times over, not a few milliseconds. */
class SavedFilesSpeedTest {
    private val dir = kotlin.io.path.createTempDirectory("speed").toFile()
    private val n = 14_000
    private fun path(i: Int) = "http://server.test/Audio/%032x/stream?static=true".format(i)
    private fun ms(what: () -> Unit): Long { val t = System.nanoTime(); what(); return (System.nanoTime() - t) / 1_000_000 }
    private fun until(done: () -> Boolean) { val end = System.currentTimeMillis() + 30_000; while (!done() && System.currentTimeMillis() < end) Thread.sleep(250); assertTrue(done()) }

    @Test fun likesPlaylistsAndPlaysOfALargeLibrary() {
        val q = '"'
        val paths = (0 until n).joinToString(",") { "$q${path(it)}$q" }
        val meta = (0 until n).joinToString(",") { "$q${path(it)}$q:[${q}Song $it$q,${q}Artist ${it % 900}$q]" }
        val plays = (0 until n).joinToString(",") { "$q${path(it)}$q:3" }
        File(dir, "userdata.json").writeText("""{"fav":[$paths],"plays":{$plays},"meta":{$meta},"lists":[{"id":"u1","n":"all","p":[$paths],"m":1,"jf":""}]}""")
        var ud: UserData? = null
        val open = ms { ud = UserData(dir) }
        assertEquals(n, ud!!.favorites.size); assertEquals(n, ud!!.playlists.single().paths.size)
        assertTrue("opening took $open ms", open < 15_000)
        // (with no main thread the save is made here and then written beside it, so this is more than the app's heart waits for)
        val heart = ms { ud!!.toggleFavorite("/m/one-more.flac") }
        assertTrue("a heart took $heart ms", heart < 5_000)
        until { "one-more" in File(dir, "userdata.json.bak").let { if (it.exists()) it.readText() else "" } }
    }

    @Test fun theListOfSongsSavedOffline() {
        val index = OfflineIndex()
        for (i in 0 until n) index.add(Track(path(i), "Song $i", "Artist ${i % 900}", "Album ${i % 1200}", "Artist ${i % 900}", "", 1, 1, 200_000,
            2020, true, null, 0, 0, TrackSource.JELLYFIN), OfflineReason.MANUAL, 1L)
        val write = ms { assertTrue(OfflineManager.keptIndex(dir).write(index.encode())) }
        var back: OfflineIndex? = null
        val read = ms { back = OfflineManager.readIndex(dir) }
        assertEquals(n, back!!.entries.size)
        assertTrue("writing took $write ms", write < 15_000); assertTrue("reading took $read ms", read < 15_000)
    }

    @Test fun savedStations() {
        val stations = (0 until 1_000).map { LiveRadio.Station("s$it", "Station $it", "http://radio.test/$it", "", emptyList(), "", "", "", "", 0, 0) }
        val file = File(dir, "radio-saved.json")
        val took = ms {
            val kept = KeptText(file, { org.json.JSONArray(it); true }); kept.read(); assertTrue(kept.write(LiveRadio.toJson(stations)))
            assertEquals(1_000, LiveRadio.parseStations(kept.read()!!).size)
        }
        assertTrue("took $took ms", took < 10_000)
    }
}
