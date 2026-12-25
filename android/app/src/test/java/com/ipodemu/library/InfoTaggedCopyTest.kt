package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Test

/** 3b6 (owner, 19 Dec: "…"): Song info of a file with no tags fills the album, year, genre and track number
 *  from the library's other copy of the song that has them, as the web does (TrackInfoPanel, Library.BestTagged). */
class InfoTaggedCopyTest {
    private fun t(path: String, album: String = "", genre: String = "", trackNo: Int = 0, year: Int = 0) =
        Track(path, "Quiet Copy", "Untagged Lab", album, "Untagged Lab", genre, trackNo, 0, 180_000, year, true, null, 0, 0, TrackSource.JELLYFIN)

    @Test fun anUntaggedFileTakesTheTaggedCopy() {
        val bare = t("a"); val tagged = t("b", "Quiet Album", "Ambient", 4, 2011)
        assertSame(tagged, InfoLines.bestTagged(bare, listOf(bare, tagged)))
        assertSame(tagged, InfoLines.bestTagged(bare, listOf(tagged, bare)))
    }

    @Test fun aTaggedFileOrOneWithNoBetterCopyKeepsItsOwn() {
        val bare = t("a"); val tagged = t("b", "Quiet Album", "Ambient", 4, 2011)
        assertSame(tagged, InfoLines.bestTagged(tagged, listOf(bare, tagged)))
        assertSame(bare, InfoLines.bestTagged(bare, listOf(bare)))
        assertSame(bare, InfoLines.bestTagged(bare, emptyList()))
    }

    /** 24 Dec: with no tagged copy the chosen match fills the album and the year; a copy's own words come before it, row by row. */
    @Test fun theChosenMatchFillsWhatNoCopyKnows() {
        val bare = t("a")
        InfoLines.known(bare, listOf(bare), "Quiet Album", 2011).let { assertEquals("Quiet Album" to 2011, it.album to it.year); assertEquals("a", it.path) }
        InfoLines.known(bare, listOf(bare, t("b", "From The Library", "Ambient", 4)), "Quiet Album", 2011).let { assertEquals("From The Library" to 2011, it.album to it.year); assertEquals("Ambient", it.genre) }
        InfoLines.known(t("a", "Own Album", year = 1999), emptyList(), "Quiet Album", 2011).let { assertEquals("Own Album" to 1999, it.album to it.year) }
        InfoLines.known(bare, emptyList(), "", 0).let { assertEquals("" to 0, it.album to it.year) }
    }

    /** A song with no album at all gets the album the catalogue has it on; a song that has one keeps it. */
    @Test fun aSongWithNoAlbumIsLookedUp() {
        val found = listOf(Triple("Quiet Copy", "Untagged Lab", "Quiet Album"))
        assertEquals("Quiet Album", SearchLayout.originalAlbum(t("a"), found)); assertNull(SearchLayout.originalAlbum(t("a", "Own Album"), found))
    }
}
