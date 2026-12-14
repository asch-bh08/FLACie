package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** A song Listen heard, found in the library however either side spelled it (owner, 14 Dec: "it doesn't find it because of naming conventions"). */
class HeardMatchTest {
    private fun t(title: String, artist: String, p: String) = Track(path = p, title = title, artist = artist, album = "", albumArtist = artist, genre = "", trackNo = 1, discNo = 1,
        durationMs = 200_000, year = 0, isMusic = true, artKey = null, mtime = 0, size = 0)
    private val lib = listOf(
        t("Thank You For The Love", "CS()MA!", "/love"),
        t("Family Affair (Radio Edit)", "Mary J. Blige", "/fa"),
        t("Dreamer - Re-Original 7-inch Mix", "Livin' Joy", "/mix"),
        t("Dreamer", "Livin' Joy", "/plain"),
        t("Thank You", "Dido", "/dido"),
    )

    @Test fun any_credited_artist_matches() = assertEquals("/love", HeardMatch.best("Thank You For the Love", "ciaffa, CS()MA! & prodbycso", lib)?.path)
    @Test fun an_edit_or_remix_in_the_library_counts() = assertEquals("/fa", HeardMatch.best("Family Affair", "Mary J Blige", lib)?.path)
    @Test fun the_plain_version_is_preferred_when_heard_plain() = assertEquals("/plain", HeardMatch.best("Dreamer", "Livin Joy", lib)?.path)
    @Test fun the_heard_version_is_preferred_when_named() = assertEquals("/mix", HeardMatch.best("Dreamer (Re-Original 7-inch Mix)", "Livin' Joy", lib)?.path)
    @Test fun another_artists_song_of_that_name_is_not_it() = assertNull(HeardMatch.best("Thank You", "Someone Else", lib))
}
