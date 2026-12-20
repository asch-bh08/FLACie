package com.ipodemu.library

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
}
