package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Test

/** 4u6: a song's one label, the same rule in every list (the web's: SongLabelsTests.cs). */
class SongLabelsTest {
    private fun say(l: SongLabel?) = l?.let { "${it.kind} ${it.mark} ${it.word}" } ?: "-"
    private val cloud = TrackSource.CLOUD

    @Test fun a_library_song_says_where_it_is_and_its_quality() {
        assertEquals("hires jf Hi-Res", say(SongLabels.of(TrackSource.JELLYFIN, "Hi-Res", hiRes = true)))
        assertEquals("lossless jf FLAC", say(SongLabels.of(TrackSource.JELLYFIN, "FLAC")))
        assertEquals("lossy jf MP3", say(SongLabels.of(TrackSource.JELLYFIN, "MP3", lossless = false)))
        assertEquals("lossless jf ", say(SongLabels.of(TrackSource.JELLYFIN, "", lossless = false)))
        assertEquals("lossless nas FLAC", say(SongLabels.of(TrackSource.NAS, "FLAC")))
        assertEquals("lossless phone FLAC", say(SongLabels.of(TrackSource.LOCAL, "FLAC")))
    }

    @Test fun a_song_that_is_not_in_the_library_has_no_library_mark_but_its_state() {
        assertEquals("cloud cloud Streaming", say(SongLabels.of(cloud, "", stream = true)))
        assertEquals("cloud cloud Streaming", say(SongLabels.of(cloud, "FLAC")))
        assertEquals("cloud cloud Streaming", say(SongLabels.of(cloud, "Hi-Res", hiRes = true)))
        assertEquals("dl dl 43 %", say(SongLabels.of(cloud, "", stream = true, running = "Downloading 43%…")))
        assertEquals("dl dl Downloading", say(SongLabels.of(cloud, "", stream = true, running = "Searching…")))
    }

    @Test fun an_album_says_nothing_of_a_song_until_it_can_be_heard_and_a_plain_list_never() {
        assertEquals("-", say(SongLabels.of(cloud, "", stream = true, album = true)))
        assertEquals("cloud cloud Streaming", say(SongLabels.of(cloud, "", stream = true, heard = "AAC 131k", album = true)))
        assertEquals("lossless nas FLAC", say(SongLabels.of(cloud, "FLAC", album = true)))
        assertEquals("-", say(SongLabels.of(cloud, "", stream = true, plain = true)))
    }

    @Test fun a_song_kept_on_the_phone_says_so_in_the_place_of_its_source() {
        assertEquals("lossless phone FLAC", say(SongLabels.of(TrackSource.JELLYFIN, "FLAC", kept = true)))
        assertEquals("hires phone Hi-Res", say(SongLabels.of(TrackSource.NAS, "Hi-Res", hiRes = true, kept = true)))
        assertEquals("lossless phone FLAC", say(SongLabels.of(TrackSource.CLOUD, "FLAC", kept = true, plain = true)))
        assertEquals("On this phone, FLAC", SongLabels.of(TrackSource.JELLYFIN, "FLAC", kept = true)?.spoken)
    }

    @Test fun the_percent_comes_out_of_the_words() {
        assertEquals(43, SongLabels.percent("Downloading 43%…")); assertEquals(55, SongLabels.percent("Downloading 55.4 %"))
        for (none in listOf("Searching…", null, "400%")) assertEquals(null, SongLabels.percent(none))
    }

    @Test fun it_is_read_out_whole() = assertEquals("Jellyfin, FLAC", SongLabels.of(TrackSource.JELLYFIN, "FLAC")?.spoken)
}
