package com.ipodemu.playback

import com.ipodemu.library.Group
import com.ipodemu.library.LiveRadio
import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The car's Radio and Library tabs and the radio half of its search (owner, 13 Dec, queue 1d0: "…"). */
class CarRadioTreeTest {
    private fun t(n: Int, artist: String = "Ar", album: String = "Al", year: Int = 0, title: String = "Song $n") = Track(
        path = "http://jf/Audio/%032x/stream".format(n), title = title, artist = artist, album = album, albumArtist = artist, genre = "", trackNo = n, discNo = 1,
        durationMs = 1000, year = year, isMusic = true, artKey = "jf%032x".format(n), mtime = 0, size = 0, source = TrackSource.JELLYFIN)

    private fun st(id: String, name: String, favicon: String = "https://logo/$id.png", country: String = "United Kingdom", tags: List<String> = listOf("pop")) =
        LiveRadio.Station(id, name, "https://stream/$id", favicon, tags, country, "GB", "english", "MP3", 128, 10)

    private open inner class Src(
        val songs: List<Track> = (1..4).map { t(it) },
        val saved: List<LiveRadio.Station> = emptyList(), val local: List<LiveRadio.Station> = emptyList(), val popular: List<LiveRadio.Station> = emptyList(),
        val area: String? = null, val mixList: List<Triple<String, String, String>> = emptyList(), val found: List<LiveRadio.Station> = emptyList(),
    ) : BrowseSource {
        override fun recent() = songs.take(2); override fun favorites() = songs.take(1); override fun downloaded() = emptyList<Track>()
        override fun playlists() = emptyList<Pair<String, String>>(); override fun playlistTracks(id: String) = emptyList<Track>()
        override fun albums() = songs.groupBy { it.albumKey }.map { (_, v) -> Group(v[0].album, v, v[0].artKey) }
        override fun artists() = songs.groupBy { it.artist }.map { (k, v) -> Group(k, v, v[0].artKey) }
        override fun search(query: String) = songs.filter { it.title.contains(query, true) || it.artist.contains(query, true) }
        override fun allSongs() = songs
        override fun stations(list: String) = when (list) { BrowseTree.SAVED -> saved; BrowseTree.LOCAL -> local; BrowseTree.POPULAR -> popular; else -> emptyList() }
        override fun localArea() = area
        override fun mixes() = mixList
        override fun mixCover(query: String) = "cover-$query"
        override fun mixTracks(query: String) = songs.filter { it.artist.contains(query, true) }
        override fun findStations(query: String) = found
        override fun radioServer() = "https://flacie.test"
    }

    // the radio page's own order (queue 1c9): Your stations, Local radio, Popular near you, Mixes for you
    @Test fun radioReadsLikeTheRadioPage() {
        val src = Src(saved = listOf(st("a", "Absolute 80s")), local = listOf(st("b", "BBC WM")), popular = listOf(st("c", "Capital")),
            area = "West Midlands", mixList = listOf(Triple("Ar", "Ar Radio", "Ar and artists like them")))
        val radio = BrowseTree.children(BrowseTree.RADIO, 0, 100, src)
        assertEquals(listOf("Your stations", "Local radio · West Midlands", "Popular near you", "Mixes for you"), radio.mapNotNull { it.group }.distinct())
        assertTrue(radio.all { it.playable && !it.browsable })
        assertEquals(listOf("Absolute 80s", "BBC WM", "Capital", "Ar Radio"), radio.map { it.title })
    }

    @Test fun theRadioTabIsAGridOfCovers() {
        val tab = BrowseTree.root().first { it.id == BrowseTree.RADIO }
        assertTrue(tab.playGrid)
        val lib = BrowseTree.root().first { it.id == BrowseTree.LIBRARY }
        assertFalse(lib.grid); assertFalse(lib.playGrid)
    }

    // owner, 13 Dec: real cover art on every item, stations too
    @Test fun aStationShowsItsLogoAndWhereItIsFrom() {
        val src = Src(popular = listOf(st("c", "Capital"), st("d", "Dance FM", favicon = "", tags = listOf("dance", "house"))))
        val (cap, dance) = BrowseTree.children(BrowseTree.RADIO, 0, 100, src)
        assertEquals("https://logo/c.png", cap.artKey); assertEquals("United Kingdom · Pop", cap.subtitle)
        // no logo: the radio mark, never a blank square
        assertNull(dance.artKey); assertEquals("ic_car_radio", dance.icon); assertEquals("United Kingdom · Dance", dance.subtitle)
    }

