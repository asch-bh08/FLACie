package com.ipodemu.library

import com.ipodemu.library.SearchLayout.Section.ALBUMS
import com.ipodemu.library.SearchLayout.Section.ARTISTS
import com.ipodemu.library.SearchLayout.Section.DOWNLOAD
import com.ipodemu.library.SearchLayout.Section.MADE
import com.ipodemu.library.SearchLayout.Section.PLAYLISTS
import com.ipodemu.library.SearchLayout.Section.SONGS
import com.ipodemu.library.SearchLayout.Section.TOP
import com.ipodemu.library.SearchLayout.Section.VERSIONS
import com.ipodemu.library.SearchLayout.Section.WEB_ALBUMS
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The phone's Search order, the same as the web's (owner, 25 Nov: "…" showed playlists and downloads before the song the library has). */
class SearchLayoutTest {
    // owner, 11 Dec 10:40, "hierarchy": the Top result, then the most relevant other kinds for what was typed, then ONE songs list (the web's KindOrder)
    @Test fun theTopResultComesFirstThenTheKindsThenOneSongsList() {
        val order = SearchLayout.order(top = true, songs = true, artists = true, albums = true, playlists = true, made = true, download = true,
            topKind = SearchLayout.TopKind.SONG, versions = true, webAlbums = true)
        // owner, 12 Dec ("…"): the first songs come straight under the Top result, as the web's 50/50
        assertEquals(listOf(TOP, SONGS, VERSIONS, ALBUMS, WEB_ALBUMS, ARTISTS, PLAYLISTS, MADE, DOWNLOAD), order)
    }

    @Test fun anAlbumSearchShowsMoreAlbumsThenTheArtist() {
        val order = SearchLayout.order(top = true, songs = true, artists = true, albums = true, playlists = true, made = false, download = false, topKind = SearchLayout.TopKind.ALBUM)
        assertEquals(listOf(TOP, SONGS, ALBUMS, ARTISTS, PLAYLISTS), order)
    }

    @Test fun underTheTopResultOnlyTheFirstFiveSongsShowWithSeeAll() {
        assertEquals(5, SearchLayout.SIDE_ROWS)
    }

    @Test fun completionsFinishTheWordsAsTheWeb() {
        assertEquals(listOf("heads up", "heads will roll yeah yeah yeahs", "yeah yeah yeahs", "heads will roll a-trak remix yeah yeah yeahs"),
            SearchLayout.completions("heads", listOf("Heads up", "dance", "heads"), listOf("Heads Will Roll Yeah Yeah Yeahs"), listOf("Yeah Yeah Yeahs"),
                listOf("heads will roll yeah yeah yeahs", "Heads Will Roll A-Trak Remix Yeah Yeah Yeahs")))
        assertEquals(emptyList<String>(), SearchLayout.completions("  ", listOf("a"), listOf("b"), listOf("c"), listOf("d")))
        assertEquals(5, SearchLayout.completions("dance", listOf("Dance", "dance1", "dance2", "dance3", "dance4", "dance5", "dance6"), emptyList(), emptyList(), emptyList()).size)
    }

    @Test fun theKindOrderMatchesTheWeb() {
        assertEquals(listOf("albums", "playlists", "artists", "versions"), SearchLayout.kindOrder(SearchLayout.TopKind.ARTIST, mood = false))
        assertEquals(listOf("versions", "albums", "artists", "playlists"), SearchLayout.kindOrder(SearchLayout.TopKind.SONG, mood = false))
        assertEquals(listOf("albums", "artists", "playlists", "versions"), SearchLayout.kindOrder(SearchLayout.TopKind.ALBUM, mood = false))
        assertEquals(listOf("playlists", "artists", "albums", "versions"), SearchLayout.kindOrder(SearchLayout.TopKind.NONE, mood = true))
    }

    @Test fun headsWillRollIsAboveThePlaylistsAndTheDownloads() {
        // the owner's search: the song, the playlists holding it, Spotify's playlists named like it, and the catalog
        val order = SearchLayout.order(top = true, songs = false, artists = false, albums = false, playlists = true, made = true, download = true)
        assertEquals(TOP, order.first())
        assertTrue(order.indexOf(TOP) < order.indexOf(PLAYLISTS) && order.indexOf(TOP) < order.indexOf(MADE))
        assertEquals(DOWNLOAD, order.last())
    }

