package com.ipodemu.playback

import com.ipodemu.App
import com.ipodemu.library.Track
import com.ipodemu.library.TrackJson
import com.ipodemu.library.TrackSource
import com.ipodemu.library.TrackTitles
import com.ipodemu.library.UserPlaylist
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.io.File

/** 3r9, 25 Dec: a car that starts FLACie is answered from the library as it was last shown, not after it has been read a second time. In the real app. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class CarReadyTest {
    private val app get() = RuntimeEnvironment.getApplication() as App
    private fun song(i: Int) = Track("http://jf.test/Audio/%032x/stream?static=true".format(i), "Song $i", "Artist ${i % 700}", "Album ${i % 1500}", "Artist ${i % 700}", "House", i, 1,
        180_000, 2010, true, "jf%032x".format(i), 1_700_000_000_000L - i, 1_000_000, TrackSource.JELLYFIN)
    private fun ms(run: () -> Unit): Long { val t = System.nanoTime(); run(); return (System.nanoTime() - t) / 1_000_000 }

    @Test fun theLibraryAsLastShownIsEnough() {
        app.library.fitShow(List(50) { song(it) }); assertFalse(app.library.loaded)
        for (id in listOf(BrowseTree.HOME, BrowseTree.ALBUMS, BrowseTree.PLAYLISTS, "search:song", "shuf:" + BrowseTree.albumId("x"))) {
            val took = ms { CarReady.list(app, id, 3_000) }; assertTrue("$id waited $took ms", took < 1_500)
        }
    }

    @Test fun whatNeedsNoLibraryNeverWaitsForOne() {
        assertTrue(app.library.tracks.isEmpty())
        for (id in listOf(BrowseTree.LIBRARY, BrowseTree.DOWNLOADED_SONGS, "all:" + BrowseTree.DOWNLOADED, BrowseTree.songId(BrowseTree.DOWNLOADED_SONGS, "/a"), BrowseTree.stationId("saved", "1"))) {
            val took = ms { CarReady.list(app, id, 3_000) }; assertTrue("$id waited $took ms", took < 1_500)
        }
        assertTrue("a list of the library does", ms { CarReady.list(app, BrowseTree.ALBUMS, 400) } >= 400)
    }

    // owner, 2 Nov: Shuffle on a playlist of 54 songs queued 20, the ones that were found before the library was there
    @Test fun aPlaylistWithSongsStillMissingWaitsForAllOfThem() {
        app.library.fitShow(List(50) { song(it) })
        app.userData.playlists += UserPlaylist("whole", "Whole", List(10) { song(it).path }.toMutableList())
        app.userData.playlists += UserPlaylist("part", "Part", List(54) { song(it).path }.toMutableList())
        // these four are only remembered by name: they would play, but not as the library has them
        for (i in 50 until 54) app.userData.meta[song(i).path] = "Song $i" to "Artist"
        for (id in listOf("pl:whole", "shuf:pl:whole", BrowseTree.songId("pl:whole", song(1).path))) assertTrue(id, ms { CarReady.list(app, id, 3_000) } < 1_500)
        for (id in listOf("pl:part", "shuf:pl:part", BrowseTree.songId("pl:part", song(1).path))) assertTrue(id, ms { CarReady.list(app, id, 400) } >= 400)
        assertTrue("another pick: nobody waits for this one", ms { CarReady.list(app, "shuf:pl:part", 3_000) { false } } < 1_500)
    }

    @Test fun theTilesCoversWaitForTheLibrary() {
        app.userData.playlists += UserPlaylist("p", "Pop", mutableListOf(song(3).path))
        val asked = java.util.concurrent.LinkedBlockingQueue<String>()
        val t = kotlin.concurrent.thread { CarReady.covers(app) { asked += it } }
        Thread.sleep(300); app.library.fitShow(List(50) { song(it) }); t.join(10_000)
        assertEquals(listOf(song(3).artKey), asked.toList())
    }

    /** The real start with 10,000 saved songs, timed: the answer comes before the second reading is over. */
    @Test fun aColdStartAnswersBeforeTheSecondReading() {
        val dir = app.filesDir; val all = List(10_000) { song(it) }
        android.util.JsonWriter(File(dir, "merged.json").bufferedWriter()).use { w -> w.beginArray(); all.forEach { TrackJson.write(w, it) }; w.endArray() }
        android.util.JsonWriter(File(dir, "remote.json").bufferedWriter()).use { w ->
            w.beginObject().name("cv").value(TrackTitles.RULES.toLong()).name("jf").beginArray(); all.forEach { TrackJson.write(w, it) }; w.endArray().endObject() }
        val lib = app.library; assertFalse(lib.loaded); lib.start()
        val t = System.nanoTime(); fun since() = (System.nanoTime() - t) / 1_000_000
        CarReady.list(app, BrowseTree.ALBUMS); val answered = since(); val early = !lib.loaded; val n = lib.albums().size
        CoverWait.until({ lib.loaded }, 60_000, 5); println("car: cold start, 10,000 songs: answered after $answered ms, library loaded after ${since()} ms")
        assertTrue("waited for the second reading", early); assertEquals("and with every album", lib.albums().size, n); assertEquals(10_000, lib.tracks.size)
    }

    @Test fun aCoverMissedBeforeGetsANewAddressOnceItIsThere() {
        val first = CarArt.uri("jfmissed"); var here = false
        CarArt.missed("jfmissed")
        assertEquals("still not there: the same address", first, CarArt.uri("jfmissed") { here })
        here = true; val second = CarArt.uri("jfmissed") { here }
        assertTrue("$second", second != first && second!!.lastPathSegment == "jfmissed")
        assertEquals("once, then it stays", second, CarArt.uri("jfmissed") { here }); assertEquals("Now Playing has it too", second, CarArt.uri("jfmissed"))
        assertEquals("a cover never missed keeps its address", CarArt.uri("jfother"), CarArt.uri("jfother") { true })
    }
}
