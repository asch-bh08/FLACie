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
    private val lib = listOf(choice, other, stranger, song("Body 2 Body", "MK"))
    private fun breaks(lately: Set<String> = emptySet()) = AdBreak(find = { t, a -> lib.firstOrNull { it.title == t && it.artist == a } }, all = { lib }, lately = { lately }, pick = { 0 })
    private fun on(title: String, artist: String = "MK", adNext: Boolean = false) = LiveRadio.OnAir(artist, title, on = "song", adNext = adNext)
    private val ad = LiveRadio.OnAir("", "", on = "ad", quietAt = 100.0)

    @Test fun an_advert_is_covered_at_once_by_another_song_of_an_artist_the_station_played() {
        val b = breaks(); b.heard(station, on("Choice"), 50.0)
        assertEquals(AdBreak.Act.COVER, b.heard(station, ad, 100.2))
        assertEquals("never the song the station just played", other, b.plan!!.song)
    }

    // owner, 17 Dec (2a4): "…"
    @Test fun the_song_everyone_else_has_takes_the_place_of_mine() {
        val b = breaks(); b.heard(station, on("Choice"), 50.0); b.heard(station, ad, 100.2)
        b.plan!!.song = stranger; b.covering()
        assertEquals(stranger, b.cover); assertEquals("its own song starting is not the end of the break", AdBreak.Then.NONE, b.started(stranger))
        val more = (b.tick(190.0, 200.0, false) as AdBreak.Tick.More).song; b.moreIs(other)
        assertEquals(AdBreak.Then.NONE, b.started(other)); assertEquals(other, b.cover); assert(more != stranger)
    }

    // owner, 17 Dec (2a3): "…"
    @Test fun gone_back_too_soon_the_same_song_can_be_had_again() {
        val b = covering(); val was = b.cover
        assertEquals(AdBreak.Then.IS_BACK, b.started(station)); assertEquals(station, b.advertsOn)
        assertEquals(AdBreak.Act.NONE, b.heard(station, ad, 130.0)); assertEquals(station, b.advertsOn)
        assertEquals(was, b.again(station)!!.song)
        b.covering(); b.started(was!!); assertNull(b.advertsOn)
        val c = covering(); c.started(station); c.heard(station, on("Choice 2"), 160.0); assertNull("its music is back", c.advertsOn)
        val d = covering(); d.tick(185.0, 200.0, true); d.started(station); assertNull("gone back to at the end of the break", d.advertsOn)
    }

    @Test fun the_song_is_chosen_while_the_advert_is_still_on_its_way() {
        val b = breaks()
        assertEquals(AdBreak.Act.NONE, b.heard(station, on("Choice"), 50.0))
        assertEquals(AdBreak.Act.READY, b.heard(station, on("Choice", adNext = true), 95.0))
        val planned = b.plan!!.song
        assertEquals(AdBreak.Act.COVER, b.heard(station, ad, 100.2)); assertEquals(planned, b.plan!!.song)
    }

    @Test fun no_name_and_no_word_why_is_talk_for_twenty_five_seconds_as_on_the_web() {
        val b = breaks(); b.heard(station, on("Choice"), 50.0)
        val quiet = LiveRadio.OnAir("", "", on = "", quietAt = 100.0)
        assertEquals(AdBreak.Act.READY, b.heard(station, quiet, 124.0))
        assertEquals(AdBreak.Act.COVER, b.heard(station, quiet, 125.0))
    }

    @Test fun a_station_whose_quiets_are_always_breaks_is_waited_for_less() {
        val b = breaks(); b.heard(station, on("Choice"), 50.0)
        val quiet = LiveRadio.OnAir("", "", on = "", quietAt = 100.0, wait = 8.0)
        assertEquals(AdBreak.Act.READY, b.heard(station, quiet, 107.0))
        assertEquals(AdBreak.Act.COVER, b.heard(station, quiet, 108.0))
        assertEquals(1150L, AdBreak.lookAgainMs(quiet, 107.0))
        assertEquals(8.0, LiveRadio.parseNow("""{"artist":"","title":"","on":"ad","quietAt":0.0,"wait":8}""")!!.wait, 0.0)
        assertEquals(25.0, LiveRadio.parseNow("""{"artist":"","title":"","on":"ad","quietAt":0.0}""")!!.wait, 0.0)
    }

    @Test fun a_presenter_or_a_jingle_is_the_station_not_a_break() {
        val b = breaks(); b.heard(station, on("Choice"), 50.0)
        for (k in listOf("talk", "jingle")) assertEquals(AdBreak.Act.NONE, b.heard(station, LiveRadio.OnAir("", "", on = k, quietAt = 100.0), 130.0))
    }

    // 27 Dec (4m4): stations name nothing for ten minutes after their adverts, and the next ones were heard
    @Test fun the_radio_without_a_name_ends_the_break_so_the_next_adverts_are_covered() {
        val b = breaks(); b.heard(station, on("Choice"), 50.0)
        assertEquals(AdBreak.Act.COVER, b.heard(station, ad, 100.2)); b.covering(); b.tick(185.0, 200.0, true); b.started(station)
        fun talk(at: Double) = b.heard(station, LiveRadio.OnAir("", "", on = "talk", quietAt = 220.0), at)
        talk(221.0); assertEquals("a blink between two adverts is the same break", AdBreak.Act.NONE, b.heard(station, ad, 224.0))
        talk(230.0); talk(234.0); talk(238.0)
        assertEquals(AdBreak.Act.COVER, b.heard(station, LiveRadio.OnAir("", "", on = "ad", quietAt = 600.0), 600.2))
    }

    @Test fun one_song_a_break_then_another_of_the_artists_next_time() {
        val b = breaks(); b.heard(station, on("Choice"), 50.0)
        assertEquals(AdBreak.Act.COVER, b.heard(station, ad, 100.2)); b.covering()
        assertEquals("the same break", AdBreak.Act.NONE, b.heard(station, ad, 130.0))
        b.heard(station, on("Choice"), 150.0)
        assertEquals(AdBreak.Act.COVER, b.heard(station, ad, 200.0)); assertEquals("not the same song twice", "Body 2 Body", b.plan!!.song.title)
    }

    @Test fun nothing_heard_yet_or_nothing_like_it_still_has_a_song() {
        val b = breaks(); assertEquals("tuned in to adverts", AdBreak.Act.COVER, b.heard(station, ad, 3.0))
        val beat = song("Beat", "Someone").copy(genre = "Dance & House")
        val c = AdBreak(find = { _, _ -> null }, all = { lib + beat }, pick = { 0 }); c.heard(station, ad, 3.0)
        assertEquals("a dance station", beat, c.plan!!.song)
        val d = AdBreak(find = { _, _ -> null }, all = { lib }, played = { setOf(stranger.path) }, pick = { 0 }); d.heard(station, on("Unknown", "Nobody"), 50.0); d.heard(station, ad, 100.2)
        assertEquals("one this person plays", stranger, d.plan!!.song)
        val none = AdBreak(find = { _, _ -> null }, all = { emptyList() }); assertEquals(AdBreak.Act.NONE, none.heard(station, ad, 3.0)); assertNull(none.plan)
    }

    @Test fun the_break_always_ends_at_the_station() {
        val b = breaks(); b.heard(station, on("Choice"), 50.0); b.heard(station, ad, 100.2); b.covering()
        assertEquals(AdBreak.Then.NONE, b.started(other))
        assertEquals("Autoplay or the queue came next: back to the station", AdBreak.Then.GO_BACK, b.started(stranger))
        assertEquals(AdBreak.Then.IS_BACK, b.started(station))
        assertEquals("over", AdBreak.Then.NONE, b.started(stranger))
    }

    @Test fun something_else_chosen_by_the_person_is_left_alone() {
        val b = breaks(); b.heard(station, on("Choice"), 50.0); b.heard(station, ad, 100.2); b.covering(); b.started(other)
        b.cancel()
        assertEquals(AdBreak.Then.NONE, b.started(stranger))
    }

    private fun covering() = breaks().also { it.heard(station, on("Choice"), 50.0); it.heard(station, ad, 100.2); it.covering() }

    @Test fun a_song_played_in_the_last_hours_is_not_played_again() {
        val b = breaks(setOf(com.ipodemu.library.matchKey("17", "MK"))); b.heard(station, on("Choice"), 50.0); b.heard(station, ad, 100.2)
        assertEquals("Body 2 Body", b.plan!!.song.title)
        // few songs, and every one played in the last hours: one of them all the same (26 Dec)
        val all = breaks(lib.map { com.ipodemu.library.matchKey(it.title, it.artist) }.toSet()); all.heard(station, on("Choice"), 50.0)
        assertEquals(AdBreak.Act.COVER, all.heard(station, ad, 100.2)); assertEquals("17", all.plan!!.song.title)
    }

    @Test fun adverts_still_on_as_the_song_ends_bring_another_song_not_the_station() {
        val b = covering()
        assertEquals(AdBreak.Tick.None, b.tick(100.0, 200.0, false))
        val more = (b.tick(190.0, 200.0, false) as AdBreak.Tick.More).song
        assertEquals("Body 2 Body", more.title); assertEquals("asked once", AdBreak.Tick.None, b.tick(191.0, 200.0, false))
        assertEquals(AdBreak.Then.NONE, b.started(more)); assertEquals(more, b.cover)
    }

    @Test fun the_music_is_back_a_long_rest_is_cut_short_a_short_one_plays_out_and_a_song_just_begun_gives_way() {
        assertEquals(182.0, (covering().tick(100.0, 200.0, true) as AdBreak.Tick.Cut).toSecs, .01)
        val b = covering(); assertEquals(AdBreak.Tick.StationNext, b.tick(185.0, 200.0, true)); assertEquals(true, b.ending)
        assertEquals(AdBreak.Tick.Station, covering().tick(10.0, 200.0, true))
    }

    // 28 Dec, 4v5: the song and cover came seconds after the sound: the first ask came too early for an answer, the next one four seconds later
    @Test fun a_station_just_pressed_is_asked_until_its_song_is_there() {
        assertEquals(400L, AdBreak.lookAgainMs(null, 0.0, since = 300))
        assertEquals("the cover follows the name", 400L, AdBreak.lookAgainMs(on("Choice").copy(artUrl = ""), 1.0, since = 1500))
        assertEquals(4_000L, AdBreak.lookAgainMs(on("Choice").copy(artUrl = "https://x/y.jpg"), 1.0, since = 1500))
        assertEquals("one that names nothing", 4_000L, AdBreak.lookAgainMs(null, 9.0, since = 9_000))
    }

    @Test fun the_next_look_comes_when_what_is_heard_changes() {
        assertEquals(4_000L, AdBreak.lookAgainMs(on("Choice"), 50.0))
        assertEquals(1_650L, AdBreak.lookAgainMs(on("Choice").copy(nextAt = 51.5), 50.0))
        assertEquals("never in a tight loop", 400L, AdBreak.lookAgainMs(on("Choice").copy(nextAt = 49.0), 50.0))
        assertEquals("twenty five seconds of quiet", 1_150L, AdBreak.lookAgainMs(LiveRadio.OnAir("", "", on = "", quietAt = 26.0), 50.0))
    }

    // owner, 17 Dec (1x7, 2c2): the cut lands on the beat, as the web's BreakSong.Shorten
    @Test fun the_part_left_out_is_whole_bars_so_the_beat_runs_on() {
        val to = (covering().tick(100.0, 200.0, true, bpm = 128.0) as AdBreak.Tick.Cut).toSecs
        assertEquals("whole bars", 0.0, Math.abs((to - 100.0) / (240 / 128.0)).let { it - Math.rint(it) }, .0001)
        assertEquals(182.0, to, 240 / 128.0)
        assertEquals("no steady beat: as it was", 182.0, (covering().tick(100.0, 200.0, true, bpm = 0.0) as AdBreak.Tick.Cut).toSecs, .01)
    }

    // 4l9: Up next says which one or two songs go over the adverts
    @Test fun the_second_song_is_named_early_when_the_adverts_last_long_enough() {
        val short = covering(); short.tick(100.0, 200.0, false); assertEquals("no time for a second", listOf(short.cover), short.over)
        val b = covering(); b.usualSecs = 300.0
        assertEquals(AdBreak.Tick.None, b.tick(100.0, 200.0, false)); assertEquals(2, b.over.size); assertEquals(b.cover, b.over[0])
        val named = b.over[1]
        assertEquals("the one named is the one that plays", named, (b.tick(190.0, 200.0, false) as AdBreak.Tick.More).song); assertEquals(named, b.over[1])
        b.tick(191.0, 200.0, true); assertEquals("its music is back: no second song", listOf(b.cover), b.over)
    }

    /** 4t6: the station is made sure of as the song ends, and a pause before it was let in is not the end of it. */
    @Test fun theSongGoesOnUntilTheStationIsHeard() {
        val b = covering(); assertEquals(AdBreak.Tick.StationNext, b.tick(185.0, 200.0, true))
        assertEquals("time enough", AdBreak.Tick.None, b.tick(190.0, 200.0, true)); assertEquals(AdBreak.Tick.Ending, b.tick(196.0, 200.0, true))
        assertEquals("the server can't say: just as well", AdBreak.Tick.Ending, b.tick(197.0, 200.0, null))
        val c = covering(); assertEquals(AdBreak.Tick.Station, c.tick(10.0, 200.0, true)); assertEquals(AdBreak.Tick.None, c.tick(11.0, 200.0, true))
        c.notYet(); assertEquals("paused meanwhile: again", AdBreak.Tick.Station, c.tick(11.0, 200.0, true))
    }

    @Test fun neverSilentAndNeverTwoAtFullLevel() {
        val h = Handover()
        for (t in 0L..12_000L step 40L) { assertEquals("a station that stays away", false, h.look(t, false, 0L)); assertEquals(1f, h.song, 0f); assertEquals(0f, h.station, 0f) }
        // it says it plays, but its sound stands still
        for (t in 12_040L..13_000L step 40L) { h.look(t, true, 0L); assertEquals(1f, h.song, 0f) }
        var pos = 0L; var t = 13_000L; var over = false; var steps = 0
        while (!over && steps < 100) { steps++; t += 40; pos += 40; over = h.look(t, true, pos); assertEquals("one full sound between them", 1f, h.song * h.song + h.station * h.station, .001f) }
        assertEquals(true, over); assertEquals(0f, h.song, 0f); assertEquals(1f, h.station, 0f); assertEquals("within half a second", true, t - 13_000L in 400L..560L)
    }
}
