package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** A favourite made on the web or another phone is kept under that device's path; Favourites lists this phone's copy (matched by title and
 * artist), but its heart looked only for this phone's path, so 3 of 4 favourites showed no heart (and tapping it added a second favourite). */
class FavoriteMatchTest {
    private val webPath = "https://jellyfin.example.ts.net/Audio/abc/stream?static=true"
    private val meta = mapOf(webPath to ("Chandelier" to "Sia"))

    @Test fun the_same_path_is_its_own_favourite() {
        assertEquals("/m/a.flac", FavoriteMatch.storedFor("/m/a.flac", matchKey("A", "B"), listOf("/m/a.flac"), emptyMap()))
    }

    @Test fun another_devices_copy_of_the_song_counts() {
        assertEquals(webPath, FavoriteMatch.storedFor("/m/Sia - Chandelier.flac", matchKey("Chandelier", "Sia"), listOf(webPath), meta))
    }

    @Test fun a_different_song_does_not() {
        assertNull(FavoriteMatch.storedFor("/m/x.flac", matchKey("Elastic Heart", "Sia"), listOf(webPath), meta))
    }

    /** Quick picks, the mixes and Listen again looked for a like by its path alone, so one given to another copy counted for nothing (4u4). */
    @Test fun a_like_given_to_another_copy_counts_for_the_one_in_the_library() {
        fun t(path: String, title: String, artist: String) = Track(path, title, artist, "", "", "", 1, 1, 200_000, 2010, true, null, 0L, 0L)
        val songs = listOf(t("/m/gold.flac", "Gold Dust", "DJ Fresh"), t("/m/a.flac", "A", "B"), t("/m/other.flac", "Other", "DJ Fresh"))
        val far = "https://files.example.net/file?path=gold.flac"
        assertEquals(setOf("/m/a.flac", "/m/gold.flac"), FavoriteMatch.inLibrary(listOf(far, "/m/a.flac"), mapOf(far to ("Gold Dust (feat. Ms Dynamite)" to "DJ Fresh")), songs))
    }
}
