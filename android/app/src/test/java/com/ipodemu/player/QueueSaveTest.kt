package com.ipodemu.player

import com.ipodemu.library.LiveRadio
import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.assertFalse
import org.junit.Test

class QueueSaveTest {
    private val st = LiveRadio.asTrack(LiveRadio.Station("a1", "Capital", "https://cap/s.mp3", "", listOf("pop"), "UK", "GB", "", "MP3", 128, 0))
    private val song = Track(path = "/m/a.flac", title = "A", artist = "B", album = "C", albumArtist = "B", genre = "", trackNo = 1, discNo = 1, durationMs = 1000, year = 0, isMusic = true, artKey = null,
        mtime = 0, size = 0, source = TrackSource.JELLYFIN)

    @Test fun stations_are_kept_apart_from_songs() { val (s, t) = QueueSave.split(listOf(st, song, st)); assertEquals(listOf(st, st), s); assertEquals(listOf(song), t) }
    @Test fun the_radio_is_saved_as_stations_and_songs_as_a_playlist() {
        assertTrue(QueueSave.asStations(st, false)); assertTrue(QueueSave.asStations(song, true)); assertFalse(QueueSave.asStations(song, false))
    }
}
