package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

/** Station covers are real covers, never a flat colour, and a station opens at once from the last answer kept on the phone (owner, 13 Dec). */
class RadioCacheTest {
    @get:Rule val tmp = TemporaryFolder()

    private fun song(t: String, a: String) = RadioStations.Song(t, a, 200_000)
    private val gta = listOf(RadioStations.Station("radio:gta-6", "GTA 6 Radio", 12, listOf(song("Hold On", "Kaskade"), song("Feel It", "Mýa"))))

    // ---- the collage: the first four distinct covers ----

    @Test fun collageTakesTheFirstFourDistinct() {
        assertEquals(listOf("a", "b", "c", "d"), RadioArt.collage(listOf("a", "a", null, "b", "", "c", "b", "d", "e")))
    }

    @Test fun collageWithFewerCoversKeepsWhatThereIs() {
        assertEquals(listOf("a", "b"), RadioArt.collage(listOf("a", null, "a", "b")))
        assertTrue(RadioArt.collage(listOf(null, " ")).isEmpty())
    }

    @Test fun songCoversUseTheLibrarysCoverElseTheCatalogLookup() {
        val mine = Track(path = "/m/1.flac", title = "Hold On", artist = "Kaskade", album = "Fire & Ice", albumArtist = "Kaskade", genre = "", trackNo = 1, discNo = 1,
            durationMs = 1, year = 0, isMusic = true, artKey = "lib-art", mtime = 0, size = 0, source = TrackSource.LOCAL)
        val keys = RadioArt.songCovers(gta[0].songs) { s -> if (s.title == "Hold On") mine else null }
        assertEquals("lib-art", keys[0])
        assertEquals(CoverLookup.key("Mýa", "", "Feel It"), keys[1])
    }

    @Test fun twoSongsOffOneAlbumAreOneCover() {
        val a = Track(path = "/1", title = "One", artist = "X", album = "Al", albumArtist = "X", genre = "", trackNo = 1, discNo = 1, durationMs = 1, year = 0,
            isMusic = true, artKey = "same", mtime = 0, size = 0, source = TrackSource.LOCAL)
        val b = a.copy(path = "/2", title = "Two")
        val songs = listOf(song("One", "X"), song("Two", "X"), song("Three", "Y"))
        val keys = RadioArt.collage(RadioArt.songCovers(songs) { s -> when (s.title) { "One" -> a; "Two" -> b; else -> null } })
        assertEquals(listOf("same", CoverLookup.key("Y", "", "Three")), keys)
    }

    // ---- the station cache: memory and a small file ----

    @Test fun keptInMemoryAndOnDisk() {
        val c = RadioStationCache(tmp.root)
        c.put("GTA 6", gta, now = 1_000)
        assertEquals(gta, c.peek("GTA 6")?.stations)
        // a new start of the app: read back from the file
        val again = RadioStationCache(tmp.root)
        assertNull(again.peek("GTA 6"))
        val e = again.get("GTA 6")
        assertNotNull(e)
        assertEquals(gta, e!!.stations)
        assertEquals(1_000L, e.savedAtMs)
        assertEquals(gta, again.peek("GTA 6")?.stations)   // and in memory from then on
    }

    @Test fun theSameSearchHoweverItIsTyped() {
        val c = RadioStationCache(tmp.root)
        c.put("  gta   6 ", gta, now = 5)
        assertEquals(gta, c.get("GTA 6")?.stations)
        assertEquals(gta, RadioStationCache(tmp.root).get("Gta 6")?.stations)
    }

    @Test fun anEmptyAnswerIsNotKept() {
        val c = RadioStationCache(tmp.root)
        c.put("GTA 6", gta, now = 1)
        c.put("GTA 6", emptyList(), now = 2)
        assertEquals(gta, c.get("GTA 6")?.stations)
        assertNull(c.get("Nothing"))
    }

    @Test fun freshForTenMinutesThenRefreshed() {
        val c = RadioStationCache(tmp.root, maxAgeMs = 600_000)
        val e = RadioStationCache.Entry(1_000_000, gta)
        assertTrue(c.fresh(e, now = 1_000_000))
        assertTrue(c.fresh(e, now = 1_599_999))
        assertFalse(c.fresh(e, now = 1_600_000))
        // the clock went back (or the file came from elsewhere): ask again
        assertFalse(c.fresh(e, now = 999_000))
    }

    @Test fun aBrokenFileIsNoAnswer() {
        val c = RadioStationCache(tmp.root)
        c.put("GTA 6", gta, now = 1)
        tmp.root.listFiles()!!.filter { it.isFile }.forEach { it.writeText("{not json") }
        assertNull(RadioStationCache(tmp.root).get("GTA 6"))
    }

    @Test fun stationsRoundTripAsTheServerSendsThem() {
        assertEquals(gta, RadioStations.parse(RadioStations.toJson(gta)))
    }
}
