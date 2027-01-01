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
        assertEquals(listOf("r2", "b"), HomeShelves.spread(songs, 2, 10, plays = { if (it.path == "r2") 3.0 else 0.0 }).map { it.path })
    }
    @Test fun aMixIsFullWhereOneSongAnAlbumLeavesItShort() {
        val songs = (0 until 60).map { Track("p$it", "Tune $it", "Artist ${it % 5}", "LP ${it % 5}", "Artist ${it % 5}", "", 1, 1, 200_000, 1995, true, null, 0, 0, TrackSource.JELLYFIN) }
        assertEquals(5, HomeShelves.spread(songs, 2, 30).size)
        val mix = HomeShelves.fullMix(songs, 30)
        assertEquals(20, mix.size); assertEquals(setOf(4), mix.groupBy { it.artist }.values.map { it.size }.toSet())
        for (i in 1 until mix.size) assertNotEquals(mix[i - 1].artist, mix[i].artist)
        val wide = (0 until 30).map { song("w$it", "Tune $it", "Artist $it") }; assertEquals(HomeShelves.spread(wide, 2, 30), HomeShelves.fullMix(wide, 30))
    }
    @Test fun frequentlyPlayedHoldsOneVersionOfASong() {
        val ranked = listOf(song("a", "Tune Extended Mix", "Star"), song("b", "Other", "Star"), song("c", "Tune", "Star"), song("d", "Tune (Junior Remix)", "Star"))
        assertEquals(listOf("a", "b"), HomeShelves.frequent(ranked).map { it.path })
    }
    @Test fun aSongOfARowAboveIsKnownInAnyVersion() {
        val shown = HomeShelves.Shown().apply { add(song("a", "Tune", "Star")); add(song("n", "", "Nameless")) }
        assertEquals(listOf(true, true, false, false, false), listOf(song("a", "Tune", "Star"), song("b", "Tune Extended Mix", "Star"), song("c", "Tune", "Somebody"), song("d", "Tuneful", "Star"), song("e", "Other", "Star")).map(shown::has))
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
