package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** A row's trailing word while a song is being fetched: whole and short, never the long message chopped at 16 letters (owner: no "…", no cut-off text). */
class DownloadShortWordTest {
    @Test fun eachStageHasOneShortWord() {
        assertEquals("Finding", DownloadStatus(DownloadStage.SEARCHING, "Looking on Soulseek for a lossless copy").shortWord())
        assertEquals("Getting", DownloadStatus(DownloadStage.DOWNLOADING, "Downloading 43%").shortWord())
        assertEquals("Adding", DownloadStatus(DownloadStage.SCANNING, "Waiting for Jellyfin").shortWord())
        assertEquals("Added", DownloadStatus(DownloadStage.DONE, "Done").shortWord())
        assertEquals("Try again", DownloadStatus(DownloadStage.FAILED, "Nothing found anywhere").shortWord())
        for (st in DownloadStage.values()) assertTrue(DownloadStatus(st, "x").shortWord().length <= "Try again".length)
    }
}
