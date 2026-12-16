package com.ipodemu.playback

import com.ipodemu.library.LiveRadio
import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Radio ad breaks, as the web's (PlayerBar.AdBreak): one of your songs over the adverts, then always back to the station (owner, 14 + 16 Dec; 1t0, 1u0). */
class AdBreakTest {
    private fun song(title: String, artist: String) = Track(path = "/m/$title.flac", title = title, artist = artist, album = "A", albumArtist = artist, genre = "", trackNo = 1, discNo = 1,
        durationMs = 200_000, year = 2000, isMusic = true, artKey = null, mtime = 0, size = 1, source = TrackSource.JELLYFIN)
    private val station = LiveRadio.asTrack(LiveRadio.Station("k", "KISS DANCE UK: The biggest anthems", "https://x.test/k", "", listOf("dance"), "United Kingdom", "GB", "english", "AAC", 128, 1), "https://web.example")
    private val choice = song("Choice", "MK"); private val other = song("17", "MK"); private val stranger = song("Hello", "Adele")
    private val lib = listOf(choice, other, stranger)
    private fun breaks() = AdBreak(find = { t, a -> lib.firstOrNull { it.title == t && it.artist == a } }, all = { lib }, pick = { 0 })
    private fun on(title: String, artist: String = "MK", adNext: Boolean = false) = LiveRadio.OnAir(artist, title, on = "song", adNext = adNext)
    private val ad = LiveRadio.OnAir("", "", on = "ad", quietAt = 100.0)

    @Test fun an_advert_is_covered_at_once_by_a_song_the_station_played() {
        val b = breaks(); b.heard(station, on("Choice"), 50.0)
        assertEquals(AdBreak.Act.COVER, b.heard(station, ad, 100.2))
        assertEquals(choice, b.plan!!.song)
    }

    @Test fun the_song_is_chosen_while_the_advert_is_still_on_its_way() {
        val b = breaks()
        assertEquals(AdBreak.Act.NONE, b.heard(station, on("Choice"), 50.0))
        assertEquals(AdBreak.Act.READY, b.heard(station, on("Choice", adNext = true), 95.0))
        val planned = b.plan!!.song
        assertEquals(AdBreak.Act.COVER, b.heard(station, ad, 100.2)); assertEquals(planned, b.plan!!.song)
    }

    @Test fun no_name_and_no_word_why_waits_eight_seconds() {
        val b = breaks(); b.heard(station, on("Choice"), 50.0)
        val quiet = LiveRadio.OnAir("", "", on = "", quietAt = 100.0)
        assertEquals(AdBreak.Act.READY, b.heard(station, quiet, 106.0))
        assertEquals(AdBreak.Act.COVER, b.heard(station, quiet, 108.0))
    }

    @Test fun a_presenter_or_a_jingle_is_the_station_not_a_break() {
        val b = breaks(); b.heard(station, on("Choice"), 50.0)
        for (k in listOf("talk", "jingle")) assertEquals(AdBreak.Act.NONE, b.heard(station, LiveRadio.OnAir("", "", on = k, quietAt = 100.0), 130.0))
    }

    @Test fun one_song_a_break_then_another_of_the_artists_next_time() {
        val b = breaks(); b.heard(station, on("Choice"), 50.0)
        assertEquals(AdBreak.Act.COVER, b.heard(station, ad, 100.2)); b.covering()
        assertEquals("the same break", AdBreak.Act.NONE, b.heard(station, ad, 130.0))
        b.heard(station, on("Choice"), 150.0)
        assertEquals(AdBreak.Act.COVER, b.heard(station, ad, 200.0)); assertEquals("not the same song twice", other, b.plan!!.song)
    }

    @Test fun nothing_of_yours_by_those_artists_leaves_the_adverts_on() {
        val b = breaks(); b.heard(station, on("Unknown", "Nobody"), 50.0)
        assertEquals(AdBreak.Act.NONE, b.heard(station, ad, 100.2)); assertNull(b.plan)
    }

    @Test fun the_break_always_ends_at_the_station() {
        val b = breaks(); b.heard(station, on("Choice"), 50.0); b.heard(station, ad, 100.2); b.covering()
        assertEquals(AdBreak.Then.NONE, b.started(choice))
        assertEquals("Autoplay or the queue came next: back to the station", AdBreak.Then.GO_BACK, b.started(stranger))
        assertEquals(AdBreak.Then.IS_BACK, b.started(station))
        assertEquals("over", AdBreak.Then.NONE, b.started(stranger))
    }

    @Test fun something_else_chosen_by_the_person_is_left_alone() {
        val b = breaks(); b.heard(station, on("Choice"), 50.0); b.heard(station, ad, 100.2); b.covering(); b.started(choice)
        b.cancel()
        assertEquals(AdBreak.Then.NONE, b.started(stranger))
    }

    @Test fun the_next_look_comes_when_what_is_heard_changes() {
        assertEquals(4_000L, AdBreak.lookAgainMs(on("Choice"), 50.0))
        assertEquals(1_650L, AdBreak.lookAgainMs(on("Choice").copy(nextAt = 51.5), 50.0))
        assertEquals("never in a tight loop", 400L, AdBreak.lookAgainMs(on("Choice").copy(nextAt = 49.0), 50.0))
        assertEquals("eight seconds of quiet", 1_150L, AdBreak.lookAgainMs(LiveRadio.OnAir("", "", on = "", quietAt = 43.0), 50.0))
    }
}
