package com.ipodemu.playback

import com.ipodemu.library.Group
import com.ipodemu.library.LyricLine
import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CarActionsTest {
    // owner, 26 Nov: every button the car has (talk, heart, shuffle, DJ, repeat); the most used first, as the car's bar shows the first few and the rest under "more".
    // owner, 13 Dec (queue 1d0): "start radio from this song" joins them, after shuffle
    @Test fun the_mic_is_first_then_heart_shuffle_radio_dj_and_repeat() {
        assertEquals(listOf(CarActions.Id.TALK, CarActions.Id.FAVORITE, CarActions.Id.SHUFFLE, CarActions.Id.RADIO, CarActions.Id.DJ, CarActions.Id.REPEAT), CarActions.order(car = true, carDj = true, speedButton = true))
    }

    @Test fun never_more_than_six_buttons() {
        for (car in listOf(true, false)) for (dj in listOf(true, false)) for (speed in listOf(true, false)) for (live in listOf(true, false))
            assertTrue(CarActions.order(car, dj, speed, live).size <= CarActions.MAX)
        assertEquals(6, CarActions.MAX)
    }

    @Test fun in_the_car_without_the_dj_the_heart_and_shuffle_lead() {
        assertEquals(listOf(CarActions.Id.FAVORITE, CarActions.Id.SHUFFLE, CarActions.Id.RADIO, CarActions.Id.REPEAT), CarActions.order(car = true, carDj = false, speedButton = false))
        assertEquals(CarActions.Id.SPEED, CarActions.order(true, false, true).last())
    }

    @Test fun without_a_car_the_old_buttons_stay_and_speed_only_when_asked() {
        assertEquals(listOf(CarActions.Id.REPEAT, CarActions.Id.FAVORITE, CarActions.Id.SHUFFLE), CarActions.order(false, false, false))
        assertEquals(CarActions.Id.SPEED, CarActions.order(false, false, true).last())
    }

    // live radio (the Now Playing bar's rule, queue 1c9): no shuffle, repeat or speed; Next station and save the station instead
    @Test fun live_radio_has_next_station_and_save_station_only() {
        assertEquals(listOf(CarActions.Id.TALK, CarActions.Id.NEXT_STATION, CarActions.Id.SAVE_STATION), CarActions.order(car = true, carDj = true, speedButton = true, live = true))
        assertEquals(listOf(CarActions.Id.NEXT_STATION, CarActions.Id.SAVE_STATION), CarActions.order(car = true, carDj = false, speedButton = false, live = true))
        // the phone's notification player has them too, as the Now Playing bar (owner, 13 Dec, 1d0: "and the mini palyer")
        assertEquals(listOf(CarActions.Id.NEXT_STATION, CarActions.Id.SAVE_STATION), CarActions.order(car = false, carDj = false, speedButton = true, live = true))
        assertEquals("Save station", CarActions.saveStationName(false)); assertEquals("Station saved", CarActions.saveStationName(true))
        assertEquals("Next station", CarActions.NEXT_STATION_NAME); assertEquals("Start radio from this song", CarActions.RADIO_NAME)
    }

    // no seek on live radio: the car draws no seek bar it can't use
    @Test fun live_radio_cannot_be_seeked_but_still_changes_station() {
        val live = CarActions.commands(live = true); val song = CarActions.commands(live = false)
        assertTrue(androidx.media3.common.Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM in song)
        assertTrue(androidx.media3.common.Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM !in live)
        assertTrue(androidx.media3.common.Player.COMMAND_SEEK_TO_NEXT in live && androidx.media3.common.Player.COMMAND_SEEK_TO_PREVIOUS in live && androidx.media3.common.Player.COMMAND_PLAY_PAUSE in live)
        assertEquals(song - androidx.media3.common.Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM, live)
    }

    // owner, 26 Nov: a button's name says its state, so the car's long-press and the voice assistant read it
    @Test fun every_button_name_says_its_state() {
        assertEquals("Shuffle: on", CarActions.shuffleName(true)); assertEquals("Shuffle: off", CarActions.shuffleName(false))
        assertEquals("Repeat: off", CarActions.repeatName(RepeatCycle.OFF)); assertEquals("Repeat: all", CarActions.repeatName(RepeatCycle.ALL)); assertEquals("Repeat: one", CarActions.repeatName(RepeatCycle.ONE))
        assertEquals("Liked: on", CarActions.favouriteName(true)); assertEquals("Liked: off", CarActions.favouriteName(false))
        assertEquals("DJ: on", CarActions.djName(true)); assertEquals("DJ: off", CarActions.djName(false))
    }

    @Test fun every_state_has_its_own_car_icon() {
        val all = listOf(true, false).flatMap { listOf(CarActions.shuffleIcon(it), CarActions.favouriteIcon(it), CarActions.djIcon(it)) } +
            listOf(RepeatCycle.OFF, RepeatCycle.ALL, RepeatCycle.ONE).map { CarActions.repeatIcon(it) }
        assertEquals(all.size, all.toSet().size)
        for (n in all) assertTrue("$n missing", java.io.File("src/main/res/drawable/$n.xml").exists())
    }

    @Test fun skip_previous_and_next_slots_are_reserved() {
        assertEquals(2, CarActions.SLOT_RESERVATION_KEYS.size)
        assertTrue(CarActions.SLOT_RESERVATION_KEYS.any { it.endsWith("ACTION_SKIP_TO_PREVIOUS") })
        assertTrue(CarActions.SLOT_RESERVATION_KEYS.any { it.endsWith("ACTION_SKIP_TO_NEXT") })
    }

    @Test fun every_car_button_has_a_large_simple_icon() {
        for (n in listOf("ic_car_mic", "ic_car_mic_on", "ic_car_heart", "ic_car_heart_on", "ic_car_shuffle_on", "ic_car_shuffle_off", "ic_car_dj_on", "ic_car_dj_off", "ic_car_repeat", "ic_car_repeat_one", "ic_car_repeat_off")) {
            val f = java.io.File("src/main/res/drawable/$n.xml")
            assertTrue("$n missing", f.exists())
            assertTrue("$n should be 48dp", f.readText().contains("android:width=\"48dp\""))
        }
    }

    @Test fun a_caption_changes_the_line_at_most_every_two_seconds() {
        val g = CarActions.Gate()
        assertEquals("one", g.show("one", 10_000))
        assertEquals("one", g.show("two", 11_000))
        assertEquals(1_000L, g.waitMs("two", 11_000))
        assertEquals("two", g.show("two", 12_000))
        assertEquals(0L, g.waitMs("two", 12_000))
    }

    @Test fun when_the_dj_stops_the_artist_comes_back_after_the_gap() {
        val g = CarActions.Gate()
        g.show("hello", 0)
        assertEquals("hello", g.show(null, 500))
        assertNull(g.show(null, 2_000))
    }

    @Test fun the_first_line_is_never_held() {
        assertEquals("hi", CarActions.Gate().show("hi", 0))
    }

    @Test fun the_caption_beats_the_lyric_and_the_lyric_needs_its_setting() {
        assertEquals("DJ says", CarActions.artistLine("DJ says", "la la", true))
        assertEquals("DJ says", CarActions.artistLine("DJ says", "la la", false))
        assertEquals("la la", CarActions.artistLine(null, "la la", true))
        assertNull(CarActions.artistLine(null, "la la", false))
        assertNull(CarActions.artistLine("", "  ", true))
    }

    private val lines = listOf(LyricLine(1_000, "one"), LyricLine(5_000, " two "), LyricLine(9_000, "three"))

    @Test fun the_lyric_line_follows_the_position() {
        assertNull(CarActions.lyricAt(lines, true, 0))
        assertEquals("one", CarActions.lyricAt(lines, true, 1_000))
        assertEquals("two", CarActions.lyricAt(lines, true, 4_800))
        assertEquals("three", CarActions.lyricAt(lines, true, 60_000))
        assertNull(CarActions.lyricAt(lines, false, 6_000))
    }

    @Test fun the_next_lyric_is_due_in_time() {
        assertEquals(750L, CarActions.untilNextLine(lines, true, 0))
        assertEquals(3_750L, CarActions.untilNextLine(lines, true, 1_000))
        assertEquals(1_875L, CarActions.untilNextLine(lines, true, 1_000, speed = 2f))
        assertNull(CarActions.untilNextLine(lines, true, 9_000))
        assertNull(CarActions.untilNextLine(lines, false, 0))
    }

    private fun t(n: Int) = Track(
        path = "http://jf/$n", title = "Song $n", artist = "Ar", album = "Al$n", albumArtist = "Ar", genre = "", trackNo = n, discNo = 1,
        durationMs = 1000, year = 0, isMusic = true, artKey = "k$n", mtime = 0, size = 0, source = TrackSource.JELLYFIN)
    private val songs = (1..6).map { t(it) }
    private val src = object : BrowseSource {
        override fun recent() = songs.take(3); override fun favorites() = songs.take(2); override fun downloaded() = emptyList<Track>()
        override fun playlists() = listOf("a" to "Pop", "b" to "Rock"); override fun playlistTracks(id: String) = songs
        override fun albums() = songs.groupBy { it.albumKey }.map { (_, v) -> Group(v[0].album, v, v[0].artKey) }
        override fun artists() = listOf(Group("Ar", songs, "k1")); override fun search(query: String) = songs
        override fun allSongs() = songs
    }

    @Test fun playlists_albums_and_artists_browse_as_grids() {
        for (tab in listOf(BrowseTree.PLAYLISTS, BrowseTree.ALBUMS, BrowseTree.ARTISTS)) {
            // Albums and Artists sit in the Library tab since the car got Radio (queue 1d0)
            assertTrue("$tab tab", (BrowseTree.root() + BrowseTree.children(BrowseTree.LIBRARY, 0, 100, src)).first { it.id == tab }.grid)
            val kids = BrowseTree.children(tab, 0, 100, src)
            assertTrue(kids.isNotEmpty()); assertTrue("$tab children", kids.all { it.grid && it.browsable })
        }
    }

    @Test fun every_song_plays_within_two_taps_of_a_tab() {
        val tabs = BrowseTree.root()
        assertTrue(tabs.size <= 4)
        // taps from a tab's own screen: open a list (1), then its Play all, Shuffle or a song (2); nothing opens a third level
        fun levels(id: String): Int = 1 + (BrowseTree.children(id, 0, 100, src).filter { it.browsable }.maxOfOrNull { levels(it.id) } ?: 0)
        // Library is a list of Albums, Artists and the rest (queue 1d0), so an album's songs are one tap further there than in the old Albums tab
        for (tab in tabs) assertTrue("${tab.id} is deeper than it should be", levels(tab.id) <= if (tab.id == BrowseTree.LIBRARY) 3 else 2)
        for (id in listOf("pl:a", "al:" + songs[0].albumKey, "ar:Ar")) assertEquals(listOf("all:$id", "shuf:$id"), BrowseTree.children(id, 0, 100, src).take(2).map { it.id })
    }

    @Test fun theHeartWithNothingPlayingSaysLikedSongsNotFavourite() {
        // owner, 17 Dec (2b7): Favourites is called Liked songs everywhere; the car's note was missed
        assertEquals("Nothing playing to like", CarActions.nothingToLike)
        assertTrue(java.io.File("src/main/java/com/ipodemu/playback/PlaybackService.kt").readText().contains("CarActions.nothingToLike"))
    }
}
