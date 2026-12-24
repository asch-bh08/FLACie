package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DownloadLogViewTest {
    private fun rec(done: Boolean, source: String?, message: String) =
        DownloadRecord("1", "Song · Artist", "Search", 0, 1, done, source, message, "/music/Artist/Song.flac", null, listOf(TrailStep(0, "soulseek", "Soulseek had nothing", true)))

    private val sourceWords = listOf("Soulseek", "Lidarr", "YouTube", "Archive", "Audius", "Jamendo", "/music", "peer")

    private fun assertNoSources(s: String) = sourceWords.forEach { assertFalse("'$s' names $it", s.contains(it, ignoreCase = true)) }

    // the cover fills with its colour as the song comes (owner, 17 Dec, pick 6B), never backwards from looking to downloading to adding
    @Test fun theCoverFillsAsTheSongComes() {
        val s = listOf("Searching Soulseek", "Downloading 10%", "Downloading 90%", "Importing into the library").map(DownloadLogView::share)
        assertEquals(s.sorted(), s); assertTrue(s.first() > 0f && s.last() < 1f); assertEquals(.6f, DownloadLogView.share("Downloading from a peer"), .001f)
    }

    // owner, 9 Dec (PLAN-2026-12-09-speed §4): non-admins see no source lines or addresses, on web and phone
    @Test fun nonAdminsSeeNoSourcesAnywhere() {
        assertNoSources(DownloadLogView.intro(admin = false, webAvailable = true))
        assertNoSources(DownloadLogView.intro(admin = false, webAvailable = false))
        DownloadLogView.sections(admin = false).forEach { assertNoSources(it.second) }
        assertNoSources(DownloadLogView.message(rec(true, "soulseek", "Got it from Soulseek peer bob"), admin = false))
        assertNoSources(DownloadLogView.message(rec(false, "lidarr", "Lidarr had nothing"), admin = false))
        assertNoSources(DownloadLogView.runningMessage("Searching Soulseek…", admin = false))
        assertFalse(DownloadLogView.showsSources(admin = false))
    }

    @Test fun nonAdminsReadTheSongsStateInWholeWords() {
        assertEquals("Ready to play", DownloadLogView.message(rec(true, "soulseek", "Got it"), admin = false))
        assertEquals("Couldn't get this song", DownloadLogView.message(rec(false, null, "Nothing found"), admin = false))
        assertEquals(DownloadLogView.SERVER_FULL, DownloadLogView.message(rec(false, null, "The music disk is full: no new songs until there is room"), admin = false))
        assertEquals("Downloading 45%", DownloadLogView.runningMessage("Downloading 45 % from Soulseek…", admin = false))
        assertEquals("Looking for it", DownloadLogView.runningMessage("Searching Soulseek…", admin = false))
        assertEquals("Adding it to your library", DownloadLogView.runningMessage("Importing", admin = false))
        assertEquals("Making sped up: Splitting the song 40%", DownloadLogView.runningMessage("Making sped up: Splitting the song 40%", admin = false))
    }

    @Test fun nonAdminsGetOneDownloadedSectionNotOnePerSource() {
        assertEquals(listOf("running", "failed", "done"), DownloadLogView.sections(admin = false).map { it.first })
        assertEquals("done", DownloadLogView.sectionOf(rec(true, "soulseek", ""), admin = false))
        assertEquals("failed", DownloadLogView.sectionOf(rec(false, "soulseek", ""), admin = false))
    }

    @Test fun adminsKeepEverything() {
        assertTrue(DownloadLogView.showsSources(admin = true))
        assertTrue(DownloadLogView.intro(admin = true, webAvailable = true).contains("Soulseek"))
        assertEquals("soulseek", DownloadLogView.sectionOf(rec(true, "soulseek", ""), admin = true))
        assertEquals("lidarr", DownloadLogView.sectionOf(rec(true, "lidarr", ""), admin = true))
        assertEquals("open", DownloadLogView.sectionOf(rec(true, "ytdl", ""), admin = true))
        assertEquals("Got it from Soulseek", DownloadLogView.message(rec(true, "soulseek", "Got it from Soulseek"), admin = true))
        assertEquals("Searching Soulseek…", DownloadLogView.runningMessage("Searching Soulseek…", admin = true))
    }
}
