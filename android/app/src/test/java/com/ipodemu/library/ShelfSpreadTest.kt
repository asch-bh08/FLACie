package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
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
}
