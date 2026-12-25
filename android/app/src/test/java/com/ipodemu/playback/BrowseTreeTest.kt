package com.ipodemu.playback

import com.ipodemu.library.Group
import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BrowseTreeTest {
    private fun t(n: Int, album: String = "Al", artist: String = "Ar", disc: Int = 1, no: Int = n) = Track(
        path = "http://jf/Audio/%032x/stream?static=true".format(n), title = "Song $n", artist = artist, album = album, albumArtist = artist, genre = "", trackNo = no, discNo = disc,
        durationMs = 1000, year = 0, isMusic = true, artKey = "jf%032x".format(n), mtime = 0, size = 0, source = TrackSource.JELLYFIN)

    private inner class Src(
        val songs: List<Track> = (1..5).map { n -> t(n) }, val favs: List<Track> = emptyList(), val recents: List<Track> = emptyList(),
        val pls: Map<String, List<Track>> = emptyMap(), val picks: List<Track> = emptyList(),
        val dlPlaylists: List<String> = emptyList(), val dlAlbums: Int = 0, val resumeSong: Track? = null,
    ) : BrowseSource {
        override fun resume() = resumeSong
        override fun downloadedPlaylists() = playlists().filter { it.first in dlPlaylists }
        override fun downloadedAlbums() = albums().take(dlAlbums)
        override fun isDownloaded(path: String) = downloaded().any { it.path == path }
        override fun quickPicks() = picks
        override fun recent() = recents; override fun favorites() = favs; override fun downloaded() = songs.take(2)
        override fun playlists() = pls.keys.map { it to "Playlist $it" }
        override fun playlistTracks(id: String) = pls[id] ?: emptyList()
        override fun albums() = songs.groupBy { it.albumKey }.map { (_, v) -> Group(v[0].album, v, v[0].artKey) }
        override fun artists() = songs.groupBy { it.artist }.map { (k, v) -> Group(k, v, v[0].artKey) }
        override fun search(query: String) = songs.filter { it.title.contains(query, true) || it.artist.contains(query, true) }
        override fun allSongs() = songs
    }

    // owner, 13 Dec (queue 1d0): "…": Home, Radio, Playlists and Library, each with a clear icon
    @Test fun rootIsFourTabsWithIcons() {
        val r = BrowseTree.root()
        assertEquals(listOf("Home", "Radio", "Playlists", "Library"), r.map { it.title })
        assertEquals(listOf("ic_car_home", "ic_car_radio", "ic_car_playlists", "ic_car_library"), r.map { it.icon })
        assertTrue(r.all { it.browsable && !it.playable && it.icon != null })
        assertEquals(r.map { it.id }, BrowseTree.children(BrowseTree.ROOT, 0, 50, Src()).map { it.id })
    }

    // owner, 26 Nov: "…": Home reads Continue, Quick picks, Your playlists, Recently played, then Your music
    @Test fun homeIsContinueQuickPicksPlaylistsRecentThenYourMusic() {
        val src = Src(recents = (1..20).map { t(it) }, picks = listOf(t(4)), pls = mapOf("p1" to listOf(t(2))), resumeSong = t(3))
        val home = BrowseTree.children(BrowseTree.HOME, 0, 100, src)
        assertEquals(listOf("Continue", "Quick picks", "Your playlists", "Recently played", "Your music"), home.mapNotNull { it.group }.distinct())
        val cont = home[0]
        assertEquals(BrowseTree.RESUME, cont.id); assertEquals("Song 3", cont.title); assertEquals("Continue · Ar", cont.subtitle)
        assertTrue(cont.playable && !cont.browsable && cont.cover); assertEquals(t(3).artKey, cont.artKey)
        assertTrue(BrowseTree.isPlayId(BrowseTree.RESUME))
        // Shuffle all leads the Quick picks
        val picks = home.filter { it.group == "Quick picks" }
        assertEquals(listOf("Shuffle all", "Song 4"), picks.map { it.title }); assertTrue(picks[0].playable && !picks[0].browsable)
        assertEquals(listOf("Offline music", "Liked songs"), home.filter { it.group == "Your music" }.map { it.title })
        assertTrue(home.filter { it.group == "Your music" }.all { it.browsable && it.icon != null })
        val recent = home.filter { it.group == "Recently played" }
        assertEquals(BrowseTree.HOME_RECENT, recent.size); assertEquals("Song 1", recent[0].title); assertTrue(recent.all { it.playable })
    }

    @Test fun homeWithNothingToCarryOnStartsWithShuffleAll() {
        val home = BrowseTree.children(BrowseTree.HOME, 0, 100, Src())
        assertEquals("Shuffle all", home[0].title)
        assertTrue(home.none { it.group == "Continue" || it.group == "Recently played" })
    }

    @Test fun shuffleAllPlaysTheWholeLibraryCapped() {
        val src = Src(songs = (1..BrowseTree.MAX_QUEUE + 200).map { t(it) })
        val r = BrowseTree.resolve(BrowseTree.SHUFFLE, src)!!
        assertEquals(BrowseTree.MAX_QUEUE, r.tracks.size); assertEquals(0, r.index)
        assertEquals(r.tracks.size, r.tracks.map { it.path }.toSet().size)
        assertNull(BrowseTree.resolve(BrowseTree.SHUFFLE, Src(songs = emptyList())))
    }

    @Test fun coverListsAreGridsAndSongsSayArtistFormatAndSource() {
        val src = Src(pls = mapOf("p1" to listOf(t(3), t(4))))
        val pl = BrowseTree.children(BrowseTree.PLAYLISTS, 0, 50, src)
        assertTrue(pl[0].grid); assertEquals(t(3).artKey, pl[0].artKey); assertEquals("2 songs", pl[0].subtitle)
        assertTrue(BrowseTree.children(BrowseTree.ALBUMS, 0, 50, src).all { it.grid && it.artKey != null })
        assertTrue(BrowseTree.children(BrowseTree.ARTISTS, 0, 50, src).all { it.grid })
        val song = BrowseTree.children(pl[0].id, 0, 50, src)[2]
        assertFalse(song.grid); assertEquals("Ar · Jellyfin", song.subtitle)
        // owner, 25 Nov: "…": the format when it is known, and Offline for a song on the phone
        val withFormat = object : BrowseSource by Src(pls = mapOf("p1" to listOf(t(1), t(3)))) { override fun quality(t: Track) = "Hi-Res 24/96" }
        assertEquals(listOf("Ar · Hi-Res 24/96 · Offline", "Ar · Hi-Res 24/96 · Jellyfin"),
            BrowseTree.children(BrowseTree.playlistId("p1"), 0, 50, withFormat).filter { it.id.startsWith("s:") }.map { it.subtitle })
    }

    /** 25 Dec (4j7): in the car too, one song is not followed by its own other versions; its album played whole plays everything. */
    @Test fun aSongPickedInTheCarIsNotFollowedByItsOwnVersions() {
        fun v(n: Int, title: String, album: String, artist: String = "Ar") = t(n, album, artist).copy(title = title)
        val single = listOf(v(1, "Dreamer (Radio Edit)", "Dreamer Single"), v(2, "Dreamer (Club Mix)", "Dreamer Single"), v(3, "Other Side", "Dreamer Single"))
        val src = Src(songs = single + v(4, "Dreamer (Armin Remix)", "Elsewhere", "Armin") + v(5, "Dreamers Ball", "Elsewhere", "Armin"))
        val al = BrowseTree.albumId(single[0].albumKey)
        fun said(r: Resolved?) = "${r!!.index}: " + r.tracks.joinToString { it.title }
        assertEquals("0: Dreamer (Club Mix), Other Side", said(BrowseTree.resolve(BrowseTree.songId(al, single[1].path), src)))
        assertEquals("2: Dreamer (Radio Edit), Dreamer (Club Mix), Other Side", said(BrowseTree.resolve(BrowseTree.songId(al, single[2].path), src)))
        assertEquals(3, BrowseTree.resolve(al, src)!!.tracks.size)
        assertEquals("0: Dreamer (Radio Edit), Dreamers Ball", said(BrowseTree.searchPlay("dreamer", src)))
        assertEquals("0: Dreamer (Club Mix), Dreamers Ball", said(BrowseTree.resolve(BrowseTree.songId("search:dreamer", single[1].path), src)))
        // the parts of one work, asked for by its name, still follow each other
        val work = Src(songs = listOf(v(6, "Symphony No. 5 - I. Allegro", "Fifth"), v(7, "Symphony No. 5 - II. Andante", "Fifth")))
        assertEquals(2, BrowseTree.searchPlay("symphony", work)!!.tracks.size)
    }

    @Test fun albumsSortByTheirWordsNotLeadingQuotesOrDots() {
        val src = Src(songs = listOf(t(1, "\"...And Crazy\""), t(2, "Bravo"), t(3, "\"Sugar Hill\"")))
        assertEquals(listOf("\"...And Crazy\"", "Bravo", "\"Sugar Hill\""), BrowseTree.children(BrowseTree.ALBUMS, 0, 50, src).map { it.title })
    }

    @Test fun insideAnAlbumPlayAllAndShuffleComeFirst() {
        val src = Src(songs = (1..4).map { t(it) })
        val album = BrowseTree.children(BrowseTree.ALBUMS, 0, 50, src)[0]
        val inside = BrowseTree.children(album.id, 0, 50, src)
        assertEquals(listOf("Play all", "Shuffle"), inside.take(2).map { it.title })
        assertTrue(inside.take(2).all { it.playable && !it.browsable && it.icon != null })
        assertEquals(4, inside.drop(2).size)
        val all = BrowseTree.resolve(inside[0].id, src)!!; assertEquals(0, all.index); assertEquals("Song 1", all.tracks[0].title); assertEquals(4, all.tracks.size)
        val shuf = BrowseTree.resolve(inside[1].id, src)!!; assertEquals(4, shuf.tracks.size); assertEquals(4, shuf.tracks.map { it.path }.toSet().size)
        // the second page of songs has no buttons in it
        assertTrue(BrowseTree.children(album.id, 1, 3, src).none { it.title == "Play all" })
    }

    @Test fun homeShowsRecentSongsAndPlaylistsAsCovers() {
        val src = Src(recents = (1..3).map { t(it) }, pls = mapOf("p1" to listOf(t(5)), "p2" to listOf(t(6))))
        val home = BrowseTree.children(BrowseTree.HOME, 0, 100, src)
        assertTrue(home.filter { it.group == "Recently played" }.all { it.cover })
        val pls = home.filter { it.group == "Your playlists" }
        assertEquals(listOf("Playlist p1", "Playlist p2"), pls.map { it.title }); assertTrue(pls.all { it.cover && it.browsable })
        assertFalse(home.first { it.title == "Liked songs" }.cover)
    }

    @Test fun Car_home_shows_the_engines_quick_picks() {
        val picks = listOf(t(3), t(1), t(4))
        val src = Src(recents = (1..3).map { t(it) }, picks = picks)
        val home = BrowseTree.children(BrowseTree.HOME, 0, 100, src)
        val shown = home.filter { it.group == "Quick picks" && it.id != BrowseTree.SHUFFLE }
        assertEquals(listOf("Song 3", "Song 1", "Song 4"), shown.map { it.title }); assertTrue(shown.all { it.playable && it.cover })
        assertTrue(home.indexOf(shown.first()) < home.indexOfFirst { it.group == "Recently played" })
        // playing one queues the picks in the engine's order, starting at the chosen song
        val r = BrowseTree.resolve(shown[1].id, src)!!
        assertEquals(picks.map { it.path }, r.tracks.map { it.path }); assertEquals(1, r.index)
        assertTrue(BrowseTree.children(BrowseTree.HOME, 0, 100, Src()).none { it.group == "Quick picks" && it.id != BrowseTree.SHUFFLE })
    }

    @Test fun homeShowsEveryPlaylistBeforeYourMusic() {
        val src = Src(pls = (1..10).associate { "p$it" to listOf(t(it)) })
        val home = BrowseTree.children(BrowseTree.HOME, 0, 100, src)
        val pls = home.filter { it.group == "Your playlists" }
        assertEquals(10, pls.size)   // "pop" was the 7th and Home stopped at 6
        assertTrue(home.indexOf(pls.last()) < home.indexOfFirst { it.title == "Liked songs" })
    }

    @Test fun oneArtistHowEverTheyAreSpelt() {
        val songs = listOf(t(1, artist = "2Pac"), t(2, artist = "2PAC"), t(3, artist = "2Pac; Dr. Dre"), t(4, artist = "2pac"), t(5, artist = "Blur"))
        val artists = BrowseTree.children(BrowseTree.ARTISTS, 0, 50, Src(songs = songs))
        assertEquals(listOf("2Pac", "Blur"), artists.map { it.title })
        assertEquals(4 + 2, BrowseTree.children(artists[0].id, 0, 50, Src(songs = songs)).size)   // Play all, Shuffle and the four songs
    }

    @Test fun voicePlaysAPlaylistArtistOrAlbumByItsNameBeforeSongs() {
        val songs = listOf(t(1, "Pop Hits", "Icona Pop"), t(2, "Blue", "Blur"), t(3, "Parklife", "Blur"))
        val src = Src(songs = songs, pls = mapOf("p1" to listOf(t(2), t(3))))
        // "Playlist p1" is the playlist's name in the stand-in source
        assertEquals(listOf("Song 2", "Song 3"), BrowseTree.searchPlay("playlist p1", src)!!.tracks.map { it.title })
        assertEquals(setOf("Song 2", "Song 3"), BrowseTree.searchPlay("blur", src)!!.tracks.map { it.title }.toSet())        // the artist, not a song that mentions it
        assertEquals(listOf("Song 3"), BrowseTree.searchPlay("Parklife", src)!!.tracks.map { it.title })                    // the album
        assertEquals("Song 1", BrowseTree.searchPlay("song 1", src)!!.tracks[0].title)                                       // otherwise songs
    }

    @Test fun aVoiceResultQueuesTheWholePlaylist() {
        val src = Src(pls = mapOf("p1" to listOf(t(2), t(3))))
        val first = BrowseTree.searchPlay("playlist p1", src)!!.let { it.tracks[it.index] }
        val r = BrowseTree.resolve(BrowseTree.voiceId("playlist p1", first.path), src)!!
        assertEquals(listOf("Song 2", "Song 3"), r.tracks.map { it.title }); assertEquals(0, r.index)
    }

    @Test fun carSearchListsPlaylistsArtistsAndAlbumsBeforeSongs() {
        val songs = listOf(t(1, "Blue Album", "Blur"), t(2, "Other", "Blue Man"))
        val src = Src(songs = songs, pls = mapOf("blue" to listOf(t(1))))
        val r = BrowseTree.searchNodes("blu", 0, 50, src)
        val kinds = r.map { it.id.substringBefore(':') }
        assertTrue(kinds.indexOf("pl") < kinds.indexOf("s") && kinds.indexOf("ar") < kinds.indexOf("s") && kinds.indexOf("al") < kinds.indexOf("s"))
        assertTrue(r.filter { it.browsable }.all { it.cover })
        // grouped under headings, as the phone's Search (owner, 26 Nov)
        assertEquals(listOf("Playlists", "Artists", "Albums", "Radio", "Songs"), r.map { it.group }.distinct())
    }

    @Test fun everyPlayableRowIsAPlayRequestThePlayerTakes() {
        val src = Src(recents = (1..3).map { t(it) }, favs = listOf(t(1)), pls = mapOf("p1" to listOf(t(2))))
        val rows = ArrayList<BrowseNode>()
        fun walk(id: String, depth: Int) { for (n in BrowseTree.children(id, 0, 100, src)) { if (n.playable) rows += n; if (n.browsable && depth < 2) walk(n.id, depth + 1) } }
        walk(BrowseTree.ROOT, 0)
        assertTrue(rows.any { it.id == BrowseTree.SHUFFLE } && rows.any { it.id.startsWith("all:") } && rows.any { it.id.startsWith("shuf:") })
        for (n in rows) assertTrue("${n.title} (${n.id})", BrowseTree.isPlayId(n.id))
        for (n in rows) assertNotNull("${n.title} (${n.id})", BrowseTree.resolve(n.id, src))
        assertFalse(BrowseTree.isPlayId("http://jf/Audio/1/stream"))
    }

    @Test fun carSearchOffersSongsYouDontHaveToDownloadAndPlay() {
        val owned = t(1)
        val src = object : BrowseSource by Src(songs = listOf(owned)) {
            override fun catalog(query: String) = listOf(
                BrowseTree.CatalogSong("Artist", owned.title, "Al", 1000),          // already in the library: not offered
                BrowseTree.CatalogSong("Robyn", "Dancing On My Own", "Body Talk", 280_000),
            )
            override fun owns(title: String, artist: String) = title == owned.title
        }
        val r = BrowseTree.searchNodes("dancing", 0, 50, src)
        val dl = r.filter { it.id.startsWith("dl:") }
        assertEquals(listOf("Dancing On My Own"), dl.map { it.title })
        assertTrue(dl[0].playable && !dl[0].browsable && dl[0].subtitle!!.contains("Download"))
        assertTrue(BrowseTree.isPlayId(dl[0].id))
        val back = BrowseTree.parseDownload(dl[0].id)!!
        assertEquals(BrowseTree.CatalogSong("Robyn", "Dancing On My Own", "Body Talk", 280_000), back)
    }

    @Test fun everyListTheCarShowsIsRefreshed() =
        assertTrue(BrowseTree.LIVE.containsAll(BrowseTree.root().map { it.id }.filter { it != BrowseTree.RADIO } + listOf(BrowseTree.RECENT, BrowseTree.FAVORITES, BrowseTree.DOWNLOADED)))

    @Test fun songsCarryTheirListSoPlayingQueuesTheList() {
        val src = Src(favs = (1..4).map { t(it) })
        val kids = BrowseTree.children(BrowseTree.FAVORITES, 0, 50, src)
        assertEquals(4, kids.size); assertTrue(kids.all { it.playable && !it.browsable })
        val r = BrowseTree.resolve(kids[2].id, src)!!
        assertEquals(4, r.tracks.size); assertEquals(2, r.index); assertEquals("Song 3", r.tracks[r.index].title)
    }

    // 3r9: Android Auto asks once, with no pages; what was past the first hundred could not be reached at all
    private fun whole(id: String, src: Src): List<BrowseNode> = BrowseTree.answer(id, BrowseTree.all(id, src), 0, Int.MAX_VALUE)
    private fun reach(id: String, src: Src): List<BrowseNode> = whole(id, src).flatMap { if (it.id.startsWith("az:") || it.id.startsWith("more:")) reach(it.id, src) else listOf(it) }

    @Test fun theCarCanReachEveryAlbumAndArtistByLetter() {
        val names = listOf("Älpha", "Beta", "the Bends", "99 Luft", "東京", "...Zed")
        val src = Src(songs = (1..600).map { t(it, album = names[it % 6] + " $it", artist = names[it % 6] + " $it") })
        for (id in listOf(BrowseTree.ALBUMS, BrowseTree.ARTISTS)) {
            assertEquals(listOf("0-9", "A", "B", "T", "Z", "Other"), whole(id, src).map { it.title })
            assertTrue(whole(id, src).all { it.browsable && !it.playable && it.artKey != null })
            assertEquals(BrowseTree.all(id, src).map { it.id }.toSet(), reach(id, src).map { it.id }.toSet())
        }
        assertEquals("100 albums", whole(BrowseTree.ALBUMS, src)[0].subtitle)
    }
    @Test fun aFewAlbumsAreStillOneList() {
        val src = Src(songs = (1..100).map { t(it, album = "Album $it") })
        assertEquals(100, whole(BrowseTree.ALBUMS, src).size); assertTrue(whole(BrowseTree.ALBUMS, src).all { it.id.startsWith("al:") })
    }
    @Test fun aLongPlaylistGoesOnBehindShowMoreAndPlaysWhole() {
        val src = Src(pls = mapOf("big" to (1..356).map { t(it) }))
        val first = whole("pl:big", src)
        assertEquals(BrowseTree.MAX_PAGE, first.size); assertEquals("Show more", first.last().title); assertEquals("259 more", first.last().subtitle)
        assertEquals(BrowseTree.all("pl:big", src).map { it.id }, reach("pl:big", src).map { it.id })
        val r = BrowseTree.resolve(reach("pl:big", src).last().id, src)!!
        assertEquals(356, r.tracks.size); assertEquals("Song 356", r.tracks[r.index].title)
    }
    // 25 Dec: Media3 cuts an answer at 256 KB without a word, "Show more" at its end first
    @Test fun aListOfVeryLongNamesFitsInOneAnswerAndNothingIsLost() {
        val songs = (1..300).map { n -> t(n).copy(path = "smb://nas/" + "a deep folder/".repeat(40) + "$n.flac", title = "A very long name ".repeat(30) + n, artKey = "東京/".repeat(40) + n) }
        for (count in listOf(60, 100, 300)) {
            val src = Src(pls = mapOf("big" to songs.take(count))); val first = whole("pl:big", src)
            assertTrue("$count songs: ${first.sumOf { BrowseTree.weigh(it) }}", first.sumOf { BrowseTree.weigh(it) } <= BrowseTree.ANSWER_BYTES)
            assertEquals("Show more", first.last().title); assertTrue(first.size in 10..99)
            assertEquals(BrowseTree.all("pl:big", src).map { it.id }, reach("pl:big", src).map { it.id })
        }
        assertEquals(CarText.LONGEST, CarText.cut("x".repeat(500)).length); assertEquals("Song 2", CarText.cut("Song 2"))
    }
    @Test fun theLettersOfTheAlbumsComeFromOneList() {
        var made = 0; val base = Src(songs = (1..600).map { t(it, album = "${'A' + it % 26} $it") })
        val src = object : BrowseSource by base { override fun albums(): List<Group> { made++; return base.albums() } }
        val c = CarLists { 0L }; val letters = BrowseTree.answer(BrowseTree.ALBUMS, c.tree(BrowseTree.ALBUMS, src), 0, Int.MAX_VALUE)
        assertEquals(26, letters.size); assertEquals(600, letters.sumOf { c.tree(it.id, src).size })
        assertEquals("sorted and marked once, not again for each letter", 1, made); c.close()
    }
    // Media3 asks for a list by its id before it follows it for the car: an album came back as its first song, so its changes were never told
    @Test fun aListAskedForByItsIdIsAFolderTheCarCanFollow() {
        val src = Src(pls = mapOf("p1" to listOf(t(2)))); val album = BrowseTree.all(BrowseTree.ALBUMS, src)[0]
        for ((id, title) in listOf(BrowseTree.HOME to "Home", BrowseTree.ALBUMS to "Albums", BrowseTree.FAVORITES to "Liked songs", BrowseTree.RECENT to "Recently played", "pl:p1" to "Playlist p1", album.id to "Al", "ar:Ar" to "Ar")) {
            val n = BrowseTree.item(id, src)!!; assertEquals(id, n.id); assertEquals(title, n.title); assertTrue(id, n.browsable); assertTrue(id, BrowseTree.isFolder(id))
        }
        assertTrue(listOf(BrowseTree.ROOT, "az:albums:B", "more:99:pl:p1", BrowseTree.DOWNLOADED_SONGS).all(BrowseTree::isFolder))
        val song = BrowseTree.songId("pl:p1", t(2).path); assertFalse(BrowseTree.isFolder(song)); assertFalse(BrowseTree.isFolder(BrowseTree.SHUFFLE))
        assertEquals("Song 2", BrowseTree.item(song, src)!!.title); assertNull(BrowseTree.item("pl:none", src)); assertNull(BrowseTree.item(BrowseTree.RESUME, src))
    }
    @Test fun aSongAskedForByItsIdDoesNotSearchAgain() {
        val base = Src(); val src = object : BrowseSource by base { override fun search(query: String): List<Track> = error("searched again") }
        assertEquals("Song 3", BrowseTree.item(BrowseTree.songId("search:song", t(3).path), src)!!.title)
    }
    @Test fun shuffleAllWithNoSignalStartsWithWhatIsOnThePhone() {
        val base = Src(songs = (1..3000).map { if (it == 3000) t(it).copy(path = "/Music/own.flac", source = TrackSource.LOCAL) else t(it) })   // the first two are downloaded
        val src = object : BrowseSource by base { override fun offline() = true }
        val q = BrowseTree.resolve(BrowseTree.SHUFFLE, src)!!
        assertEquals(BrowseTree.MAX_QUEUE, q.tracks.size); assertEquals(setOf("Song 1", "Song 2", "Song 3000"), q.tracks.take(3).map { it.title }.toSet()); assertEquals(0, q.index)
    }
    @Test fun aSongThatLeftItsListStillPlaysThenTheListAsItIsNow() {
        val id = BrowseTree.songId(BrowseTree.RECENT, t(5).path)   // the car still shows it; the history moved on
        val r = BrowseTree.resolve(id, Src(recents = listOf(t(1), t(2))))!!
        assertEquals(listOf("Song 5", "Song 1", "Song 2"), r.tracks.map { it.title }); assertEquals(0, r.index)
        assertNull("gone from the library too", BrowseTree.resolve(BrowseTree.songId(BrowseTree.RECENT, "nowhere"), Src(recents = listOf(t(1)))))
    }
    @Test fun aRowsSongIsFoundForPlayNext() {
        val src = Src()
        assertEquals("Song 2", BrowseTree.songOf(BrowseTree.songId("pl:x", t(2).path), src)?.title)
        for (id in listOf(BrowseTree.SHUFFLE, "pl:x", "all:pl:x", "s:", BrowseTree.songId("pl:x", "nowhere"))) assertNull(id, BrowseTree.songOf(id, src))
        assertEquals(listOf(CarActions.PLAY_NEXT, CarActions.ADD_TO_QUEUE), CarActions.rowActions(BrowseTree.songId("pl:x", "p")))
        assertTrue(listOf("pl:x", BrowseTree.SHUFFLE, "st:saved", BrowseTree.RESUME).all { CarActions.rowActions(it).isEmpty() })
    }

    @Test fun pagingSlicesAndNeverExceedsTheCap() {
        val src = Src(favs = (1..250).map { t(it) })
        assertEquals(50, BrowseTree.children(BrowseTree.FAVORITES, 0, 50, src).size)
        assertEquals("Song 51", BrowseTree.children(BrowseTree.FAVORITES, 1, 50, src)[0].title)
        assertEquals(BrowseTree.MAX_PAGE, BrowseTree.children(BrowseTree.FAVORITES, 0, 5000, src).size)
        assertEquals(50, BrowseTree.children(BrowseTree.FAVORITES, 4, 50, src).size)
        assertTrue(BrowseTree.children(BrowseTree.FAVORITES, 5, 50, src).isEmpty()); assertTrue(BrowseTree.children(BrowseTree.FAVORITES, 999999, 50, src).isEmpty())
        assertEquals("Song 1", BrowseTree.children(BrowseTree.FAVORITES, -3, 50, src)[0].title)
    }

    @Test fun albumsAndArtistsAreSortedAndOpenToTheirSongs() {
        val songs = listOf(t(1, "Zed", "B"), t(2, "alpha", "A", no = 2), t(3, "alpha", "A", no = 1))
        val src = Src(songs = songs)
        val albums = BrowseTree.children(BrowseTree.ALBUMS, 0, 50, src)
        assertEquals(listOf("alpha", "Zed"), albums.map { it.title }); assertTrue(albums.all { it.browsable && it.playable })
        val inside = BrowseTree.children(albums[0].id, 0, 50, src)
        assertEquals(listOf("Song 3", "Song 2"), inside.drop(2).map { it.title })   // in track order
        val artists = BrowseTree.children(BrowseTree.ARTISTS, 0, 50, src)
        assertEquals(listOf("A", "B"), artists.map { it.title })
        assertEquals(2 + 2, BrowseTree.children(artists[0].id, 0, 50, src).size)
    }

    @Test fun playingAFolderQueuesItsSongsFromTheStart() {
        val src = Src(pls = mapOf("p1" to (1..3).map { t(it) }))
        val pl = BrowseTree.children(BrowseTree.PLAYLISTS, 0, 50, src)
        assertEquals(1, pl.size); assertEquals("Playlist p1", pl[0].title)
        val r = BrowseTree.resolve(pl[0].id, src)!!
        assertEquals(3, r.tracks.size); assertEquals(0, r.index)
        val album = BrowseTree.children(BrowseTree.ALBUMS, 0, 50, Src())[0]
        assertEquals(5, BrowseTree.resolve(album.id, Src())!!.tracks.size)
    }

    @Test fun unknownOrEmptyThingsResolveToNothingAndHaveNoChildren() {
        val src = Src()
        assertNull(BrowseTree.resolve("s:nonsense", src)); assertNull(BrowseTree.resolve("s:favorites\u001Fhttp://gone", src)); assertNull(BrowseTree.resolve("pl:none", src)); assertNull(BrowseTree.resolve("zzz", src))
        assertNull(BrowseTree.resolve(BrowseTree.FAVORITES, src))   // an empty favourites list is not something to play
        assertTrue(BrowseTree.children("s:x", 0, 50, src).isEmpty()); assertTrue(BrowseTree.children("zzz", 0, 50, src).isEmpty()); assertTrue(BrowseTree.children("pl:none", 0, 50, src).isEmpty())
    }

    @Test fun aHugeListIsWindowedAroundTheChosenSong() {
        val src = Src(favs = (1..5000).map { t(it) })
        val kids = BrowseTree.children(BrowseTree.FAVORITES, 0, 100, src)
        val r = BrowseTree.resolve(BrowseTree.songId(BrowseTree.FAVORITES, src.favs[2500].path), src)!!
        assertEquals(BrowseTree.MAX_QUEUE, r.tracks.size); assertEquals("Song 2501", r.tracks[r.index].title); assertTrue(r.index in 0 until BrowseTree.MAX_QUEUE)
        val first = BrowseTree.resolve(kids[0].id, src)!!
        assertEquals(0, first.index); assertEquals(BrowseTree.MAX_QUEUE, first.tracks.size)
        val last = BrowseTree.resolve(BrowseTree.songId(BrowseTree.FAVORITES, src.favs.last().path), src)!!
        assertEquals("Song 5000", last.tracks[last.index].title); assertEquals(last.tracks.size - 1, last.index)
    }

    @Test fun searchFindsSongsAndPlaysThem() {
        val src = Src()
        val nodes = BrowseTree.searchNodes("song 3", 0, 50, src)
        assertEquals(listOf("Song 3"), nodes.map { it.title })
        assertEquals("Song 3", BrowseTree.resolve(nodes[0].id, src)!!.tracks[0].title)
        assertNotNull(BrowseTree.searchPlay("song", src)); assertNull(BrowseTree.searchPlay("nothing like it", src))
        assertFalse(BrowseTree.searchNodes("zzz", 0, 50, src).isNotEmpty())
    }

    @Test fun songIdsDoNotCollideAcrossLists() {
        assertTrue(BrowseTree.songId("favorites", "p") != BrowseTree.songId("recent", "p"))
    }

    @Test fun aPlayFromAPlaylistNamesThePlaylistForTheDj() {
        val pl = BrowseTree.playlistId("abc")
        assertEquals("abc", BrowseTree.playlistOf(pl))
        assertEquals("Play all", "abc", BrowseTree.playlistOf("all:$pl"))
        assertEquals("Shuffle", "abc", BrowseTree.playlistOf("shuf:$pl"))
        assertEquals("one of its songs", "abc", BrowseTree.playlistOf(BrowseTree.songId(pl, "http://jf/Audio/x/stream")))
        assertNull("an album", BrowseTree.playlistOf(BrowseTree.albumId("A|B")))
        assertNull("a song from Recently played", BrowseTree.playlistOf(BrowseTree.songId(BrowseTree.RECENT, "/m/a.flac")))
        assertNull("Shuffle all", BrowseTree.playlistOf(BrowseTree.SHUFFLE))
        assertNull("no id", BrowseTree.playlistOf("pl:"))
    }

    // the owner's playlists showed as grey squares in the car: a cover is looked for past the first few songs, and a playlist of songs without one
    // gets the catalog cover of its first song (as Home does with lookups), so a tile is never blank while a song can give it a picture
    @Test fun aPlaylistTileFindsACoverPastTheFirstSongsOrLooksOneUp() {
        val bare = (1..8).map { t(it).copy(artKey = null) }
        assertEquals("jf%032x".format(9), BrowseTree.playlistCover(bare + t(9)))
        assertEquals(com.ipodemu.library.CoverLookup.key("Ar", "Al", "Song 1"), BrowseTree.playlistCover(bare))
        assertEquals(null, BrowseTree.playlistCover(emptyList()))
    }

    // ---- Downloads (the car's "On this phone", renamed) ----
    private fun dl(vararg extra: Pair<String, List<Track>>, albums: Int = 0, dlp: List<String> = emptyList()) =
        Src(songs = (1..6).map { t(it, album = "Al${it % 3}") }, pls = extra.toMap(), dlPlaylists = dlp, dlAlbums = albums)

    @Test fun homeOffersDownloadsUnderYourMusicAndSaysHowMany() {
        val home = BrowseTree.children(BrowseTree.HOME, 0, 100, dl("p1" to listOf(t(1)), dlp = listOf("p1")))
        val d = home.first { it.id == BrowseTree.DOWNLOADED }
        assertEquals("Offline music", d.title); assertEquals("2 songs", d.subtitle); assertTrue(d.browsable && d.icon != null)
        assertEquals("Your music", d.group)
    }

    @Test fun downloadsHoldPlayAndShuffleThenPlaylistsAlbumsAndAllSongs() {
        val src = dl("p1" to listOf(t(1), t(2)), "p2" to listOf(t(3)), albums = 2, dlp = listOf("p1"))
        val kids = BrowseTree.children(BrowseTree.DOWNLOADED, 0, 100, src)
        assertEquals(listOf("Play all", "Shuffle"), kids.take(2).map { it.title })
        val pl = kids.filter { it.group == "Playlists" }; val al = kids.filter { it.group == "Albums" }; val songs = kids.filter { it.group == "Songs" }
        assertEquals(listOf("Playlist p1"), pl.map { it.title })           // p2 is not downloaded, so it is not here
        assertEquals(2, al.size)
        assertEquals(listOf("All downloaded songs"), songs.map { it.title })
        assertEquals(kids.map { it.id }, (kids.take(2) + pl + al + songs).map { it.id })
        assertTrue((pl + al).all { it.browsable && it.playable && it.offline })
        assertTrue(songs[0].browsable && songs[0].playable && songs[0].subtitle == "2 songs")
    }

    @Test fun downloadedPlaylistPlaysItsOwnSongsAndTheButtonsPlayEverythingDownloaded() {
        val src = dl("p1" to listOf(t(1), t(2)), dlp = listOf("p1"))
        val kids = BrowseTree.children(BrowseTree.DOWNLOADED, 0, 100, src)
        val pl = kids.first { it.group == "Playlists" }
        assertEquals(listOf(1, 2).map { t(it).path }, BrowseTree.resolve(pl.id, src)!!.tracks.map { it.path })
        assertEquals(listOf(1, 2).map { t(it).path }, BrowseTree.children(pl.id, 0, 50, src).filter { it.id.startsWith("s:") }.map { it.path })
        val shuffled = BrowseTree.resolve("shuf:" + BrowseTree.DOWNLOADED, src)!!
        assertEquals(setOf(t(1).path, t(2).path), shuffled.tracks.map { it.path }.toSet())
    }

    @Test fun allDownloadedSongsAreOneFolderOfSongsThatQueueTheWholeList() {
        val src = dl()
        val songsFolder = BrowseTree.children(BrowseTree.DOWNLOADED, 0, 100, src).first { it.title == "All downloaded songs" }
        assertTrue(BrowseTree.isPlayId(songsFolder.id))
        val inside = BrowseTree.children(songsFolder.id, 0, 100, src)
        assertEquals(listOf("Play all", "Shuffle"), inside.take(2).map { it.title })
        val songs = inside.drop(2)
        assertEquals(2, songs.size); assertTrue(songs.all { it.offline && it.playable && !it.browsable })
        val r = BrowseTree.resolve(songs[1].id, src)!!
        assertEquals(2, r.tracks.size); assertEquals(1, r.index)
        assertEquals(2, BrowseTree.resolve(songsFolder.id, src)!!.tracks.size)
    }

    @Test fun nothingDownloadedMeansAnEmptyFolder() {
        val src = object : BrowseSource by Src() { override fun downloaded() = emptyList<Track>() }
        assertTrue(BrowseTree.children(BrowseTree.DOWNLOADED, 0, 100, src).isEmpty())
        assertNull(BrowseTree.resolve(BrowseTree.DOWNLOADED_SONGS, src))
    }

    @Test fun everySongOnThePhoneIsTickedWhereverTheCarListsIt() {
        val src = dl("p1" to (1..4).map { t(it) })      // songs 1 and 2 are downloaded
        val kids = BrowseTree.children(BrowseTree.playlistId("p1"), 0, 100, src).filter { it.id.startsWith("s:") }
        assertEquals(listOf(true, true, false, false), kids.map { it.offline })
        assertEquals(listOf(true, false), BrowseTree.children(BrowseTree.FAVORITES, 0, 10, Src(favs = listOf(t(1), t(5)))).map { it.offline })
    }

    @Test fun downloadedPlaylistsAndAlbumsAreTickedInTheirTabs() {
        val src = dl("p1" to listOf(t(1)), "p2" to listOf(t(5)), albums = 1, dlp = listOf("p1"))
        assertEquals(listOf(true, false), BrowseTree.children(BrowseTree.PLAYLISTS, 0, 50, src).map { it.offline })
        assertEquals(1, BrowseTree.children(BrowseTree.ALBUMS, 0, 50, src).count { it.offline })
    }

    // owner, 2 Nov: a playlist started in the car got no "Shuffling Pop": the car's play request didn't say which list it was
    @Test fun aCarPlayRequestNamesTheListItCameFrom() {
        val a = t(1); val src = Src(songs = listOf(a, t(2, album = "Other")), pls = mapOf("p1" to listOf(a)))
        assertEquals("Playlist p1", BrowseTree.listName("pl:p1", src))
        assertEquals("Playlist p1", BrowseTree.listName("shuf:pl:p1", src))
        assertEquals("Playlist p1", BrowseTree.listName(BrowseTree.songId("pl:p1", a.path), src))
        assertEquals("Al", BrowseTree.listName("al:" + a.albumKey, src))
        assertEquals("Ar", BrowseTree.listName("ar:Ar", src))
        assertNull("Home's shelves aren't a list the listener named", BrowseTree.listName(BrowseTree.QUICK, src))
        assertNull(BrowseTree.listName("pl:nope", src))
        assertTrue(BrowseTree.shuffles("shuf:pl:p1")); assertFalse(BrowseTree.shuffles("pl:p1"))
    }

    // owner, 2 Nov: "…" in the car came through speech recognition as "…" and nothing was found
    @Test fun aCensoredWordIsPutBackBeforeSearching() {
        assertEquals("play smack my bitch up", BrowseTree.askWords("smack my b**** up"))
        assertEquals("play Fuck the Pain Away", BrowseTree.askWords("play F*** the Pain Away"))
        assertEquals("play 5 star", BrowseTree.askWords("5 star"))
        val song = t(1).let { Track(it.path, "Smack My Bitch Up", "The Prodigy", it.album, "The Prodigy", "", 1, 1, 1000, 0, true, it.artKey, 0, 0, TrackSource.JELLYFIN) }
        assertEquals("Smack My Bitch Up", BrowseTree.searchPlay("smack my b**** up", Src(songs = listOf(song)))!!.tracks.first().title)
    }

    // owner, 2 Nov: the AA playlist has about 360 songs; a car queue (and the saved one) stopped at 300
    @Test fun aBigPlaylistIsQueuedWholeFromTheCar() {
        val songs = (1..360).map { t(it) }; val src = Src(songs = songs, pls = mapOf("aa" to songs))
        assertEquals(360, BrowseTree.resolve("shuf:pl:aa", src)!!.tracks.size)
        assertEquals(360, BrowseTree.resolve("all:pl:aa", src)!!.tracks.size)
    }

    // owner, 6 Nov: Play all after a shuffle played the playlist shuffled
    @Test fun play_all_plays_in_order_and_shuffle_shuffles() {
        assertEquals(false, BrowseTree.shuffleFor("all:pl:abc"))
        assertEquals(true, BrowseTree.shuffleFor("shuf:pl:abc"))
        assertEquals(null, BrowseTree.shuffleFor("s:pl:abc/x"))
    }

    // owner, 26 Nov: nothing heavy when the car opens a list of a 10,000-song library (the large mock)
    @Test fun aTenThousandSongLibraryBrowsesQuickly() {
        val songs = (1..10_000).map { t(it, album = "Album ${it / 12}", artist = "Artist ${it / 40}") }
        val src = Src(songs = songs, recents = songs.take(100), picks = songs.take(20), pls = (1..40).associate { "p$it" to songs.shuffled().take(300) })
        BrowseTree.children(BrowseTree.ARTISTS, 0, 100, src)   // warm up
        for (id in listOf(BrowseTree.HOME, BrowseTree.PLAYLISTS, BrowseTree.ALBUMS, BrowseTree.ARTISTS, "ar:Artist 7", "al:" + songs[50].albumKey)) {
            val start = System.nanoTime()
            val kids = BrowseTree.children(id, 3, 20, src) + BrowseTree.children(id, 0, 20, src)
            val ms = (System.nanoTime() - start) / 1_000_000
            assertTrue("$id took $ms ms", ms < 1500)
            assertTrue(id, kids.isNotEmpty())
        }
        val start = System.nanoTime(); BrowseTree.searchNodes("artist 1", 0, 50, src)
        assertTrue((System.nanoTime() - start) / 1_000_000 < 1500)
    }

    // the merged artists are kept while the library's list is the same one, and made again when it changes
    @Test fun artistsFollowTheLibraryWhenItsListChanges() {
        var list = listOf(Group("Blur", listOf(t(1, artist = "Blur")), null))
        val src = object : BrowseSource by Src() { override fun artists() = list }
        assertEquals(listOf("Blur"), BrowseTree.children(BrowseTree.ARTISTS, 0, 50, src).map { it.title })
        assertEquals(listOf("Blur"), BrowseTree.children(BrowseTree.ARTISTS, 0, 50, src).map { it.title })
        list = list + Group("Abba", listOf(t(2, artist = "Abba")), null)
        assertEquals(listOf("Abba", "Blur"), BrowseTree.children(BrowseTree.ARTISTS, 0, 50, src).map { it.title })
    }

    // the car tells the listening log where a play came from (4j9): Home's shelves, a search, the liked songs; a list with a name of its own is told by that name
    @Test fun aPickInTheCarSaysWhereItCameFrom() {
        for (shelf in listOf(BrowseTree.HOME, BrowseTree.QUICK, BrowseTree.RECENT, BrowseTree.POPULAR))
            for (id in listOf("all:$shelf", "shuf:$shelf", BrowseTree.songId(shelf, "/a.flac"))) assertEquals(id, "home", BrowseTree.listenFrom(id))
        assertEquals("search", BrowseTree.listenFrom(BrowseTree.voiceId("abba", "/a.flac")))
        assertEquals("search", BrowseTree.listenFrom(BrowseTree.songId("", "/a.flac")))
        assertEquals("list:Liked songs", BrowseTree.listenFrom("shuf:" + BrowseTree.FAVORITES))
        assertEquals(null, BrowseTree.listenFrom(BrowseTree.songId(BrowseTree.albumId("x"), "/a.flac")))
    }
}
