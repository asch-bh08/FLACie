package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Owner, 13 Dec (1d1b): a song kept on a greatest hits shows the album it first came out on (the web's OriginalAlbum). */
class OriginalAlbumTest {
    private fun lib(album: String) = Track(path = "/m/x.flac", title = "Love Is All Around", artist = "DJ BoBo", album = album, albumArtist = "DJ BoBo", genre = "",
        trackNo = 1, discNo = 1, durationMs = 230_000, year = 2018, isMusic = true, artKey = null, mtime = 0, size = 0, source = TrackSource.JELLYFIN)

    @Test fun aSongOnAGreatestHitsShowsItsOwnAlbum() = assertEquals("There Is a Party", SearchLayout.originalAlbum(lib("25 Years - Greatest Hits"),
        listOf(Triple("Love Is All Around", "DJ BoBo", "25 Years - Greatest Hits"), Triple("Love Is All Around", "DJ BoBo", "There Is a Party"))))
    @Test fun aSongOnItsOwnAlbumKeepsIt() = assertNull(SearchLayout.originalAlbum(lib("There Is a Party"), listOf(Triple("Love Is All Around", "DJ BoBo", "Other"))))
    @Test fun anotherArtistsCopyIsNeverTaken() = assertNull(SearchLayout.originalAlbum(lib("Greatest Hits"), listOf(Triple("Love Is All Around", "Wet Wet Wet", "End of Part One"))))
}
