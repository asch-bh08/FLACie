package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test

/** Same rules as the web's AutoplaySpread: one version of a song; no song dropped for its artist (owner, 5 Dec), a new song not straight after its own artist. */
class AutoplaySpreadTest {
    @Test fun otherVersionsAreTheSameSong() {
        val k = songKey("Dreamer", "Livin' Joy")
        assertEquals(k, songKey("Dreamer - Re-Original 7-inch Mix", "Livin' Joy"))
        assertEquals(k, songKey("Dreamer (Janice Robinson Vocal)", "Livin' Joy"))
        assertNotEquals(k, songKey("Dreamer", "Prince"))
        assertNotEquals(k, songKey("Dreamers", "Livin' Joy"))
    }

    // owner, 5 Dec: "remove the hard cap on artists ... what if I like all the songs from that artist ... no hard caps"
    @Test fun noSongIsDroppedForItsArtist() {
        val songs = listOf("Livin' Joy", "Livin' Joy", "Livin' Joy", "Haddaway", "Livin' Joy", "Corona")
        val next = AutoplaySpread.spread(songs, { it }, "Livin' Joy")
        assertEquals(songs.sorted(), next.sorted())
    }

    @Test fun lovedSongsByOneArtistStayTogetherInTheirOrder() {
        val loved = List(8) { i -> "Yeah Yeah Yeahs$i" } 
        val next = AutoplaySpread.spread(loved.map { it to true }, { "Yeah Yeah Yeahs" }, "Yeah Yeah Yeahs", { it.second })
        assertEquals(loved, next.map { it.first })
    }

    @Test fun aNewSongDoesNotFollowItsOwnArtistWhenSomethingElseCan() {
        val next = AutoplaySpread.spread(listOf("A", "A", "B", "C"), { it }, "Q")
        for (i in 1 until next.size - 1) assertNotEquals(next[i - 1], next[i])
        // all one artist: kept, nothing to swap with
        assertEquals(listOf("A", "A", "A"), AutoplaySpread.spread(listOf("A", "A", "A"), { it }, "A"))
    }

    @Test fun autoplayKeepsToWhatWasChosen() {
        val q = (1..30).map { "p$it" } + listOf("auto1", "auto2", "auto3")
        val isAuto = { x: String -> x.startsWith("auto") }
        val seeds = AutoplaySpread.seeds(q, 32, isAuto)
        assertEquals(8, seeds.size); assertEquals("p30", seeds.last()); assertEquals(0, seeds.count(isAuto))
        assertEquals("p10", AutoplaySpread.lead(q, 9, isAuto))
        assertNotEquals(AutoplaySpread.lead(q, 31, isAuto), AutoplaySpread.lead(q, 32, isAuto))
        assertEquals("dreamer", AutoplaySpread.lead(listOf("dreamer", "auto1", "auto2"), 2, isAuto))
    }

    @Test fun searchFoldsVersionsUnderThePlainOne() {
        fun t(title: String, artist: String, p: String) = Track(path = p, title = title, artist = artist, album = "", albumArtist = artist, genre = "", trackNo = 1, discNo = 1,
            durationMs = 200_000, year = 0, isMusic = true, artKey = null, mtime = 0, size = 0)
        val mix = t("Dreamer - Re-Original 7-inch Mix", "Livin' Joy", "/1"); val plain = t("Dreamer", "Livin' Joy", "/2")
        val vocal = t("Dreamer (Janice Robinson Vocal)", "Livin' Joy", "/3"); val prince = t("Dreamer", "Prince", "/4")
        assertEquals(listOf(plain, prince), AutoplaySpread.oneVersion(listOf(mix, prince, plain, vocal)))
        assertEquals(listOf(vocal), AutoplaySpread.oneVersion(listOf(vocal)))
    }
}
