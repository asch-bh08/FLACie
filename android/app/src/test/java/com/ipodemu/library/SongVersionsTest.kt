package com.ipodemu.library

import org.junit.Assert.*
import org.junit.Test

/** Which songs Autoplay takes for one song (4j7, 24 Dec); the web's SongVersionsTests, case for case. */
class SongVersionsTest {
    private fun song(title: String, artist: String) = Track(title + artist, title, artist, "Album", artist, "Dance", 1, 1, 200_000, 1995, true, null, 0, 0, TrackSource.JELLYFIN)
    private val dreamer = SongVersions(listOf(song("Dreamer", "Livin' Joy")))

    @Test fun aVersionOfASongIsThatSong() {
        for ((t, a) in listOf("Dreamer (Extended Mix)" to "Livin' Joy", "Dreamer Extended Mix" to "Livin' Joy", "Dreamer - Radio Edit" to "Livin' Joy", "Dreamer Club Mix" to "Livin' Joy", "Dreamer 12 Inch Version" to "Livin' Joy",
            "Dreamer (Live)" to "Livin' Joy", "Dreamer" to "Livin' Joy", "Dreamer (Junior Remix)" to "Junior", "Dreamer" to "Junior & Livin' Joy", "Dreamer Remix" to "Livin' Joy feat. Junior")) assertTrue("$t by $a", dreamer.has(t, a))
    }
    @Test fun anotherSongIsNot() {
        for ((t, a) in listOf("Dreamer" to "Supertramp", "Dreamers" to "Livin' Joy", "Don't Stop Movin'" to "Livin' Joy")) assertFalse("$t by $a", dreamer.has(t, a))
    }
    @Test fun aTitleThatIsOnlySuchWordsStaysItself() {
        assertEquals("remix", SongVersions.base("Remix").first); assertEquals("live", SongVersions.base("Live").first); assertEquals("in the mix", SongVersions.base("In the Mix").first)
    }
}