    @Test fun withNoTopResultTheReadyMadePlaylistsAreTheAnswer() {
        assertEquals(listOf(MADE, SONGS, DOWNLOAD), SearchLayout.order(top = false, songs = true, artists = false, albums = false, playlists = false, made = true, download = true, mood = true))
    }

    @Test fun eachChipShowsOnlyItsKind() {
        fun o(only: String) = SearchLayout.order(top = true, songs = true, artists = true, albums = true, playlists = true, made = true, download = true, only = only, versions = true, webAlbums = true)
        assertEquals(listOf(SONGS, VERSIONS, DOWNLOAD), o("songs"))
        assertEquals(listOf(ARTISTS), o("artists"))
        assertEquals(listOf(ALBUMS, WEB_ALBUMS), o("albums"))
        assertEquals(listOf(PLAYLISTS, MADE), o("playlists"))
        assertEquals(listOf(WEB_ALBUMS, DOWNLOAD), o("downloadable"))
        assertEquals(listOf("All", "Songs", "Artists", "Albums", "Playlists", "More to play"), SearchLayout.KINDS.map { it.second })
    }

    @Test fun theCatalogsCopiesOfTheSongWeHaveAreFolded() {
        val asked = SearchLayout.askedSong("heads will roll", "Heads Will Roll")
        assertEquals("Heads Will Roll", asked)
        val catalog = listOf("Heads Will Roll (A-Trak Remix)", "Heads Will Roll", "Heads Will Roll - Live", "Heads Will Roll Tonight", "Zero")
        val (shown, folded) = SearchLayout.foldCopies(catalog, { it }, asked)
        assertEquals(listOf("Heads Will Roll Tonight", "Zero"), shown)
        assertEquals(listOf("Heads Will Roll (A-Trak Remix)", "Heads Will Roll", "Heads Will Roll - Live"), folded)
    }

    @Test fun aPartOfANameFoldsNothing() {
        assertNull(SearchLayout.askedSong("heads", "Heads Will Roll"))
        assertEquals("Heads Will Roll", SearchLayout.askedSong("heads will roll yeah yeah yeahs", "Heads Will Roll"))
        val (shown, folded) = SearchLayout.foldCopies(listOf("Heads Will Roll (Remix)"), { it }, null)
        assertEquals(listOf("Heads Will Roll (Remix)"), shown)
        assertTrue(folded.isEmpty())
    }

    @Test fun theTopResultIsTheBestMatchOfAnyKindAndAPlaylistCanBeIt() {
        // owner, 26 Nov: "…"
        assertEquals(SearchLayout.TopKind.PLAYLIST, SearchLayout.pickTop(artist = false, album = false, playlist = true, song = true, songExact = false))
        assertEquals(SearchLayout.TopKind.SONG, SearchLayout.pickTop(false, false, true, true, songExact = true))
        assertEquals(SearchLayout.TopKind.ARTIST, SearchLayout.pickTop(true, true, true, true, false))
        assertEquals(SearchLayout.TopKind.ALBUM, SearchLayout.pickTop(false, true, true, true, false))
        assertEquals(SearchLayout.TopKind.SONG, SearchLayout.pickTop(false, false, false, true, false))
        assertEquals(SearchLayout.TopKind.NONE, SearchLayout.pickTop(false, false, false, false, false))
    }

    @Test fun aPlaylistAsTheTopResultComesFirstAndFullWidthOnThePhone() {
        val order = SearchLayout.order(top = true, songs = false, artists = false, albums = false, playlists = true, made = false, download = true)
        assertEquals(listOf(TOP, PLAYLISTS, DOWNLOAD), order)
    }

    // owner, 1 Dec: "luxury" showed HeadBand (album Underground Luxury) on top and hid the song Luxury under the downloads
    @Test fun aCatalogSongNamedExactlyBeatsAPartialLibraryMatch() =
        assertEquals(1, SearchLayout.catalogTop("luxury", "HeadBand", listOf("Luxurious", "Luxury", "Luxury Life")))

    @Test fun theLibrarysExactSongStaysOnTop() =
        assertEquals(null, SearchLayout.catalogTop("luxury", "Luxury", listOf("Luxury")))

