package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Owner, 11 Dec: one song per album, two per artist, interleaved. */
class ShelfSpreadTest {
    private fun t(artist: String, album: String, title: String) = Track("/m/$title", title, artist, album, artist, "", 0, 0, 1000, 0, true, null, 0, 0, TrackSource.LOCAL)
    @Test fun spreadsAlbumsAndArtists() {
        val items = (0 until 7).map { t("Lady Gaga", "The Fame Monster", "G$it") } + t("Lady Gaga", "Joanne", "J") + (0 until 4).map { t("A$it", "Al$it", "S$it") }
        val shelf = HomeShelves.spread(items, 2, 10)
        assertEquals(2, shelf.count { it.artist == "Lady Gaga" })
        assertEquals(1, shelf.count { it.album == "The Fame Monster" })
        for (i in 1 until shelf.size) assertNotEquals(shelf[i - 1].artist, shelf[i].artist)
    }

    // ---- 4j9: the web's ShelfSpreadTests, case for case ----
    private fun song(path: String, title: String, artist: String, genre: String = "") = Track(path, title, artist, path, artist, genre, 1, 1, 200_000, 1995, true, null, 0, 0, TrackSource.JELLYFIN)
    @Test fun oneVersionOfASongTheOnePlayedElseTheSongItself() {
        val songs = listOf(song("r1", "Dreamer (Club Mix)", "Livin' Joy"), song("b", "Tune", "B"), song("r2", "Dreamer Extended Mix", "Livin' Joy"), song("o", "Dreamer", "Livin' Joy"), song("j", "Dreamer (Junior Remix)", "Junior"), song("s", "Dreamer", "Supertramp"))
        assertEquals(listOf("o", "b", "s"), HomeShelves.spread(songs, 2, 10).map { it.path })
        assertEquals(listOf("r2", "b"), HomeShelves.spread(songs, 2, 10) { if (it.path == "r2") 3.0 else 0.0 }.map { it.path })
    }
    @Test fun similarToWorksWithARareTagOrNone() {
        val star = listOf(song("t1", "One", "Star"), song("t2", "Two", "Star", "Eurodance"))
        val others = (0 until 8).flatMap { listOf(song("h$it", "House $it", "House Artist $it", "House"), song("j$it", "Jazz $it", "Jazz Artist $it", "Jazz"), song("u$it", "Untagged $it", "Nobody $it")) }
        assertEquals((0 until 8).map { "h$it" }, HomeShelves.similarTo(star + others, "star", 20442).map { it.path }.sorted())
        // no tag at all: who is played near it
        val untagged = listOf(star[0], song("t2", "Two", "Star")) + others
        assertEquals(emptyList<String>(), HomeShelves.similarTo(untagged, "star", 20442).map { it.path })
        assertEquals(listOf("j3", "u5"), HomeShelves.similarTo(untagged, "star", 20442) { _, b -> if (b == "jazz artist 3" || b == "nobody 5") 0.6 else 0.0 }.map { it.path }.sorted())
    }
    @Test fun aBigLibraryOfOneAlbumArtistsIsSpreadInAMoment() {
        // (few artists, so the shelf never fills and every song is looked at)
        val lib = List(6_000) { Track("p$it", "Song $it", "Artist ${it % 30}", "Album ${it % 30}", "Artist ${it % 30}", "Pop", 1, 1, 200_000, 2000, true, null, 0, 0, TrackSource.JELLYFIN) }
        HomeShelves.spread(lib, 2, 40); val t = System.nanoTime(); assertEquals(30, HomeShelves.spread(lib, 2, 40).size); val ms = (System.nanoTime() - t) / 1_000_000
        assertTrue("$ms ms", ms < 1000)
    }
}
