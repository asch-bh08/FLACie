package com.ipodemu.player

import com.ipodemu.library.Track
import org.junit.Assert.assertEquals
import org.junit.Test

/** Songs' search box (the web's filter card, queue 1b7): every word in the title, artist or album, in any order, case ignored. */
class SongsFilterTest {
    private fun t(title: String, artist: String, album: String) = Track(path = "/$title", title = title, artist = artist, album = album, albumArtist = artist,
        genre = "", trackNo = 1, discNo = 1, durationMs = 200_000, year = 0, isMusic = true, artKey = null, mtime = 0, size = 0)

    private val songs = listOf(t("Firestarter", "The Prodigy", "The Fat of the Land"), t("Charly", "The Prodigy", "Experience"), t("Heads Will Roll", "Yeah Yeah Yeahs", "It's Blitz!"))

    @Test fun empty_search_keeps_every_song() = assertEquals(3, SongsFilter.match(songs, "  ").size)

    @Test fun words_match_across_title_and_artist_in_any_order() =
        assertEquals(listOf("Charly"), SongsFilter.match(songs, "prodigy CHARLY").map { it.title })

    @Test fun the_album_counts_too() = assertEquals(listOf("Firestarter"), SongsFilter.match(songs, "fat land").map { it.title })

    @Test fun a_word_nowhere_matches_nothing() = assertEquals(0, SongsFilter.match(songs, "prodigy blitz").size)
}