    @Test fun aMixShowsTheCoverOfItsSongsAndSaysWhatItIs() {
        val mix = BrowseTree.children(BrowseTree.RADIO, 0, 100, Src(mixList = listOf(Triple("Ar", "Ar Radio", "Ar and artists like them")))).single()
        assertEquals("cover-Ar", mix.artKey); assertEquals("Ar and artists like them", mix.subtitle); assertEquals("Mixes for you", mix.group)
    }

    // a station plays like a radio: its list is the queue, so Next changes station (the phone's Radio page does the same)
    @Test fun playingAStationQueuesItsListThroughTheServer() {
        val src = Src(saved = listOf(st("a", "A"), st("b", "B"), st("c", "C")))
        val b = BrowseTree.children(BrowseTree.RADIO, 0, 100, src)[1]
        assertTrue(BrowseTree.isPlayId(b.id))
        val r = BrowseTree.resolve(b.id, src)!!
        assertEquals(3, r.tracks.size); assertEquals(1, r.index)
        assertTrue(r.tracks.all { LiveRadio.isLive(it) })
        assertEquals("https://flacie.test/api/radio/live/b", r.tracks[1].path)
        assertEquals("DAB radio", BrowseTree.listName(b.id, src))
        // a station that has gone from its list since: nothing, not the wrong station
        assertNull(BrowseTree.resolve(BrowseTree.stationId(BrowseTree.SAVED, "gone"), src))
    }

    @Test fun playingAMixQueuesItsSongsAndNamesIt() {
        val src = Src(songs = listOf(t(1, "Blur"), t(2, "Oasis"), t(3, "Blur")), mixList = listOf(Triple("Blur", "Blur Radio", "")))
        val mix = BrowseTree.children(BrowseTree.RADIO, 0, 100, src).single()
        val r = BrowseTree.resolve(mix.id, src)!!
        assertEquals(listOf("Song 1", "Song 3"), r.tracks.map { it.title }); assertEquals(0, r.index)
        assertEquals("Blur Radio", BrowseTree.listName(mix.id, src))
    }

    @Test fun noStationsAndNoMixesIsAnEmptyRadioNotEmptyHeadings() =
        assertTrue(BrowseTree.children(BrowseTree.RADIO, 0, 100, Src()).isEmpty())

    // Library holds what used to be the Albums and Artists tabs, with the lists a driver reaches for
    @Test fun libraryListsItsFoldersWithIcons() {
        val lib = BrowseTree.children(BrowseTree.LIBRARY, 0, 100, Src())
        assertEquals(listOf("Shuffle all", "Albums", "Artists", "Liked songs", "Recently played", "Recently added", "Offline music"), lib.map { it.title })
        assertTrue(lib.all { it.icon != null })
        assertTrue(lib.first { it.id == BrowseTree.ALBUMS }.grid && lib.first { it.id == BrowseTree.ARTISTS }.grid)
        assertTrue(BrowseTree.children(BrowseTree.RECENT, 0, 100, Src()).all { it.playable })
    }

    // as the phone's Recently added: the newest albums as covers, each opening to its songs
    @Test fun recentlyAddedShowsTheNewestAlbumsAsCovers() {
        val songs = listOf(t(1, "Blur", "Parklife", 1994), t(2, "Oasis", "Untitled"))
        val src = object : BrowseSource by Src(songs = songs) { override fun newAlbums() = songs.reversed().map { com.ipodemu.library.Group(it.album, listOf(it), it.artKey) } }
        val rows = BrowseTree.children(BrowseTree.ADDED, 0, 100, src)
        assertEquals(listOf("Untitled", "Parklife"), rows.map { it.title }); assertTrue(rows.all { it.browsable && it.grid })
        assertTrue(BrowseTree.children(BrowseTree.LIBRARY, 0, 100, src).first { it.id == BrowseTree.ADDED }.grid && BrowseTree.isFolder(BrowseTree.ADDED))
        assertEquals("opens to its songs", 3, BrowseTree.children(rows[0].id, 0, 100, src).size)
    }

