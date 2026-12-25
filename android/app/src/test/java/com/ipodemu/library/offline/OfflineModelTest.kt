package com.ipodemu.library.offline

import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class OfflineModelTest {
    private fun id(n: Int) = "%032x".format(n)
    private fun t(n: Int, src: TrackSource = TrackSource.JELLYFIN, dur: Long = 200_000, size: Long = 0) = Track(
        path = "http://jf/Audio/${id(n)}/stream?static=true", title = "Song $n", artist = "A", album = "Al", albumArtist = "A", genre = "Rock", trackNo = n, discNo = 1,
        durationMs = dur, year = 2000, isMusic = true, artKey = "jf${id(n)}", mtime = 0, size = size, source = src)

    // ---- the index ----
    @Test fun addKeepsOrderAndUpgradesFavoriteToManual() {
        val ix = OfflineIndex()
        ix.add(t(1), OfflineReason.FAVORITE, 10); ix.add(t(2), OfflineReason.MANUAL, 20)
        assertEquals(listOf("Song 1", "Song 2"), ix.entries.map { it.title })
        ix.add(t(1), OfflineReason.MANUAL, 30)
        assertEquals(OfflineReason.MANUAL, ix[OfflineMath.keyOf(t(1).path)]!!.reason)
        ix.add(t(2), OfflineReason.FAVORITE, 40)
        assertEquals("a manual pin is never downgraded", OfflineReason.MANUAL, ix[OfflineMath.keyOf(t(2).path)]!!.reason)
        assertEquals(2, ix.size)
    }

    @Test fun failedEntryIsQueuedAgainWhenAskedAgain() {
        val ix = OfflineIndex(); val e = ix.add(t(1), OfflineReason.MANUAL, 1)
        e.state = OfflineState.FAILED; e.error = "http 500"
        ix.add(t(1), OfflineReason.MANUAL, 2)
        assertEquals(OfflineState.QUEUED, e.state); assertNull(e.error)
    }

    @Test fun nextIsTheFirstQueuedOrInterrupted() {
        val ix = OfflineIndex()
        val a = ix.add(t(1), OfflineReason.MANUAL, 1); val b = ix.add(t(2), OfflineReason.MANUAL, 2); val c = ix.add(t(3), OfflineReason.MANUAL, 3)
        a.state = OfflineState.DONE; b.state = OfflineState.DOWNLOADING
        assertEquals(b, ix.next())
        b.state = OfflineState.FAILED
        assertEquals(c, ix.next())
        c.state = OfflineState.DONE
        assertNull(ix.next())
        assertEquals(2, ix.doneCount); assertEquals(1, ix.failedCount); assertEquals(0, ix.pendingCount)
    }

    @Test fun totalsCountOnlyFinishedSongs() {
        val ix = OfflineIndex()
        val a = ix.add(t(1), OfflineReason.MANUAL, 1); a.state = OfflineState.DONE; a.bytes = 5_000_000
        val b = ix.add(t(2), OfflineReason.MANUAL, 2); b.state = OfflineState.DOWNLOADING; b.bytes = 1_000_000
        assertEquals(5_000_000L, ix.doneBytes)
    }

    @Test fun saveAndLoadRoundTrip() {
        val ix = OfflineIndex()
        val a = ix.add(t(1), OfflineReason.FAVORITE, 111); a.state = OfflineState.DONE; a.bytes = 123; a.total = 123
        val b = ix.add(t(2), OfflineReason.MANUAL, 222); b.state = OfflineState.FAILED; b.error = "http 404"
        val back = OfflineIndex.decode(ix.encode())
        assertEquals(2, back.size)
        val a2 = back[OfflineMath.keyOf(t(1).path)]!!
        assertEquals(OfflineState.DONE, a2.state); assertEquals(OfflineReason.FAVORITE, a2.reason); assertEquals(123L, a2.bytes); assertEquals("Song 1", a2.title); assertEquals(111L, a2.addedMs)
        assertEquals("http 404", back[OfflineMath.keyOf(t(2).path)]!!.error)
        val tr = a2.toTrack()
        assertEquals(t(1).path, tr.path); assertEquals(TrackSource.JELLYFIN, tr.source); assertEquals("jf${id(1)}", tr.artKey)
    }

    @Test fun brokenOrForeignTextGivesAnEmptyIndex() {
        assertEquals(0, OfflineIndex.decode(null).size); assertEquals(0, OfflineIndex.decode("").size); assertEquals(0, OfflineIndex.decode("not json").size)
        assertEquals(0, OfflineIndex.decode("""{"v":99,"e":[{"k":"a","p":"b"}]}""").size)
        assertEquals("an entry with no path is skipped", 1, OfflineIndex.decode("""{"v":1,"e":[{"k":"a"},{"k":"b","p":"http://x/b"}]}""").size)
    }

    // ---- resume ----
    @Test fun rangeHeaderOnlyWhenThereIsAPart() {
        assertNull(OfflineMath.rangeHeader(0)); assertEquals("bytes=1000-", OfflineMath.rangeHeader(1000))
    }

    @Test fun resumeDecisions() {
        assertEquals(ResumeDecision.Append(1000), OfflineMath.decide(1000, 206, "bytes 1000-4999/5000", 4000))
        assertEquals("a range that starts elsewhere cannot be appended", ResumeDecision.Restart, OfflineMath.decide(1000, 206, "bytes 0-4999/5000", 5000))
        assertEquals("no Content-Range on a 206", ResumeDecision.Restart, OfflineMath.decide(1000, 206, null, 4000))
        assertEquals("the server ignored the range", ResumeDecision.Restart, OfflineMath.decide(1000, 200, null, 5000))
        assertEquals("a fresh download", ResumeDecision.Restart, OfflineMath.decide(0, 200, null, 5000))
        assertEquals(ResumeDecision.Complete, OfflineMath.decide(5000, 416, "bytes */5000", 0))
        assertEquals(ResumeDecision.Fail(416), OfflineMath.decide(0, 416, null, 0))
        assertEquals(ResumeDecision.Fail(404), OfflineMath.decide(0, 404, null, 0)); assertEquals(ResumeDecision.Fail(500), OfflineMath.decide(10, 500, null, 0))
    }

    @Test fun totalSizeFromTheAnswer() {
        assertEquals(5000L, OfflineMath.totalSize(206, 1000, "bytes 1000-4999/5000", 4000))
        assertEquals(5000L, OfflineMath.totalSize(206, 1000, "bytes 1000-4999/*", 4000))
        assertEquals(5000L, OfflineMath.totalSize(200, 0, null, 5000)); assertEquals(-1L, OfflineMath.totalSize(200, 0, null, -1))
    }

    // ---- names, types, orphans ----
    @Test fun fileNamesAreSafe() {
        assertEquals("abc123.flac", OfflineMath.fileName("abc123", "FLAC"))
        assertEquals("http___x_a_b.bin", OfflineMath.fileName("http://x/a b", "??"))
        assertTrue(OfflineMath.fileName("x".repeat(500), "mp3").length <= 84)
        assertEquals("item.bin", OfflineMath.fileName("", ""))
    }

    @Test fun extensionFromTheServer() {
        assertEquals("flac", OfflineMath.extensionFor("audio/flac", null)); assertEquals("mp3", OfflineMath.extensionFor("audio/mpeg; charset=x", null))
        assertEquals("m4a", OfflineMath.extensionFor("audio/mp4", null)); assertEquals("bin", OfflineMath.extensionFor("application/octet-stream", null)); assertEquals("bin", OfflineMath.extensionFor(null, null))
        assertEquals("flac", OfflineMath.extensionFor("application/octet-stream", """attachment; filename="Song 1.FLAC""""))
        assertEquals("opus", OfflineMath.extensionFor(null, "attachment; filename*=UTF-8''a%20b.opus"))
    }

    @Test fun orphansAreFilesNoEntryOwns() {
        val ix = OfflineIndex(); ix.add(t(1), OfflineReason.MANUAL, 1)
        val k = OfflineMath.keyOf(t(1).path)
        val files = listOf("$k.flac", "$k.flac.part", "${id(9)}.flac", "junk.part")
        assertEquals(listOf("${id(9)}.flac", "junk.part"), OfflineMath.orphans(files, ix))
    }

    // ---- network and formatting ----
    @Test fun wifiOnlyBlocksMeteredNetworks() {
        assertTrue(OfflineMath.networkAllowed(true, true, false)); assertFalse(OfflineMath.networkAllowed(true, true, true))
        assertTrue(OfflineMath.networkAllowed(false, true, true)); assertFalse(OfflineMath.networkAllowed(false, false, false)); assertFalse(OfflineMath.networkAllowed(true, false, false))
    }

    @Test fun byteFormatting() {
        assertEquals("0 B", OfflineMath.formatBytes(-5)); assertEquals("12 KB", OfflineMath.formatBytes(12_000)); assertEquals("230 MB", OfflineMath.formatBytes(230_000_000)); assertEquals("1.4 GB", OfflineMath.formatBytes(1_400_000_000))
    }

    @Test fun songCount() { assertEquals("1 song", OfflineMath.songs(1)); assertEquals("0 songs", OfflineMath.songs(0)); assertEquals("12 songs", OfflineMath.songs(12)) }

    @Test fun sizeEstimate() {
        assertEquals(1234L, OfflineMath.estimateBytes(t(1, size = 1234))); assertEquals(40_000_000L, OfflineMath.estimateBytes(t(1, dur = 0)))
        assertTrue(OfflineMath.estimateBytes(t(1, dur = 600_000)) > OfflineMath.estimateBytes(t(1, dur = 60_000)))
    }

    // ---- auto-download of favourites ----
    @Test fun favouritesAreAddedInOrderUntilTheLimit() {
        val ix = OfflineIndex()
        val favs = (1..5).map { t(it, size = 100_000_000) }
        val p = AutoDownloadPlan.plan(favs, ix, 250_000_000)
        assertEquals(listOf("Song 1", "Song 2"), p.add.map { it.title }); assertTrue(p.removeKeys.isEmpty())
        assertEquals(5, AutoDownloadPlan.plan(favs, ix, 0).add.size)
    }

    @Test fun whatIsAlreadyOfflineCountsTowardsTheLimitAndIsNotAddedAgain() {
        val ix = OfflineIndex()
        val e = ix.add(t(1, size = 100_000_000), OfflineReason.FAVORITE, 1); e.state = OfflineState.DONE; e.bytes = 100_000_000; e.total = 100_000_000
        val p = AutoDownloadPlan.plan((1..4).map { t(it, size = 100_000_000) }, ix, 250_000_000)
        assertEquals(listOf("Song 2"), p.add.map { it.title })
    }

    // owner, 14 Dec: favourites stuck at 41 of 57 for a week whatever the limit: the playlists kept offline (8.9 GB) filled the favourites limit
    @Test fun playlistDownloadsDoNotUseTheFavouritesLimit() {
        val ix = OfflineIndex()
        for (n in 10..14) { val e = ix.add(t(n, size = 100_000_000), OfflineReason.PLAYLIST, n.toLong()); e.state = OfflineState.DONE; e.bytes = 100_000_000; e.total = 100_000_000 }
        val p = AutoDownloadPlan.plan((1..2).map { t(it, size = 100_000_000) }, ix, 250_000_000)
        assertEquals(listOf("Song 1", "Song 2"), p.add.map { it.title })
    }

    @Test fun unfavouritedFavoriteEntriesGoButManualOnesStay() {
        val ix = OfflineIndex()
        ix.add(t(1), OfflineReason.FAVORITE, 1); ix.add(t(2), OfflineReason.MANUAL, 2); ix.add(t(3), OfflineReason.FAVORITE, 3)
        val p = AutoDownloadPlan.plan(listOf(t(3)), ix, 0)
        assertEquals(listOf(OfflineMath.keyOf(t(1).path)), p.removeKeys)
    }

    // owner, 9 Dec: "…" With no limit, favourites stop only where the phone would run short of space
    @Test fun noLimitStillLeavesSpaceFree() {
        val favs = (1..10).map { t(it, size = 1_000_000_000) }
        val p = AutoDownloadPlan.plan(favs, OfflineIndex(), 0, freeBytes = 5_500_000_000)
        assertEquals((5_500_000_000 - AutoDownloadPlan.RESERVE_BYTES) / 1_000_000_000, p.add.size.toLong())
        // a limit is kept to as well
        assertEquals(2, AutoDownloadPlan.plan(favs, OfflineIndex(), 2_000_000_000, freeBytes = 50_000_000_000).add.size)
    }

    @Test fun howManyFavouritesAreReady() {
        val ix = OfflineIndex()
        ix.add(t(1), OfflineReason.FAVORITE, 1).state = OfflineState.DONE
        ix.add(t(2), OfflineReason.FAVORITE, 1)
        val favs = listOf(t(1), t(2), t(3), t(4, src = TrackSource.LOCAL))
        val r = AutoDownloadPlan.ready(favs, ix)
        // a song already on the phone (its own music) counts as ready
        assertEquals(2, r.ready); assertEquals(4, r.total); assertEquals(1, r.waiting)
        assertEquals("2 of 4 liked songs ready offline, 1 downloading", AutoDownloadPlan.readyLine(r))
        assertEquals("All 2 liked songs ready offline", AutoDownloadPlan.readyLine(AutoDownloadPlan.Ready(2, 2, 0)))
        assertEquals("No liked songs yet", AutoDownloadPlan.readyLine(AutoDownloadPlan.Ready(0, 0, 0)))
    }

    @Test fun onlyJellyfinSongsAreDownloaded() {
        val p = AutoDownloadPlan.plan(listOf(t(1, src = TrackSource.NAS), t(2), t(3, src = TrackSource.LOCAL)), OfflineIndex(), 0)
        assertEquals(listOf("Song 2"), p.add.map { it.title })
        assertNotNull(p)
    }

    @Test fun downloads_say_why_they_wait() {
        assertEquals(null, OfflineMath.waitReason(paused = false, wifiOnly = true, connected = true, metered = false))
        assertEquals("Paused", OfflineMath.waitReason(paused = true, wifiOnly = false, connected = true, metered = false))
        assertEquals("Waiting for Wi-Fi", OfflineMath.waitReason(paused = false, wifiOnly = true, connected = true, metered = true))
        assertEquals("Waiting for a connection", OfflineMath.waitReason(paused = false, wifiOnly = false, connected = false, metered = false))
    }

    // ---- small songs on mobile data (owner, 3 Dec: a favourite sat at "waiting" on mobile data) ----
    private val mb = 1024L * 1024
    @Test fun aSmallFavouriteMayComeDownOnMobileData() {
        val e = OfflineIndex().add(t(1, size = 9 * mb), OfflineReason.FAVORITE, 1)
        assertEquals(9 * mb, e.sizeHint)
        assertTrue(OfflineMath.okOnData(e, usedTodayBytes = 0))
    }
    @Test fun playlistsBigSongsAndUnknownSizesWaitForWifi() {
        val ix = OfflineIndex()
        assertFalse("a playlist waits", OfflineMath.okOnData(ix.add(t(1, size = 5 * mb), OfflineReason.PLAYLIST, 1), 0))
        assertFalse("too big", OfflineMath.okOnData(ix.add(t(2, size = 60 * mb), OfflineReason.MANUAL, 2), 0))
        assertFalse("size unknown", OfflineMath.okOnData(ix.add(t(3), OfflineReason.FAVORITE, 3), 0))
    }
    @Test fun theDaysAllowanceIsKept() {
        val e = OfflineIndex().add(t(1, size = 30 * mb), OfflineReason.MANUAL, 1)
        assertTrue(OfflineMath.okOnData(e, OfflineMath.DATA_DAY_CAP - 30 * mb))
        assertFalse(OfflineMath.okOnData(e, OfflineMath.DATA_DAY_CAP - 29 * mb))
        e.bytes = 2 * mb   // only what is left of a part-downloaded song counts
        assertTrue(OfflineMath.okOnData(e, OfflineMath.DATA_DAY_CAP - 29 * mb))
    }
    @Test fun nextWherePassesOverSongsThatMustWait() {
        val ix = OfflineIndex()
        ix.add(t(1, size = 80 * mb), OfflineReason.PLAYLIST, 1); val small = ix.add(t(2, size = 8 * mb), OfflineReason.FAVORITE, 2)
        assertEquals(small, ix.nextWhere { OfflineMath.okOnData(it, 0) })
        small.state = OfflineState.DONE
        assertNull(ix.nextWhere { OfflineMath.okOnData(it, 0) })
    }
    @Test fun theSizeSurvivesTheFile() {
        val ix = OfflineIndex(); ix.add(t(1, size = 7 * mb), OfflineReason.FAVORITE, 1)
        assertEquals(7 * mb, OfflineIndex.decode(ix.encode()).entries.single().sizeHint)
    }

    // owner, 14 Dec: 17 songs "…", most of them only because the phone moved between Wi-Fi and mobile data
    @Test fun networkBlipsAreNotFailures() {
        assertTrue(OfflineMath.passing("network changed"))
        assertTrue(OfflineMath.passing("Jellyfin is not answering right now"))
        assertTrue(!OfflineMath.passing("http 404"))
        // the server restarts (4j6, 25 Dec)
        for (m in listOf("Failed to connect to /192.0.2.2:8096", "http 502", "http 503", "http 504")) assertTrue(m, OfflineMath.passing(m))
        assertTrue(!OfflineMath.passing("http 500"))
    }

    // owner, 16 Dec: "…"
    @Test fun a_song_upgraded_on_the_server_keeps_its_saved_copy() {
        val ix = OfflineIndex(); val old = t(1)
        ix.add(old, OfflineReason.FAVORITE, 1L).state = OfflineState.DONE
        val better = old.copy(path = t(99).path, durationMs = old.durationMs + 900)
        assertEquals(1, AutoDownloadPlan.ready(listOf(better), ix).ready)
        val p = AutoDownloadPlan.plan(listOf(better), ix, 0)
        assertTrue(p.removeKeys.isEmpty()); assertTrue(p.add.isEmpty())
        val k = PlaylistKeepPlan.plan(listOf(listOf(better)), emptySet(), ix)
        assertTrue(k.add.isEmpty()); assertTrue(k.removeKeys.isEmpty())
        // another version of it (a longer mix) is another song
        assertEquals(0, AutoDownloadPlan.ready(listOf(old.copy(path = t(98).path, durationMs = old.durationMs + 60_000)), ix).ready)
        // and asking for it to go takes the saved copy
        assertEquals(OfflineMath.keyOf(old.path), ix.remove(OfflineMath.keyOf(better.path))?.key)
        assertEquals(0, ix.size)
    }

    @Test fun a_full_phone_is_told_apart_from_a_bad_song() {
        assertTrue(OfflineMath.phoneFull("write failed: ENOSPC (No space left on device)"))
        assertTrue(OfflineMath.phoneFull("/storage/emulated/0/x.part: open failed: EDQUOT (Disk quota exceeded)"))
        assertTrue(OfflineMath.phoneFull("No space left on device"))
        for (other in listOf(null, "http 404", "incomplete (1 of 2 bytes)", "network changed")) assertFalse(OfflineMath.phoneFull(other))
    }
}
