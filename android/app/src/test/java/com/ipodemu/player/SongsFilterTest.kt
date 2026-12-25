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

    private val many = List(2000) { t("Song ${it % 90}", listOf("The Prodigy", "Moby", "Orbital", "Leftfield")[it % 4], "Album ${it % 37}") }

    /** 4i2, 25 Dec: every letter typed made the text of all songs again. */
    @Test fun typing_makes_each_songs_text_once_and_looks_through_less_each_time() {
        val f = SongsFinder(); var before = many.size
        for (q in listOf("m", "mo", "mob", "moby", "moby ", "moby 1", "moby 12")) {
            assertEquals(q, SongsFilter.match(many, q), f.match(many, q))
            assertEquals("every text once", many.size, f.made)
            org.junit.Assert.assertTrue("$q looked through ${f.looked}", f.looked <= before)
            before = f.match(many, q).size
        }
    }

    /** Whatever is typed, taken away or pasted, and whichever list it is, it finds what the plain look finds. */
    @Test fun it_always_finds_what_the_plain_look_finds() {
        val f = SongsFinder(); val other = many.filter { it.artist != "Moby" }
        for (q in listOf("orb", "or", "orbital 3", "3 orbital", "prodigy", "PRODIGY album", "alb pro", "", "x", "xy", "moby", "o", "b o"))
            for (l in listOf(many, other, many)) assertEquals("$q in ${l.size}", SongsFilter.match(l, q), f.match(l, q))
    }

    @Test fun the_artist_order_is_the_same() {
        val key = { s: String -> com.ipodemu.library.sortKey(s) }
        val some = many + t("x", "", "The Album") + t("y", "a tribe", "An Album")
        assertEquals(some.sortedWith(compareBy({ key(it.artist.ifEmpty { "~" }) }, { key(it.album) }, { it.discNo }, { it.trackNo })), songsByArtist(some))
    }

    @Test fun by_artist_then_album_disc_and_track_as_before_with_the_keys_kept() {
        val l = listOf(t("b", "The Zutons", "Two").copy(trackNo = 2), t("a", "zutons", "two"), t("none", "", "x"), t("c", "Abba", "The Album").copy(discNo = 2), t("d", "ABBA", "album").copy(trackNo = 9), t("e", "The Zutons", "A One"))
        assertEquals(listOf("d", "c", "e", "a", "b", "none"), songsByArtist(l).map { it.title })
        assertEquals(l.sortedWith(compareBy({ com.ipodemu.library.sortKey(it.artist.ifEmpty { "~" }) }, { com.ipodemu.library.sortKey(it.album) }, { it.discNo }, { it.trackNo })), songsByArtist(l))
    }
}
