package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** One album under several spellings is one, and its missing songs are found whatever stands behind its name (4w3, 28 Dec): the web's AlbumRowsTests. */
class AlbumGroupTest {
    @Test fun albums_that_are_one() {
        fun one(a: String, b: String, yes: Boolean) = assertEquals("$a ~ $b", yes, albumGroup(a) == albumGroup(b))
        one("Thriller", "Thriller - Special Edition", true); one("Before the Storm", "Before the Storm, Special Edition", true); one("Around Me (feat. Dawn Joseph)", "Around Me (feat. Dawn Joseph) - Single", true)
        one("(What’s the Story) Morning Glory? (deluxe edition)", "(What's The Story) Morning Glory: 30th Anniversary Deluxe Edition", true); one("Circus", "Circus CD", true); one("BRAT", "Brat", true)
        one("+", "÷", false); one("=", "×", false); one("( love, )", "", false); one("Experience", "Experience: Expanded (Remixes And B-sides)", true)
        one("The Marshall Mathers LP", "The Marshall Mathers LP 2", false); one("Toto", "Toto IV", false); one("The Fat of the Land", "The Fat of the Land 25th Anniversary – Remixes", false)
        one("Party Rock", "Party Rock Anthem - Single", false); one("Songs in the Key of Life", "Songs in the Key of Life - The EP", false)
    }

    private fun t(path: String, title: String, album: String, ms: Long) = Track(path = path, title = title, artist = "Ann", album = album, albumArtist = "Ann", genre = "", trackNo = 1, discNo = 1, durationMs = ms,
        year = 0, isMusic = true, artKey = null, mtime = 0, size = 0, source = TrackSource.JELLYFIN)

    @Test fun each_recording_once() {
        val all = listOf(t("1", "Beat It", "A", 200_000), t("2", "Beat It", "A - Special Edition", 201_000), t("3", "Beat It (Live)", "A", 200_000), t("4", "Beat It", "A - Special Edition", 240_000), t("5", "Beat It", "A", 200_000))
        assertEquals(listOf("1", "3", "4", "5"), onceEach(all).map { it.path }); assertEquals(1, all.map { it.albumKey }.distinct().size)
    }

    @Test fun an_albums_songs_are_found() {
        fun al(id: Long, title: String, artist: String, n: Int) = WebCatalog.Album(id, artist, title, null, n, "")
        fun s(title: String, artist: String, no: Int) = WebCatalog.Song(artist, title, "", null, 200_000, no, 1)
        val shelves = mapOf("anna sings the warriors" to listOf(al(1, "Sings: The Warriors", "Anna", 2)), "80s pop hits" to listOf(al(3, "80s Pop Hits", "Someone Else", 3), al(2, "80s Pop Hits", "Various Artists", 3)))
        val songs = mapOf(1L to listOf(s("One", "Anna", 1), s("Two", "Anna", 2)), 3L to listOf(s("X", "Someone Else", 1)), 2L to listOf(s("Footloose", "Kenny", 1), s("Maniac", "Michael", 2)))
        fun of(artist: String, album: String, title: String) = WebCatalog.songsOf(artist, album, listOf(title), { shelves[it].orEmpty() }, { songs.getValue(it.id) })
        val own = of("Anna / The Band", "Sings: The Warriors (Anna's Version) [24/44]", "One"); assertTrue(own.second); assertEquals(listOf("One", "Two"), own.first.map { it.title })
        val mixed = of("Kenny", "80s Pop Hits", "Footloose"); assertEquals(false, mixed.second); assertEquals(listOf("Footloose", "Maniac"), mixed.first.map { it.title })
        assertTrue("not on it: another album of that name", of("Kenny", "80s Pop Hits", "Danger Zone").first.isEmpty())
    }
}
