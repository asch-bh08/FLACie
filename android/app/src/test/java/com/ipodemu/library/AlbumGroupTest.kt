package com.ipodemu.library

import org.json.JSONObject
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

    /** Discovery began with its songs 3 and 5 (1 Jan): files that name no disc stood before disc 1, and a join between the two was no gapless one. */
    @Test fun a_song_whose_file_names_no_disc_is_on_the_first() {
        val have = listOf(1 to 1, 2 to 1, 3 to 0, 4 to 1, 5 to 0, 1 to 2).map { (no, disc) -> t("$disc-$no", "Song $no of $disc", "A", 200_000).copy(trackNo = no, discNo = disc) }
        assertEquals(have, have.reversed().sortedWith(SortKeys().trackOrder)); assertEquals(have, have.reversed().sortedWith(SortKeys().albumOrder))
        for (i in 1..4) assertTrue(have[i].title, com.ipodemu.playback.FadeBetween.continuous(have[i - 1], have[i]))
    }

    @Test fun each_recording_once() {
        val all = listOf(t("1", "Beat It", "A", 200_000), t("2", "Beat It", "A - Special Edition", 201_000), t("3", "Beat It (Live)", "A", 200_000), t("4", "Beat It", "A - Special Edition", 240_000), t("5", "Beat It", "A", 200_000))
        assertEquals(listOf("1", "3", "4", "5"), onceEach(all).map { it.path }); assertEquals(1, all.map { it.albumKey }.distinct().size)
    }

    @Test fun an_albums_songs_are_found() {
        fun al(id: Long, title: String, artist: String, n: Int) = WebCatalog.Album(id, artist, title, null, n, "")
        fun s(title: String, artist: String, no: Int) = WebCatalog.Song(artist, title, "", null, 200_000, no, 1)
        val shelves = mapOf("anna sings the warriors" to listOf(al(1, "Sings: The Warriors", "Anna", 2)), "80s pop hits" to listOf(al(3, "80s Pop Hits", "Someone Else", 3), al(2, "80s Pop Hits", "Various Artists", 3)))
        val songs = mapOf(1L to listOf(s("One", "Anna", 1), s("Two", "Anna", 2)), 3L to listOf(s("X", "Someone Else", 1)), 2L to listOf(s("Footloose", "Kenny", 1), s("Maniac", "Michael", 2)))
        fun of(artist: String, album: String, title: String) = WebCatalog.songsOf(artist, album, listOf(title), { shelves[it].orEmpty() }, { songs.getValue(it.id) },
            { emptyList() }, { emptyList() }, { emptyList() }, { null }, {})
        val own = of("Anna / The Band", "Sings: The Warriors (Anna's Version) [24/44]", "One"); assertTrue(own.second); assertEquals(listOf("One", "Two"), own.first.map { it.title })
        val mixed = of("Kenny", "80s Pop Hits", "Footloose"); assertEquals(false, mixed.second); assertEquals(listOf("Footloose", "Maniac"), mixed.first.map { it.title })
        assertTrue("not on it: another album of that name", of("Kenny", "80s Pop Hits", "Danger Zone").first.isEmpty())
    }

    @Test fun of_several_editions_the_one_with_the_albums_own_name() {
        val both = listOf(WebCatalog.Album(1, "Anna", "Harbour (10th Anniversary Edition)", null, 3, ""), WebCatalog.Album(2, "Anna", "Harbour", null, 1, ""))
        fun of(album: String) = WebCatalog.songsOf("Anna", album, listOf("One"), { both }, { a -> List(a.trackCount) { song("One") } }, { emptyList() }, { emptyList() }, { emptyList() }, { null }, {}).first.size
        assertEquals(1, of("Harbour")); assertEquals(3, of("Harbour (10th Anniversary Edition)")); assertEquals(3, of("Harbour [24/44]"))
    }

    private fun song(title: String, album: String = "", id: Long = 0) = WebCatalog.Song("Mira Vale", title, album, null, 200_000, 1, 1, albumId = id)
    private fun of(vararg titles: String, deezer: List<WebCatalog.Song> = emptyList(), itunes: List<WebCatalog.Song> = emptyList(), brainz: (String) -> JSONObject? = { null }) =
        WebCatalog.songsOf("Mira Vale", "Lanterns", titles.toList(), { emptyList() }, { listOf(song("Glass"), song("Tide")) }, { emptyList() }, { deezer }, { itunes }, brainz, {})

    @Test fun found_by_its_song_under_a_longer_album_name() {
        val found = of("Glass", deezer = listOf(song("Glass", "Lanterns (Night Edition)", 7)))
        assertTrue(found.second); assertEquals(listOf("Glass", "Tide"), found.first.map { it.title })
    }

    @Test fun found_in_itunes() = assertEquals(listOf("Glass", "Tide"), of("Glass", itunes = listOf(song("Glass", "Lanterns", 9))).first.map { it.title })

    @Test fun found_by_its_name_in_itunes_when_the_song_search_knows_nothing() {
        val named = listOf(WebCatalog.Album(9, "Mira Vale", "Lanterns", null, 2, "", itunes = true))
        val got = WebCatalog.songsOf("Mira Vale", "Lanterns", listOf("Glass"), { emptyList() }, { listOf(song("Glass"), song("Tide")) }, { named }, { emptyList() }, { emptyList() }, { null }, {})
        assertEquals(listOf("Glass", "Tide"), got.first.map { it.title })
    }

    @Test fun found_in_musicbrainz_and_not_taken_without_the_songs_here() {
        val brainz = { url: String ->
            JSONObject(if ("?query" in url) """{"releases":[{"id":"abc","title":"Lanterns"}]}"""
            else """{"media":[{"position":1,"tracks":[{"title":"Glass","position":1,"length":200000,"artist-credit":[{"name":"Mira Vale"}]},{"title":"Tide","position":2}]}]}""")
        }
        assertEquals(listOf("Glass", "Tide"), of("Glass", brainz = brainz).first.map { it.title })
        assertTrue("one of three: not this album", of("Harbour", "Kite", "Glass", brainz = brainz).first.isEmpty())
    }

    // 31 Dec, the web's AlbumRowsTests of the same names
    private fun al(id: Long, title: String, artist: String, n: Int) = WebCatalog.Album(id, artist, title, null, n, "")
    private fun by(artist: String, title: String) = WebCatalog.Song(artist, title, "", null, 200_000, 1, 1)
    private fun ask(artist: String, album: String, titles: List<String>, albums: List<WebCatalog.Album>, lists: Map<Long, List<WebCatalog.Song>>, deezer: List<WebCatalog.Song> = emptyList(), itunes: List<WebCatalog.Song> = emptyList()): Pair<List<String>, Boolean> {
        val (songs, own) = WebCatalog.songsOf(artist, album, titles, { albums }, { lists[it.id].orEmpty() }, { emptyList() }, { deezer }, { itunes }, { null }, {})
        return songs.map { it.title } to own
    }

    @Test fun an_empty_list_under_the_right_name_is_no_answer() = assertEquals(listOf("Glass", "Tide"),
        ask("Mira Vale", "Lanterns", listOf("Glass"), listOf(al(1, "Lanterns", "Mira Vale", 2)), mapOf(9L to listOf(song("Glass"), song("Tide"))), itunes = listOf(song("Glass", "Lanterns", 9))).first)

    @Test fun of_two_albums_of_one_name_only_the_artists_own_is_taken() {
        val both = listOf(al(1, "Lanterns", "Oro", 3), al(2, "Lanterns", "Mira Vale", 2))
        val lists = mapOf(1L to listOf(by("Oro", "Glass"), by("Oro", "Kite"), by("Oro", "Sum")), 2L to listOf(song("Glass"), song("Tide")))
        assertEquals(listOf("Glass", "Tide"), ask("Mira Vale", "Lanterns", listOf("Glass"), both, lists).first)
        assertTrue(ask("Sable", "Lanterns", listOf("Glass"), both, lists).first.isEmpty())
        val near = listOf(song("Glass", "Lanterns", 2))
        assertTrue("another artist whose name holds this one's", ask("Mira", "Lanterns", listOf("Glass"), emptyList(), lists, near).first.isEmpty())
        assertEquals("two of its songs: the same act", 2, ask("Mira", "Lanterns", listOf("Glass", "Tide"), emptyList(), lists, near).first.size)
    }

    @Test fun a_compilation_is_the_one_with_the_songs_here_and_never_an_own_album() {
        val both = listOf(al(1, "Harbour Lights", "Various Artists", 3), al(2, "Harbour Lights (Night)", "Various Artists", 2))
        val lists = mapOf(1L to listOf(by("Oro", "X"), by("Pell", "Y"), by("Ilo", "Z")), 2L to listOf(song("Glass"), by("Oro", "Kite")))
        assertEquals(listOf("Glass", "Kite") to false, ask("Various Artists", "Harbour Lights", listOf("Glass"), both, lists))
        assertTrue(ask("Various Artists", "Harbour Lights", listOf("Sum"), both, lists).first.isEmpty())
        assertTrue("one song, and only a name that holds this one", ask("Various Artists", "Harbour", listOf("Glass"), emptyList(), lists, listOf(song("Glass", "Harbour Lights", 2))).first.isEmpty())
    }

    @Test fun a_name_holds_another_word_for_word() {
        assertTrue(WebCatalog.holds("mira vale x the band", "mira vale")); assertEquals(false, WebCatalog.holds("now 10", "now 102")); assertEquals(false, WebCatalog.holds("now", "now 10"))
    }
}
