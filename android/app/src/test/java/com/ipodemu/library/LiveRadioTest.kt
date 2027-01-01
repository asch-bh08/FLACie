package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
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
        assertEquals("DAB radio · United Kingdom", t.artist)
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
        // 24 Dec (3w4): an hour of a station, recorded, stood in a mix as one song
        assertEquals(listOf("a", "c"), RadioStations.fromLibrary("hip hop", lib + t("Whole show", "Somebody", "Hip-Hop").copy(durationMs = 3_600_000))!!.songs.map { it.title }.sorted())
        // Start a radio (4d7): what the library has, in the station's order, a song that is there twice only once
        val st = RadioStations.Station("radio:x", "X Radio", 0, listOf("b", "not here", "a", "b").map { RadioStations.Song(it, "Somebody", 1) })
        assertEquals(listOf("b", "a"), com.ipodemu.player.radioQueue(st) { t, _ -> lib.firstOrNull { it.title == t } }.map { it.title })
        // one catalog (4l0): a song that is no file here plays in its own place too; with no way to reach it, what is here plays
        assertEquals(listOf("b", "not here", "a"), com.ipodemu.player.radioQueue(st, { s -> t(s.title, s.artist, "").copy(path = "http://web/" + s.title, source = TrackSource.CLOUD) }) { t, _ -> lib.firstOrNull { it.title == t } }.map { it.title })
        assertEquals(emptyList<Track>(), com.ipodemu.player.radioQueue(null) { _, _ -> null })
    }

    // owner, 13 Dec: "…": the directory files the UK's KISS Dance under Mexico; its .co.uk stream says where it is
    @Test fun a_stream_on_a_countrys_own_address_counts_as_that_country() {
        assertEquals("GB", LiveRadio.addressCountry("https://stream-kiss.hellorayo.co.uk/kissdance.aac"))
        assertEquals("DE", LiveRadio.addressCountry("https://radio.example.de/live"))
        assertEquals("", LiveRadio.addressCountry("https://stream.example.fm/live"))   // .fm .tv .io ... are sold worldwide, not a country's
        assertEquals("", LiveRadio.addressCountry("http://s1.nexuscast.com:8131/;"))
        assertEquals("", LiveRadio.addressCountry("not an address"))
        val s = LiveRadio.parse("""[{"stationuuid":"k","name":"KISS DANCE UK","url_resolved":"https://stream-kiss.hellorayo.co.uk/kissdance.aac","country":"Mexico","countrycode":"MX","lastcheckok":1},
            {"stationuuid":"us","name":"US One","url_resolved":"http://s1.nexuscast.com:8131/;","countrycode":"US","votes":500,"lastcheckok":1}]""")
        assertEquals("GB" to "United Kingdom", s[0].countryCode to s[0].country)
        assertEquals(listOf("k", "us"), LiveRadio.order(s, "GB").map { it.id })
    }

    @Test fun the_stations_row_takes_the_cover_of_the_song_on_air() {
        val on = LiveRadio.asTrack(LiveRadio.parse(json)[0], "https://web.example")
        assertNull(LiveRadio.songArt(on, null))
        assertNull(LiveRadio.songArt(on, LiveRadio.OnAir("", "Back after this")))
        val found = LiveRadio.songArt(on, LiveRadio.OnAir("Nobody", "Unheard of"))
        assertTrue(found != null && found != on.artKey)
        assertEquals("mine", LiveRadio.songArt(on, LiveRadio.OnAir("Nobody", "Unheard of")) { _, _ -> on.copy(artKey = "mine") })
    }

    @Test fun the_song_on_air_splits_into_artist_and_title() {
        assertEquals(LiveRadio.OnAir("Madonna", "Angel"), LiveRadio.splitOnAir("Madonna - Angel"))
        assertEquals(LiveRadio.OnAir("Calvin Harris", "Feel So Close - Radio Edit"), LiveRadio.splitOnAir("Calvin Harris - Feel So Close - Radio Edit"))
        assertEquals(LiveRadio.OnAir("", "KISS DANCE UK"), LiveRadio.splitOnAir("KISS DANCE UK"))
        assertEquals(null, LiveRadio.splitOnAir("  "))
    }

    @Test fun the_servers_now_answer() {
        assertEquals(LiveRadio.OnAir("Madonna", "Angel"), LiveRadio.parseNow("""{"artist":"Madonna","title":"Angel"}"""))
        // the catalog's cover of the song on air, for the lock screen and the notification (owner, 13 Dec: "…")
        assertEquals(LiveRadio.OnAir("Kolter", "Trapped", "https://cdn/x.jpg"), LiveRadio.parseNow("""{"artist":"Kolter","title":"Trapped","art":"/art/k","artUrl":"https://cdn/x.jpg"}"""))
        assertEquals(null, LiveRadio.parseNow(""))   // 204: the station hasn't said
        assertEquals(null, LiveRadio.parseNow("""{"artist":"","title":""}"""))
        assertEquals(null, LiveRadio.parseNow("not json"))
    }

    @Test fun the_servers_station_lists_read_back() {
        // GET /api/radio/live: quality as words; GET /api/radio/saved: codec and bitrate
        val listed = LiveRadio.parseStations("""[{"id":"a","name":"KISS","url":"https://k.co.uk/x","favicon":"f","tags":["dance","pop"],"country":"United Kingdom","countryCode":"GB","language":"english","quality":"AAC 127 kbps"}]""")
        assertEquals("AAC", listed[0].codec); assertEquals(127, listed[0].bitrate); assertEquals("AAC 127 kbps", listed[0].quality)
        assertEquals(listOf("dance", "pop"), listed[0].tags)
        val saved = LiveRadio.parseStations("""[{"id":"b","name":"FIP","url":"https://fip/live","favicon":"","tags":["jazz"],"country":"France","countryCode":"FR","language":"french","codec":"MP3","bitrate":192,"votes":5}]""")
        assertEquals("MP3 192 kbps", saved[0].quality); assertEquals(5, saved[0].votes)
        assertEquals(saved, LiveRadio.parseStations(LiveRadio.toJson(saved)))
        assertEquals(emptyList<LiveRadio.Station>(), LiveRadio.parseStations("oops"))
    }

    @Test fun quality_words_split() {
        assertEquals("AAC" to 127, LiveRadio.splitQuality("AAC 127 kbps"))
        assertEquals("MP3" to 0, LiveRadio.splitQuality("MP3"))
        assertEquals("" to 128, LiveRadio.splitQuality("128 kbps"))
        assertEquals("" to 0, LiveRadio.splitQuality(""))
    }

    @Test fun a_station_plays_through_the_server_when_there_is_one() {
        val st = LiveRadio.parse(json)[0]
        val t = LiveRadio.asTrack(st, "https://web.example/")
        assertEquals("https://web.example/api/radio/live/a1", t.path)
        assertTrue(LiveRadio.isLive(t))
        assertEquals("a1", LiveRadio.idOf(t.path))
        assertEquals(null, LiveRadio.idOf("https://x/cap.mp3"))
        assertEquals("a1", LiveRadio.idOf("https://web.example/api/radio/live/a1/now"))
    }

    // owner, 17 Dec (2a2): "…": a song with no cover found, and a station with no logo, were an empty box
    @Test fun a_station_always_has_something_to_stand_in_for_a_cover() {
        val st = LiveRadio.parse(json)[0]
        val on = LiveRadio.asTrack(st, "https://web.example"); val song = LiveRadio.withStandIn(LiveRadio.display(on, LiveRadio.OnAir("Nobody", "Unheard of")), on)
        assertEquals("Capital London", LiveRadio.standIn(song.artKey)!!.name); assertEquals(st.favicon, LiveRadio.standIn(song.artKey)!!.logo)
        val bare = LiveRadio.withStandIn(LiveRadio.asTrack(st.copy(favicon = ""), "https://web.example"))
        assertEquals("Capital London", LiveRadio.standIn(bare.artKey)!!.name); assertEquals("", LiveRadio.standIn(bare.artKey)!!.logo)
        assertEquals("a song of your own is left alone", null, LiveRadio.standIn("jfabc"))
        val mine = LiveRadio.asTrack(st).copy(album = "A", durationMs = 1000L); assertEquals(mine, LiveRadio.withStandIn(mine))
    }

    @Test fun the_song_on_air_shows_as_the_track() {
        val t = LiveRadio.asTrack(LiveRadio.parse(json)[0], "https://web.example")
        val d = LiveRadio.display(t, LiveRadio.OnAir("Madonna", "Angel"))
        assertEquals("Angel", d.title); assertEquals("Madonna", d.artist); assertEquals(t.path, d.path)
        assertEquals(CoverLookup.key("Madonna", "", "Angel"), d.artKey)
        assertTrue(LiveRadio.isLive(d))
        assertEquals("Capital London", LiveRadio.stationName(d))
        // a slogan with no artist: the station stays the artist line, its own logo the cover
        val s = LiveRadio.display(t, LiveRadio.OnAir("", "Non-stop hits"))
        assertEquals("Non-stop hits", s.title); assertEquals(t.artKey, s.artKey)
        assertEquals(t, LiveRadio.display(t, null))
        assertEquals("Capital London", LiveRadio.stationName(t))
    }

    @Test fun what_is_heard_comes_with_its_place_in_the_stream() {
        val n = LiveRadio.parseNow("""{"artist":"MK","title":"Choice","on":"song","songAt":-12.5,"quietAt":null,"adNext":true,"nextAt":88.0}""")!!
        assertEquals(-12.5, n.songAt!!, 0.0); assertNull(n.quietAt); assertTrue(n.adNext); assertEquals(88.0, n.nextAt!!, 0.0)
    }

    @Test fun adverts_are_said_as_an_ad_break_not_the_last_song() {
        val t = LiveRadio.asTrack(LiveRadio.parse(json)[0], "https://web.example")
        val n = LiveRadio.parseNow("""{"artist":"","title":"","on":"ad","quietAt":0.0}""")!!
        val d = LiveRadio.display(t, n)
        assertEquals("Ad break", d.title); assertEquals(t.artist, d.artist); assertEquals(t.artKey, d.artKey); assertEquals("Capital London", LiveRadio.stationName(d))
        assertEquals("Presenter talking", n.copy(on = "talk").says); assertNull(n.copy(on = "").says)
        assertEquals("nothing sure to say: the station", t, LiveRadio.display(t, n.copy(on = "")))
        assertNull(LiveRadio.parseNow("""{"artist":"","title":""}"""))
    }

    @Test fun each_players_stream_has_its_own_name() {
        val t = LiveRadio.asTrack(LiveRadio.parse(json)[0], "https://web.example")
        assertEquals(t.path + "?p=ab12", LiveRadio.streamUrl(t.path, "ab12"))
        assertEquals(LiveRadio.idOf(t.path), LiveRadio.idOf(LiveRadio.streamUrl(t.path, "ab12")))
        assertEquals("straight from the station: as it is", "https://x.test/k", LiveRadio.streamUrl("https://x.test/k", "ab12"))
    }

    @Test fun a_song_on_air_you_have_shows_your_own_copys_cover() {
        // queue 1g2: the cover lookup can find nothing for the song on air; your own copy's cover is sure
        val t = LiveRadio.asTrack(LiveRadio.parse(json)[0], "https://web.example")
        val mine = t.copy(path = "/lib/angel.flac", title = "Angel", artist = "Madonna", artKey = "own-cover")
        val d = LiveRadio.display(t, LiveRadio.OnAir("Madonna", "Angel")) { title, artist -> if (title == "Angel" && artist == "Madonna") mine else null }
        assertEquals("own-cover", d.artKey); assertEquals(t.path, d.path)
        assertEquals(CoverLookup.key("Madonna", "", "Angel"), LiveRadio.display(t, LiveRadio.OnAir("Madonna", "Angel")) { _, _ -> null }.artKey)
    }

    // 28 Dec: the bar said the song on air twice, "Song 8" over "ON AIR Song 8 · ...", and its artist not at all
    @Test fun the_bar_names_the_artist_and_the_station_under_the_song_on_air() {
        val on = LiveRadio.OnAir("Artist 008", "Song 8")
        assertEquals("Artist 008 · KISS", LiveRadio.underSong("Song 8", on, "KISS"))
        assertEquals("KISS", LiveRadio.underSong("Song 8", on.copy(artist = ""), "KISS"))
        assertEquals("the station is the title: the whole song under it, as before", "", LiveRadio.underSong("KISS", on, "KISS"))
        assertEquals("", LiveRadio.underSong("KISS", null, "KISS"))
    }

    // 4l9: what the stations play now and had on, as the server tells it; a station it can't tell of is not in the answer, and nothing is made up for it
    @Test fun what_stations_play_now_and_had_on_is_only_what_the_server_knows() {
        val now = LiveRadio.parsePlaying("""{"a":{"artist":"MK","title":"Choice","art":null,"artUrl":"https://x.test/c.jpg","ago":0},"b":{"artist":"","title":"The news"},"c":null}""")
        assertEquals(setOf("a"), now.keys); assertEquals("Choice · MK", now["a"]!!.words); assertEquals("https://x.test/c.jpg", now["a"]!!.artUrl)
        assertTrue(LiveRadio.parsePlaying("").isEmpty())
        val was = LiveRadio.parseWas("""[{"artist":"MK","title":"17","artUrl":null,"ago":4},{"artist":"Adele","title":"Hello","ago":61}]""")
        assertEquals(listOf("17", "Hello"), was.map { it.title }); assertEquals("", was[0].artUrl)
        assertEquals(listOf("4 minutes ago", "1 hour ago"), was.map { LiveRadio.agoWords(it.ago) })
        assertEquals(listOf("just now", "1 minute ago", "2 hours ago"), listOf(0, 1, 125).map(LiveRadio::agoWords))
    }
}
