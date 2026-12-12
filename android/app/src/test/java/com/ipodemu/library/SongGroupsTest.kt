package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Test

/** Search's rows (owner, 11 Dec ~23:10, replacing 6 Nov's "+N versions" fold): one recording is one row however many places have it; a mix, a remix
 *  or an edit is a row of its own, as Spotify lists them. */
class SongGroupsTest {
    private fun s(artist: String, title: String) = WebCatalog.Song(artist, title, "", null, 200_000, 0, 0)

    @Test fun eachDifferentVersionIsItsOwnRow() {
        val found = listOf(
            s("The Source", "You Got the Love (feat. Candi Staton)"), s("Florence + the Machine", "You Got the Love"),
            s("The Source", "You Got the Love (Now Voyager Mix)"), s("The Source", "You Got the Love - 2006 Remix"), s("Candi Staton", "You Got the Love"),
            s("The Source", "You Got the Love (New Voyager Radio Edit)"),
        )
        val g = WebCatalog.groups(found)
        assertEquals(6, g.size)
        assertEquals(found.map { it.title }, g.map { it.first.title })
    }

    @Test fun theSameRecordingFromSeveralPlacesIsOneRow() {
        val found = listOf(s("Florence + the Machine", "Dog Days Are Over"), s("Florence + The Machine", "Dog Days Are Over (2011 Remaster)"),
            s("Florence + the Machine", "Dog Days Are Over [Explicit]"), s("Florence + the Machine", "Dog Days Are Over (Live at the Brits)"))
        val g = WebCatalog.groups(found)
        assertEquals(listOf("Dog Days Are Over", "Dog Days Are Over (Live at the Brits)"), g.map { it.first.title })
        assertEquals(2, g[0].second.size)
    }
}
