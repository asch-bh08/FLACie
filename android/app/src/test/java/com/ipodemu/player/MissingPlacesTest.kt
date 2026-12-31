package com.ipodemu.player

import com.ipodemu.library.Track
import com.ipodemu.library.WebCatalog
import org.junit.Assert.assertEquals
import org.junit.Test

/** An album's missing songs sit in their place on the phone (owner, 13 Nov: Random Access Memories, 3 of 13). */
class MissingPlacesTest {
    private fun t(no: Int, title: String) = Track(path = "/$no", title = title, artist = "Daft Punk", album = "RAM", albumArtist = "Daft Punk", genre = "", trackNo = no, discNo = 1,
        durationMs = 1, year = 2013, isMusic = true, artKey = null, mtime = 0, size = 0)
    private fun c(no: Int, title: String) = WebCatalog.Song("Daft Punk", title, "RAM", null, 1, no, 1)

    @Test fun eachMissingSongComesBeforeTheNextOneHere() {
        val have = listOf(t(3, "Giorgio by Moroder"), t(5, "Instant Crush"), t(6, "Lose Yourself to Dance"))
        val places = missingPlaces(have, listOf(c(1, "Give Life Back to Music"), c(2, "The Game of Love"), c(4, "Within"), c(7, "Touch"), c(13, "Contact")))
        assertEquals(mapOf(0 to listOf("Give Life Back to Music" to "Daft Punk", "The Game of Love" to "Daft Punk"), 1 to listOf("Within" to "Daft Punk"),
            3 to listOf("Touch" to "Daft Punk", "Contact" to "Daft Punk")), places)
    }

    /** 4l0: with a way to reach them they are songs of the album like any other: in order, with their number, their length and its cover; none twice. */
    @Test fun theAlbumIsWholeAndInOrder() {
        val have = listOf(t(3, "Giorgio by Moroder").copy(artKey = "cover"), t(5, "Instant Crush"))
        val whole = wholeAlbum(have, listOf(c(1, "Give Life Back to Music"), c(4, "Within"), c(13, "Contact"))) { s -> t(0, s.title).copy(path = "stream:" + s.title, album = "", artKey = null, durationMs = s.durationMs) }
        assertEquals(listOf("Give Life Back to Music", "Giorgio by Moroder", "Within", "Instant Crush", "Contact"), whole.map { it.title })
        assertEquals(listOf(1, 3, 4, 5, 13), whole.map { it.trackNo })
        assertEquals(setOf("RAM"), whole.map { it.album }.toSet()); assertEquals("cover", whole[0].artKey); assertEquals(whole.size, whole.map { it.path }.toSet().size)
        assertEquals(have, wholeAlbum(have, listOf(c(1, "Give Life Back to Music"))) { null })
    }

    /** 4w6: what the catalog says fills in the missing songs; the songs here keep their own numbers. */
    @Test fun aSongHereIsNeverRenumberedByTheCatalog() {
        val have = listOf(t(9, "Giorgio by Moroder").copy(discNo = 2))
        val whole = wholeAlbum(have, listOf(c(1, "Give Life Back to Music"))) { s -> t(0, s.title).copy(path = "stream:" + s.title) }
        assertEquals(listOf(1 to 1, 9 to 2), whole.map { it.trackNo to it.discNo })
    }

    /** 4l0, 3h9: an album that is not in the library is a page like any other: its songs in the catalogue's order, a file of yours where you have it. */
    @Test fun anOnlineAlbumIsSongsThatPlay() {
        val album = WebCatalog.Album(1, "Daft Punk", "RAM - EP", null, 3, "2013")
        val got = onlineAlbum(album, listOf(c(1, "Give Life Back to Music"), c(2, "Within"), c(3, "Contact")), { title, _ -> if (title == "Within") t(2, title) else null }) { s -> t(0, s.title).copy(path = "stream:" + s.title, album = "", durationMs = s.durationMs) }
        assertEquals(listOf("stream:Give Life Back to Music", "/2", "stream:Contact"), got.map { it.path })
        assertEquals(listOf(1, 2, 3), got.map { it.trackNo }); assertEquals("RAM", got[0].album)
        assertEquals(1, onlineAlbum(album, listOf(c(1, "A"), c(2, "Within")), { title, _ -> if (title == "Within") t(2, title) else null }) { null }.size)
    }
}
