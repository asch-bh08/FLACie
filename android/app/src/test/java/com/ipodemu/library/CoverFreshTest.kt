package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
import org.junit.Test

/** Owner, 2 Nov: Careless Whisper (Wham!) played with Sia's 1000 Forms of Fear cover. Jellyfin lumps the loose files of a playlist folder into one fake album;
 *  the library corrects the cover key (CoverVetting), but a song saved in a queue before that kept the old key. The library's key wins. */
class CoverFreshTest {
    private fun t(key: String?) = Track(path = "https://jf/Audio/5b1f814986dac358a49fdda528d0b42d/stream?static=true", title = "Careless Whisper", artist = "George Michael",
        album = "The Final", albumArtist = "Wham!", genre = "", trackNo = 6, discNo = 1, durationMs = 300_000, year = 0, isMusic = true, artKey = key,
        mtime = 0, size = 0, source = TrackSource.JELLYFIN)

    @Test fun theLibrarysCoverWinsOverASavedOne() {
        val saved = t("jfffb82c6d51a93f6ece1f7f22a8cd9108")
        val lib = t(CoverVetting.catalogKey(saved))
        assertEquals(lib.artKey, CoverVetting.fresh(saved, lib).artKey)
    }
    @Test fun nothingChangesWhenTheyAgreeOrTheLibraryDoesNotKnowIt() {
        val saved = t("itabc")
        assertSame(saved, CoverVetting.fresh(saved, t("itabc")))
        assertSame(saved, CoverVetting.fresh(saved, null))
    }
    /** 1 Jan: Home's list is on screen before the saved library's covers are judged, and kept the picture from the file for good. */
    @Test fun aListOnScreenFollowsTheLibrary() {
        val file = t("jf5b1f814986dac358a49fdda528d0b42d"); val other = t("itsame").copy(path = "/storage/x.flac", source = TrackSource.LOCAL)
        val shown = listOf(file, other)
        assertEquals(listOf("exright", "itsame"), CoverVetting.fresh(shown) { it.copy(artKey = "exright") }.map { it.artKey })
        assertSame(shown, CoverVetting.fresh(shown) { it })
        assertSame(shown, CoverVetting.fresh(shown) { null })
    }
    @Test fun theLibrarysArtistWinsToo() {
        val saved = t("itabc").copy(artist = "Wham!")
        assertEquals("George Michael", CoverVetting.fresh(saved, t("itabc")).artist)
    }
    @Test fun aSongsOwnReleaseIsPickedBeforeACompilation() {
        assertEquals(true, CoverLookup.pickSingle("Careless Whisper EP", "Careless Whisper"))
        assertEquals(false, CoverLookup.pickSingle("The Final", "Careless Whisper"))
    }
    @Test fun aCoversFileIsNamedByItsKeyAlone() {
        assertEquals("itabc.jpg", CoverLookup.fileName("itabc"))
        assertEquals("exabc.jpg", CoverLookup.fileName("exabc"))
    }
    @Test fun anAlbumIsSearchedWithoutItsBracketedParts() {
        assertEquals("Their Law: The Singles 1990-2005", CoverLookup.searchable("Their Law: The Singles 1990-2005 [CD1]"))
        assertEquals("Experience", CoverLookup.searchable("Experience (Expanded)"))
        assertEquals("(What's the Story)", CoverLookup.searchable("(What's the Story)"))
    }
}
