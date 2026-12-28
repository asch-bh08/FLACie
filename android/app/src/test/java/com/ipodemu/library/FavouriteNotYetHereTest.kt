package com.ipodemu.library

import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** Owner, 13 Dec (1d3): a song not in the library can be hearted from search; when the library's copy arrives (another path), its heart is on. */
class FavouriteNotYetHereTest {
    private fun t(path: String) = Track(path = path, title = "Cheap Thrills", artist = "Sia", album = "", albumArtist = "Sia", genre = "", trackNo = 0, discNo = 0,
        durationMs = 0, year = 0, isMusic = true, artKey = null, mtime = 0, size = 0, source = TrackSource.JELLYFIN)

    @Test fun aHeartOnASongNotYetHereIsOnForTheCopyThatArrives() {
        val dir = File(System.getProperty("java.io.tmpdir"), "fav-" + System.nanoTime()).apply { mkdirs() }
        val ud = UserData(dir)
        ud.toggleFavorite(t("catalog:sia|cheap thrills"))
        assertTrue(ud.isFavorite(t("https://jf/Audio/abc/stream?static=true")))
        dir.deleteRecursively()
    }

    /** Another device, its clock an hour ahead, took the heart away: hearted here after that, it stays (28 Dec). */
    @Test fun aHeartAfterARemovalByAClockThatRunsAheadStays() {
        val dir = File(System.getProperty("java.io.tmpdir"), "fav-" + System.nanoTime()).apply { mkdirs() }
        val ud = UserData(dir); val song = t("/m/one.flac"); val ahead = FavoriteSync.Fav("/m/one.flac", song.title, song.artist, System.currentTimeMillis() + 3_600_000)
        ud.favGone.add(ahead)
        ud.toggleFavorite(song)
        val (keep, _) = FavoriteSync.merge(ud.favorites.map { FavoriteSync.Fav(it, song.title, song.artist, ud.favAt[it] ?: 0L) }, ud.favGone.toList(), emptyList(), listOf(ahead))
        assertTrue(keep.any { it.p == "/m/one.flac" })
        dir.deleteRecursively()
    }
}
