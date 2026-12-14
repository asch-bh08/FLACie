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
}
