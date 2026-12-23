package com.ipodemu.player

import com.ipodemu.library.Group
import com.ipodemu.library.HomeShelf
import com.ipodemu.library.Track
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The phone Home's top (owner, 12 Dec, 0t): the dial's tab, the labelled grid of random picks, and what the middle shows. */
class HomeTopTest {
    private fun t(n: Int, album: String = "Album $n", artist: String = "Artist $n", genre: String = "") = Track(
        path = "p$n", title = "Song $n", artist = artist, album = album, albumArtist = artist, genre = genre, trackNo = n, discNo = 1,
        durationMs = 1000, year = 0, isMusic = true, artKey = "art$n", mtime = 0, size = 0)

    private val songs = (1..30).map { t(it, album = "Album ${it % 5}", artist = "Artist ${it % 3}") }

    private fun sources() = HomeTop.Sources(
        quick = songs.take(6),
        songs = songs,
        albums = songs.groupBy { it.album }.map { (n, l) -> Group(n, l, l[0].artKey) },
        playlists = listOf(HomeTop.ListRef("pl1", "Road trip", 3) { songs.take(3) }, HomeTop.ListRef("pl2", "Empty", 0) { emptyList() }),
        radio = listOf(HomeTop.RadioRef("rock", "Rock Radio") { songs.take(10) }),
        artists = listOf("Artist 1" to null),
        mixes = listOf(HomeShelf("daily", "Daily Mix", "Moves on every hour", songs.take(8))),
        moods = listOf("Chill" to { songs.takeLast(5) }),
        albumOf = { x -> songs.filter { it.album == x.album } },
    )

    @Test fun playlistsAreTheDefaultTab() {
        assertEquals(HomeTop.Tab.PLAYLISTS, HomeTop.defaultTab(hasLists = true, hasPicks = true))
        assertEquals(HomeTop.Tab.PICKS, HomeTop.defaultTab(hasLists = false, hasPicks = true))
        assertEquals(HomeTop.Tab.PLAYLISTS, HomeTop.shown(HomeTop.Tab.PICKS, hasLists = true, hasPicks = false))
        assertEquals(HomeTop.Tab.PICKS, HomeTop.shown(HomeTop.Tab.PICKS, hasLists = true, hasPicks = true))
    }

    @Test fun aSidewaysSwipeSwitchesAndAnUpDownOneDoesNot() {
        assertTrue(HomeTop.swipeSwitches(-80f, 10f))
        assertTrue(HomeTop.swipeSwitches(90f, -20f))
        assertFalse(HomeTop.swipeSwitches(30f, 0f))
        assertFalse(HomeTop.swipeSwitches(80f, 70f))
    }

    @Test fun theGridHasEveryKindLabelled() {
        val g = HomeTop.grid(sources(), kotlin.random.Random(1))
        assertEquals(HomeTop.KINDS.toSet(), g.map { it.kind }.toSet())
        assertTrue(g.size <= 12)
        assertEquals(g.size, g.map { it.key }.distinct().size)
        assertTrue(g.all { it.title.isNotBlank() })
    }

    @Test fun anyRunHasEveryKindNotJustOne() {
        repeat(20) { seed -> assertEquals(HomeTop.KINDS.size, HomeTop.grid(sources(), kotlin.random.Random(seed)).map { it.kind }.distinct().size) }
    }

    @Test fun kindsWithNothingAreLeftOut() {
        val s = sources().copy(playlists = listOf(HomeTop.ListRef("pl2", "Empty", 0) { emptyList() }), radio = emptyList(), moods = emptyList())
        val kinds = HomeTop.grid(s, kotlin.random.Random(3)).map { it.kind }.toSet()
        assertFalse("Playlist" in kinds); assertFalse("Radio station" in kinds); assertFalse("Mood" in kinds)
        assertTrue("Album" in kinds)
    }

    @Test fun anEmptyLibraryHasNoGrid() {
        assertTrue(HomeTop.grid(HomeTop.Sources(), kotlin.random.Random(1)).isEmpty())
    }