    @Test fun noExactCatalogNameLeavesTheLibrarysBest() =
        assertEquals(null, SearchLayout.catalogTop("luxury", "HeadBand", listOf("Luxurious", "Luxury Life")))

    // owner, 11 Dec 22:10 ("…"): with nothing in the library, the catalog's best song is the Top result
    @Test fun nothingInTheLibraryMakesTheCatalogsBestTheTopResult() =
        assertEquals(0, SearchLayout.catalogTop("you got the love florence", null, listOf("You've Got the Love", "Dog Days Are Over")))
    @Test fun theSongByTheArtistNamedInTheSearchIsTheTopResult() =
        assertEquals(1, SearchLayout.catalogTop("you got the love florence", null, listOf("You've Got the Love", "You've Got the Love"),
            catalogArtists = listOf("Midnite String Quartet", "Florence + The Machine")))
    @Test fun noCatalogSongsNoTopResult() = assertEquals(null, SearchLayout.catalogTop("you got the love florence", null, emptyList()))

    // owner, 4 Dec: "bubble gum" put Clairo's "Bubble Gum" (to download) above their own offline "Bubblegum Bitch"
    @Test fun yourOwnSongNamedLikeTheSearchBeatsADownload() =
        assertEquals(null, SearchLayout.catalogTop("bubble gum", "Bubblegum Bitch", listOf("Bubble Gum"), libraryBestIsOwn = true))

    @Test fun aLibrarySongYouHaveNeverTouchedStillLosesToTheExactName() =
        assertEquals(0, SearchLayout.catalogTop("bubble gum", "Bubblegum Bitch", listOf("Bubble Gum"), libraryBestIsOwn = false))

    @Test fun yourOwnSongMustBeNamedLikeTheSearch() =
        assertEquals(1, SearchLayout.catalogTop("luxury", "HeadBand", listOf("Luxurious", "Luxury"), libraryBestIsOwn = true))

    @Test fun namedLikeIgnoresSpaces() {
        assertEquals(true, SearchLayout.namedLike("golddust", "Gold Dust"))
        assertEquals(true, SearchLayout.namedLike("bubble gum", "Bubblegum Bitch"))
        assertEquals(false, SearchLayout.namedLike("gum", "Bubblegum Bitch"))
    }

    @Test fun aVersionOfTheNameStillCounts() =
        assertEquals(0, SearchLayout.catalogTop("luxury", null, listOf("Luxury (Remastered)")))

    @Test fun versionsListEachOtherVersionOnceAndNoneShownAlready() {
        val groups = mapOf("a" to listOf("a", "a-remix", "a-live"), "b" to listOf("b", "a-remix", "b-demo"), "c" to listOf("c"))
        val v = SearchLayout.versions(listOf("a", "b", "c", "a-live"), { it }, { groups[it].orEmpty() })
        org.junit.Assert.assertEquals(listOf("a-remix", "b-demo"), v)
    }
    @Test fun versionsStopAtTheCap() {
        val v = SearchLayout.versions(listOf("a"), { it }, { (1..30).map { n -> "a$n" } }, max = 5)
        org.junit.Assert.assertEquals(5, v.size)
    }

    // owner, 11 Dec ~23:10: the same recording from several places is one row; a different version (live, remix, edit) is its own row
    @Test fun theSameRecordingIsOneSong() {
        for ((a, b) in listOf("Dog Days Are Over" to "Dog Days Are Over (2011 Remaster)", "Dog Days Are Over" to "Dog Days Are Over - Remastered 2011",
                "You've Got the Love" to "You've Got the Love (feat. Someone)", "You've Got the Love" to "You've Got the Love (Album Version)",
                "Heads Will Roll" to "Heads Will Roll [Explicit]"))
            assertEquals("$a / $b", SearchLayout.copyKey(a, "Florence + The Machine"), SearchLayout.copyKey(b, "Florence + the Machine, Dizzee Rascal"))
    }
    @Test fun aDifferentVersionIsItsOwnSong() {
        for ((a, b) in listOf("Dog Days Are Over" to "Dog Days Are Over (Live at the Brits)", "You've Got the Love" to "You've Got the Love (Little Noise Sessions)",
                "Heads Will Roll" to "Heads Will Roll (A-Trak Remix)", "Heads Will Roll" to "Heads Will Roll - Radio Edit"))
            org.junit.Assert.assertNotEquals("$a / $b", SearchLayout.copyKey(a, "Florence + The Machine"), SearchLayout.copyKey(b, "Florence + The Machine"))
    }

