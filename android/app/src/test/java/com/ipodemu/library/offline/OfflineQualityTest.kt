package com.ipodemu.library.offline

import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import org.junit.Assert.*
import org.junit.Test

/** Owner, 16 Dec (1q9): "an option to download in each quality all the way from super compressed ultra space saver increments to orginal file , and it keeps it at that". */
class OfflineQualityTest {
    private fun song(id: Char, size: Long, ms: Long = 240_000L) = Track(path = "http://h/Audio/${id.toString().repeat(32)}/stream?static=true", title = "S$id", artist = "A", album = "", albumArtist = "", genre = "", trackNo = 1, discNo = 1, year = 2000, artKey = null, mtime = 0L, durationMs = ms, size = size, isMusic = true, source = TrackSource.JELLYFIN)

    @Test fun the_steps_go_from_tiny_to_the_original() {
        val k = OfflineQuality.entries.map { it.kbps }
        assertEquals(0, k.last()); assertEquals(k.dropLast(1).sorted(), k.dropLast(1))
        assertEquals("about 1 MB a song", OfflineQuality.ULTRA.size)
        assertEquals(OfflineQuality.ORIGINAL, OfflineQuality.of(7))
    }

    @Test fun a_song_already_that_small_comes_as_it_is() {
        assertEquals(64, OfflineQuality.fetch(64, 30_000_000, 240_000))
        assertEquals(0, OfflineQuality.fetch(192, 3_840_000, 240_000))   // a 128 kbps MP3
        assertEquals(0, OfflineQuality.fetch(0, 30_000_000, 240_000))
        assertEquals(64, OfflineQuality.fetch(64, 0, 240_000))            // size not known: converted
    }

    @Test fun a_copy_cut_short_is_not_the_whole_song() {
        fun page(ms: Long): ByteArray { val b = ByteArray(60); "OggS".forEachIndexed { i, c -> b[20 + i] = c.code.toByte() }; var g = ms * 48; for (i in 0..7) { b[26 + i] = g.toByte(); g = g shr 8 }; return b }
        assertEquals(239_000L, OfflineQuality.oggMs(page(239_000)))
        assertTrue(OfflineQuality.whole(page(239_000), 240_000))
        assertFalse(OfflineQuality.whole(page(120_000), 240_000))
        assertTrue(OfflineQuality.whole(ByteArray(40), 240_000))   // not Ogg: nothing to go by
    }

    @Test fun the_quality_is_kept_with_the_song() {
        val idx = OfflineIndex(); val e = idx.add(song('a', 30_000_000), OfflineReason.MANUAL, 1L)
        e.state = OfflineState.DONE; e.kbps = 64
        assertEquals(64, OfflineIndex.decode(idx.encode())[e.key]!!.kbps)
    }

    @Test fun more_small_favourites_fit_the_limit() {
        val songs = ('a'..'f').map { song(it, 30_000_000) }
        assertEquals(3, AutoDownloadPlan.plan(songs, OfflineIndex(), 100_000_000L).add.size)
        assertEquals(6, AutoDownloadPlan.plan(songs, OfflineIndex(), 100_000_000L, kbps = 64).add.size)
    }

    @Test fun a_big_song_made_small_may_come_on_mobile_data() {
        val e = OfflineIndex().add(song('a', 90_000_000), OfflineReason.FAVORITE, 1L)
        assertFalse(OfflineMath.okOnData(e, 0L))
        assertTrue(OfflineMath.okOnData(e, 0L, kbps = 96))
    }
}
