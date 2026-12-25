package com.ipodemu.library.offline

import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Every song already on the phone is checked once (owner, 18 Dec, 2g2: "…"). */
class OfflineRecheckTest {
    private val flac = "fLaC".toByteArray() + ByteArray(20)

    @Test fun aWholeFileIsFine() = assertNull(OfflineMath.recheck(exists = true, length = 1000, expected = 1000, head = flac, whole = true))

    @Test fun aMissingFileIsFetchedAgain() = assertEquals("the file is gone", OfflineMath.recheck(false, 0, 1000, ByteArray(0), true))

    @Test fun anEmptyFileIsFetchedAgain() = assertEquals("the file is empty", OfflineMath.recheck(true, 0, 1000, ByteArray(0), true))

    @Test fun aShortFileIsFetchedAgain() = assertEquals("only 600 of 1000 bytes", OfflineMath.recheck(true, 600, 1000, flac, true))

    @Test fun aServerErrorSavedAsASongIsFetchedAgain() {
        assertEquals("the server's error page, not a song", OfflineMath.recheck(true, 1000, 1000, "<!DOCTYPE html>".toByteArray(), true))
        assertEquals("the server's error page, not a song", OfflineMath.recheck(true, 1000, 1000, "{\"error\":1}".toByteArray(), true))
    }

    @Test fun aCopyThatStoppedEarlyIsFetchedAgain() = assertEquals("the copy stops early", OfflineMath.recheck(true, 1000, 1000, "OggS".toByteArray(), false))

    @Test fun anUnknownSizeIsNotHeldAgainstIt() = assertNull(OfflineMath.recheck(true, 1000, 0, flac, true))

    // (1h7, 25 Dec) a song that stops early still plays with no signal, so its file stays until the new copy is whole; an error page or a scrap goes at once
    @Test fun aCopyThatStillPlaysStaysUntilItsSuccessorIsHere() {
        assertEquals(true, OfflineMath.playsMeanwhile(3_000_000, flac))
        assertEquals(false, OfflineMath.playsMeanwhile(3_000_000, "<!DOCTYPE html>".toByteArray()))
        assertEquals(false, OfflineMath.playsMeanwhile(3_000_000, "{\"error\":1}".toByteArray()))
        assertEquals(false, OfflineMath.playsMeanwhile(600, flac))
        assertEquals(false, OfflineMath.playsMeanwhile(3_000_000, ByteArray(0)))
    }

    // while it waits, its file is still its own: the clean-up of files nobody owns leaves it alone
    @Test fun theCopyThatWaitsIsNobodysOrphan() {
        val ix = OfflineIndex(); val e = ix.add(song(1), OfflineReason.FAVORITE, 0L).apply { state = OfflineState.QUEUED; ext = "flac" }
        assertEquals(emptyList<String>(), OfflineMath.orphans(listOf(OfflineMath.fileName(e.key, "flac"), OfflineMath.fileName(e.key, "part")), ix))
    }

    // the cause of the downloads that never ended: a liked song whose number changed on the server. The saved copy is that song, sync after sync
    @Test fun aLikedSongWithANewNumberIsNotFetchedAgain() {
        val ix = OfflineIndex(); ix.add(song(1), OfflineReason.FAVORITE, 0L).apply { state = OfflineState.DONE; bytes = 8_000_000; total = 8_000_000 }
        repeat(2) {
            val p = AutoDownloadPlan.plan(listOf(song(2)), ix, 0L)
            assertEquals(emptyList<Track>(), p.add); assertEquals(emptyList<String>(), p.removeKeys)
            assertEquals(0, ix.pendingCount); assertEquals(1, ix.doneCount)
        }
    }

    private fun id(n: Int) = n.toString().padStart(32, '0')
    private fun song(n: Int) = Track(path = "http://jf/Audio/${id(n)}/stream?static=true", title = "Gold Dust", artist = "DJ Fresh", album = "Al", albumArtist = "DJ Fresh", genre = "DnB",
        trackNo = 1, discNo = 1, durationMs = 200_000, year = 2010, isMusic = true, artKey = null, mtime = 0, size = 8_000_000, source = TrackSource.JELLYFIN)
}