    // owner, 12 Dec ("…"): an unknown library cover named the same gives way to the best-known version
    @Test fun anObscureLibraryCoverDoesNotBeatTheBestKnownVersion() {
        assertEquals(0, SearchLayout.catalogTop("you got the love", "You Got the Love", listOf("You Got the Love", "You've Got the Love"),
            catalogArtists = listOf("The Source", "Florence + The Machine"), libraryArtist = "Rockin Moroccin"))
        assertEquals(null, SearchLayout.catalogTop("you got the love", "You Got the Love", listOf("You Got the Love"),
            catalogArtists = listOf("The Source feat. Candi Staton"), libraryArtist = "The Source"))
        assertEquals(null, SearchLayout.catalogTop("you got the love", "You Got the Love", listOf("You Got the Love"), libraryBestIsOwn = true,
            catalogArtists = listOf("The Source"), libraryArtist = "Rockin Moroccin"))
    }

    // owner, 13 Dec ("…"): the web's three cases, the same on the phone
    @Test fun theSongByTheArtistTypedBeatsARemixWithTheArtistInItsTitle() =
        assertEquals(null, SearchLayout.catalogTop("love is all around dj bobo", "Love is All Around", listOf("Love is all around-Dj bobo (Jk Donado Remix)"), catalogArtists = listOf("jkdonado"), libraryArtist = "DJ BoBo"))
    @Test fun aRemixIsNeverTheTopResultUnlessAskedFor() =
        assertEquals(1, SearchLayout.catalogTop("love is all around", null, listOf("Love Is All Around (Jk Donado Remix)", "Love Is All Around"), catalogArtists = listOf("jkdonado", "DJ BoBo")))
    @Test fun aRemixIsTheTopResultWhenTheSearchSaysRemix() =
        assertEquals(0, SearchLayout.catalogTop("love is all around remix", null, listOf("Love Is All Around (Jk Donado Remix)", "Love Is All Around"), catalogArtists = listOf("jkdonado", "DJ BoBo")))

    // owner, 16 Dec: playlists have a picture of their own in search: four of their covers as one, never the same one twice (as the web)
    @Test fun aPlaylistsPictureIsFourDifferentCoversOrJustTheFirst() {
        assertEquals(listOf("a", "b", "c", "d"), SearchLayout.listArt(listOf("a", null, "a", "b", "c", "d", "e")))
        assertEquals(listOf("a"), SearchLayout.listArt(listOf(null, "a", "b", "b")))
        assertEquals(listOf<String?>(null), SearchLayout.listArt(emptyList()))
    }

    // 4a5, 23 Dec: the four covers on a playlist's page are four albums', also when every song has a picture key of its own
    @Test fun aPlaylistsPageShowsOneCoverFromEachAlbum() {
        fun t(i: Int, album: String, art: String?) = Track("p$i", "Song $i", "A", album, "A", "", i, 1, 1000, 2020, true, art, 0, 0)
        assertEquals(listOf("k1"), SearchLayout.listCovers(listOf(t(1, "One", "k1"), t(2, "One", "k2"), t(3, "One", "k3"), t(4, "One", "k4"))))
        assertEquals(listOf("a", "c", "d", "e"), SearchLayout.listCovers(listOf(t(1, "One", "a"), t(2, "One", "b"), t(3, "Two", "c"), t(4, "", "d"), t(5, "", "e"), t(6, "Three", "f"))))
        assertEquals(emptyList<String>(), SearchLayout.listCovers(listOf(t(1, "One", null))))
        // two or three albums still fill the four places
        assertEquals(listOf("a", "b", "b", "a"), SearchLayout.listCovers(listOf(t(1, "One", "a"), t(2, "Two", "b"))))
        assertEquals(listOf("a", "b", "c", "a"), SearchLayout.listCovers(listOf(t(1, "One", "a"), t(2, "Two", "b"), t(3, "Three", "c"))))
    }

