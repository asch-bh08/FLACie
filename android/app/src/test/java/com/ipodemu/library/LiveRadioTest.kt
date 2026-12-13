package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The same stations as the web's LiveRadioTests (owner, 12 Dec: real live radio, near you first, with filters). */
class LiveRadioTest {
    private val json = """
    [
      {"stationuuid":"a1","name":"  Capital London ","url":"http://x/cap","url_resolved":"https://x/cap.mp3","favicon":"https://cap/i.png",
       "tags":"pop,hits,top 40","country":"The United Kingdom Of Great Britain And Northern Ireland","countrycode":"GB","language":"english","codec":"MP3","bitrate":128,"votes":900,"lastcheckok":1},
      {"stationuuid":"b2","name":"Radio FIP","url_resolved":"https://fip/live","favicon":"","tags":"jazz,eclectic","country":"France","countrycode":"FR","language":"french","codec":"AAC","bitrate":192,"votes":5000,"lastcheckok":1},
      {"stationuuid":"c3","name":"Dead FM","url_resolved":"http://dead","countrycode":"GB","lastcheckok":0},
      {"stationuuid":"d4","name":"BBC Radio 6 Music","url_resolved":"http://bbc6/aac","tags":"indie,alternative","country":"The United Kingdom Of Great Britain And Northern Ireland","countrycode":"GB","language":"english","codec":"AAC","bitrate":320,"votes":2000,"lastcheckok":1},
      {"stationuuid":"h5","name":"HLS One","url_resolved":"https://h/x.m3u8","countrycode":"GB","hls":1,"lastcheckok":1},
      {"stationuuid":"e5","name":"Capital London","url_resolved":"https://x/cap2.mp3","countrycode":"GB","votes":3,"lastcheckok":1}
    ]
    """

    @Test fun parses_working_stations_with_tidy_fields() {
        val s = LiveRadio.parse(json)
        assertEquals(listOf("a1", "b2", "d4"), s.map { it.id })
        assertEquals("Capital London", s[0].name)
        assertEquals("https://x/cap.mp3", s[0].url)
        assertEquals(listOf("pop", "hits", "top 40"), s[0].tags)
        assertEquals("United Kingdom", s[0].country)
        assertEquals("MP3 128 kbps", s[0].quality)
    }

    @Test fun near_you_first_then_most_liked() =
        assertEquals(listOf("d4", "a1", "b2"), LiveRadio.order(LiveRadio.parse(json), "gb").map { it.id })

    @Test fun filters() {
        val s = LiveRadio.parse(json)
        assertEquals(listOf("b2"), LiveRadio.filter(s, tag = "Jazz").map { it.id })
        assertEquals(listOf("d4"), LiveRadio.filter(s, query = "6 music").map { it.id })
    }

    @Test fun country_from_the_device_language() {
        assertEquals("GB", LiveRadio.countryFromLocale("en-GB"))
        assertEquals("US", LiveRadio.countryFromLocale("en_US"))
        assertEquals("", LiveRadio.countryFromLocale("en"))
    }

    @Test fun the_search_address() {
        val u = LiveRadio.searchPath("GB", tag = "jazz", name = "fm & co")
        assertTrue(u.startsWith("/json/stations/search?"))
        assertTrue(u.contains("countrycode=GB")); assertTrue(u.contains("hidebroken=true")); assertTrue(u.contains("tag=jazz")); assertTrue(u.contains("name=fm%20%26%20co"))
    }

    @Test fun a_station_plays_as_an_endless_track() {
        val t = LiveRadio.asTrack(LiveRadio.parse(json)[0])
        assertEquals("https://x/cap.mp3", t.path)
        assertEquals("Live radio · United Kingdom", t.artist)
        assertEquals(0L, t.durationMs)
        assertTrue(LiveRadio.isLive(t))
        assertFalse(LiveRadio.isLive(t.copy(album = "x")))
    }

    @Test fun a_station_from_the_library() {
        fun t(title: String, artist: String, genre: String) = Track("/l/$title", title, artist, "Al", artist, genre, 1, 1, 1000, 2000, true, null, 0, 0, TrackSource.JELLYFIN)
        val lib = listOf(t("a", "Drake", "Hip-Hop"), t("b", "Other", "Rock"), t("c", "Future", "Hip-Hop"), t("d", "Drake", "R&B"))
        val hh = RadioStations.fromLibrary("hip hop", lib)!!
        assertEquals("Hip Hop Radio", hh.name)
        assertEquals(listOf("a", "c"), hh.songs.map { it.title }.sorted())
        assertEquals(listOf("a", "d"), RadioStations.fromLibrary("drake", lib)!!.songs.map { it.title }.sorted())
        assertEquals(null, RadioStations.fromLibrary("jazz", lib))
    }
}