    // each mix's cover looked at every word of every song; the same songs come out when only those that hold the words are looked at
    @Test fun aMixOfABigLibraryIsTheSameAndFound_quicker() {
        val genres = listOf("Hip-Hop", "House; Dance", "R&B", "Rock", "Drum & Bass", "")
        val all = List(10_000) { Track("p$it", "Song $it", "Artist ${it % 700} & The Band", "Album ${it % 1500} (Deluxe)", "Artist ${it % 700}", genres[it % 6], 1, 1, 180_000, 2000, true, null, 0, 0, TrackSource.JELLYFIN) }
        fun st(q: String, l: List<Track>) = com.ipodemu.library.RadioStations.fromLibrary(q, l, 40)
        val qs = listOf("hip hop", "Hip-Hop", "house", "r&b", "artist 7", "drum & bass", "deluxe", "rock", "band", "nothing like it")
        for (q in qs) assertEquals(q, st(q, all), st(q, CarRadio.near(q, all)))
        val rare = List(10) { "Artist ${it + 20}" }
        fun ms(run: () -> Unit): Long { val t = System.nanoTime(); run(); return (System.nanoTime() - t) / 1_000_000 }
        val before = ms { rare.forEach { st(it, all) } }; val after = ms { rare.forEach { st(it, CarRadio.near(it, all)) } }
        println("car: ten mixes of 10,000 songs: $before ms, now $after ms"); assertTrue("$after of $before ms", after < before)
    }

    @Test fun anAlbumSaysItsArtistAndYear() {
        val src = Src(songs = listOf(t(1, "Blur", "Parklife", 1994), t(2, "Blur", "Parklife", 1994), t(3, "Oasis", "Untitled")))
        val albums = BrowseTree.children(BrowseTree.ALBUMS, 0, 100, src)
        assertEquals(listOf("Blur · 1994", "Oasis"), albums.map { it.subtitle })
    }

    // owner, 13 Dec: no "…" where a shorter title fits
    @Test fun songAndStationTitlesDropTheNoiseTheCarWouldCut() {
        val src = Src(songs = listOf(t(1, title = "Song 2 (2012 Remaster)")), popular = listOf(st("c", "Capital FM - London's No.1 Hit Music Station")))
        assertEquals("Song 2", BrowseTree.children(BrowseTree.RECENT, 0, 10, src)[0].title)
        assertEquals("Capital FM", BrowseTree.children(BrowseTree.RADIO, 0, 10, src)[0].title)
    }

    @Test fun searchFindsStationsAndOffersAMix() {
        val src = Src(songs = listOf(t(1, "Blur"), t(2, "Oasis")), found = listOf(st("k", "Kiss")))
        val r = BrowseTree.searchNodes("blur", 0, 100, src)
        val radio = r.filter { it.group == "Radio" }
        assertEquals(listOf("Kiss", "Blur Radio"), radio.map { it.title })
        assertTrue(radio.all { it.playable && BrowseTree.isPlayId(it.id) })
        assertNotNull(BrowseTree.resolve(radio[0].id, src)); assertEquals(listOf("Song 1"), BrowseTree.resolve(radio[1].id, src)!!.tracks.map { it.title })
        // a genre the library has is offered as a mix too
        val jazz = object : Src() { override fun hasGenre(query: String) = query.equals("jazz", true) }
        assertEquals(listOf("Jazz Radio"), BrowseTree.searchNodes("jazz", 0, 100, jazz).filter { it.group == "Radio" }.map { it.title })
        // nothing in the library for it and no station: no mix offered
        assertTrue(BrowseTree.searchNodes("zzz", 0, 100, Src()).none { it.group == "Radio" })
    }

    // Library is refreshed with the library; Radio is not (its lists are the web's, kept 10 minutes): working it out on every play took the phone to
    // ~110 % of a core with Now Playing open (smoke, 14 Dec)
    @Test fun libraryIsRefreshedButRadioIsNot() {
        assertTrue(BrowseTree.LIBRARY in BrowseTree.LIVE)
        assertTrue(BrowseTree.RADIO !in BrowseTree.LIVE)
    }
}