    // owner, 15 Dec: a past search said "…" while that very song was being fetched (the web's OnTheirWay)
    @Test fun aSongBeingFetchedIsFoundBeforeAnythingElse() {
        fun s(artist: String, title: String) = WebCatalog.Song(artist, title, "", null, 0, 0, 0)
        val luxury = s("Forest", "Luxury (My Honest Reaction) [Slowed & Reverb]"); val other = s("Azealia Banks", "Luxury")
        assertEquals(listOf(luxury), SearchLayout.onTheirWay("luxury (my honest reaction) [slowed & reverb] forest", listOf(other, luxury), emptyList()))
        assertEquals(listOf(luxury, other), SearchLayout.onTheirWay("luxury hon", listOf(luxury), listOf(other)))
        assertEquals("once, not twice", listOf(other), SearchLayout.onTheirWay("luxury", listOf(other), listOf(other)))
        assertEquals(listOf(other), SearchLayout.onTheirWay("banks", listOf(luxury), listOf(other)))
        assertEquals(emptyList<WebCatalog.Song>(), SearchLayout.onTheirWay("", listOf(luxury), emptyList()))
    }

    // 1d2, 25 Dec: the song a link names comes first, also when the catalogue doesn't know it
    @Test fun `a link's song leads its own search`() {
        fun s(artist: String, title: String, album: String = "", art: String? = null) = WebCatalog.Song(artist, title, album, art, 0, 0, 0)
        val link = LinkAnswers.Song("Nova Lane", "Paper Lanterns", 180_000, "https://i.scdn.co/image/a", "Spotify", false, "")
        val other = s("Someone Else", "Paper Lanterns"); val known = s("Nova Lane", "Paper Lanterns", "Night Roads", "https://e-cdns-images.dzcdn.net/b")
        assertEquals(listOf(WebCatalog.Song("Nova Lane", "Paper Lanterns", "", link.artUrl, 180_000, 0, 0), other), SearchLayout.linkFirst(link, listOf(other)))
        assertEquals("the catalogue's copy, once", listOf(known.copy(durationMs = 180_000), other), SearchLayout.linkFirst(link, listOf(other, known)))
        assertEquals("with the link's cover when it has none", link.artUrl, SearchLayout.linkFirst(link, listOf(other, known.copy(artUrl = null))).first().artUrl)
        // 4l2: its length stays the link's (its row is the same row), and an upload is always that very upload
        assertEquals(180_000L, SearchLayout.linkFirst(link, listOf(known.copy(durationMs = 181_500))).first().durationMs)
        assertEquals("", SearchLayout.linkFirst(link.copy(exact = true), listOf(known)).single().album)
        assertEquals(1, SearchLayout.linkFirst(link, emptyList()).size); assertEquals(listOf(other), SearchLayout.linkFirst(null, listOf(other)))
    }

    // 4l2: a pasted link has two searches in one list, "title artist" and then the title alone, each thing once
    @Test fun `a link's two searches are one list`() {
        assertEquals(listOf("a", "b", "c"), SearchLayout.once(listOf("a", "b"), listOf("b", "c")) { it })
        fun s(artist: String, title: String) = WebCatalog.Song(artist, title, "", null, 0, 0, 0)
        fun names(o: WebCatalog.Song) = Triple(o.title, o.artist, o.album)
        val own = s("Brass Monkeys", "Lantern"); val near = s("Mara Quill", "Lantern Street"); val live = s("Nova Lane", "Lantern (Live)")
        fun list(also: String) = MixedResults.merge("Lantern Nova Lane", listOf(own), listOf(live, near), ::names, also = also).map { it.item }
        assertEquals("all of the first search, then the second's by how well they match", listOf(live, own, near), list("Lantern"))
    }

    @Test fun `a linked album says what it is searched as`() {
        fun search(json: String) = (LinkAnswers.parse(json) as LinkAnswers.ListOf).search
        assertEquals("Night Roads", search("""{"kind":"list","name":"Night Roads (Deluxe)","count":1,"tracks":[{"artist":"A","title":"B"}],"search":"Night Roads"}"""))
        assertEquals("an older server", "", search("""{"kind":"list","name":"Night Roads","count":1,"tracks":[{"artist":"A","title":"B"}]}"""))
        assertEquals("a name that says nothing", "", search("""{"kind":"list","name":"My playlist","count":1,"tracks":[],"search":""}"""))
    }
}