    @Test fun theTilesSayWhatTheyAre() {
        val g = HomeTop.grid(sources(), kotlin.random.Random(5))
        val pl = g.first { it.kind == "Playlist" }
        assertEquals("Road trip", pl.title); assertEquals("3 songs", pl.sub)
        assertEquals("Rock Radio", g.first { it.kind == "Radio station" }.title)
        assertEquals("Artist 1 mix", g.first { it.kind == "Artist mix" }.title)
        val song = g.first { it.kind == "Quick pick" }
        // a song tile plays its album from that song
        assertTrue(song.songs().any { it.path == song.start })
    }

    private fun tile(k: String) = HomeTop.Tile(k, "Album", k, "", null, { emptyList() })

    @Test fun thePickedOneIsInTheMiddle() {
        val m = HomeTop.middle(picked = tile("a"), now = t(1), dial = tile("d"), firstTile = tile("f"))
        assertEquals("a", (m as HomeTop.Middle.Picked).tile.key)
    }

    @Test fun withNothingPickedTheSongPlayingIsInTheMiddle() {
        val m = HomeTop.middle(picked = null, now = t(1), dial = tile("d"), firstTile = tile("f"))
        assertEquals("p1", (m as HomeTop.Middle.Now).track.path)
    }

    @Test fun withNothingPlayingTheDialsOneElseTheFirstTile() {
        assertEquals("d", (HomeTop.middle(null, null, tile("d"), tile("f")) as HomeTop.Middle.Picked).tile.key)
        assertEquals("f", (HomeTop.middle(null, null, null, tile("f")) as HomeTop.Middle.Picked).tile.key)
        assertNull(HomeTop.middle(null, null, null, null))
    }

    /** Two short lines under the cover: the song a tap starts, then the next (4b1). */
    @Test fun twoSongsFromTheOneThatStarts() {
        assertEquals(listOf(0, 1), HomeTop.firstTwo(12, 0)); assertEquals(listOf(5, 6), HomeTop.firstTwo(12, 5))
        assertEquals(listOf(11), HomeTop.firstTwo(12, 11)); assertEquals(listOf(0), HomeTop.firstTwo(1, 0)); assertEquals(emptyList<Int>(), HomeTop.firstTwo(0, 0))
    }

    /** Beside the half circle on a wide screen (4e8): as many as fit from the one a tap starts, and from earlier where the list ends sooner. */
    @Test fun moreSongsBesideTheHalfCircle() {
        assertEquals((0..5).toList(), HomeTop.firstOf(12, 0, 6)); assertEquals((3..8).toList(), HomeTop.firstOf(12, 3, 6))
        assertEquals((6..11).toList(), HomeTop.firstOf(12, 10, 6)); assertEquals(listOf(0, 1, 2), HomeTop.firstOf(3, 2, 6)); assertEquals(emptyList<Int>(), HomeTop.firstOf(0, 0, 6))
    }

    @Test fun playNextAddsTheSongOrTheWholeList() {
        val l = (1..3).map { t(it) }
        fun tile(key: String, start: String? = null) = HomeTop.Tile(key, "k", "t", "", null, { l }, start = start)
        assertEquals(listOf(l[1]), HomeTop.playsNext(tile("song:" + l[1].path, l[1].path), l)); assertEquals(listOf(l[2]), HomeTop.playsNext(tile(l[2].path), l))
        assertEquals(l, HomeTop.playsNext(tile("pl:7"), l)); assertEquals(emptyList<Any>(), HomeTop.playsNext(tile("pl:7"), emptyList()))
    }

    @Test fun thePicksGetRoomForBigLettersButStayARow() {
        assertEquals(84f, HomeTop.pickWidth(1f), .01f); assertEquals(84f, HomeTop.pickWidth(.85f), .01f); assertEquals(117.6f, HomeTop.pickWidth(2f), .01f)
    }
}
