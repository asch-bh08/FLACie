package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** A pattern with \p{L} or \p{N} takes over 64 KB outside Java's own memory. Made inside a function that runs for every song, they used up the phone's memory
 *  maps and the app ended without a word while Songs was scrolled (27 Dec, with 10,000 songs; seen in the released beta too). They are made once. */
class RegexOnceTest {
    /** Those that run once for one press or one web answer, never for each song. */
    private val fine = setOf("ListMakers.kt", "OpenSources.kt", "SlskdClient.kt", "BrowseTree.kt")

    @Test fun noLetterPatternIsMadeInsideAFunction() {
        val src = File("src/main/java/com/ipodemu"); assertTrue(src.isDirectory)
        val bad = src.walk().filter { it.extension == "kt" && it.name !in fine }.flatMap { f ->
            f.readLines().mapIndexedNotNull { i, l -> if (Regex("""Regex\(.*\\p\{""").containsMatchIn(l) && !Regex("""^\s*(private |internal )*val \w+ = """).containsMatchIn(l)) "${f.name}:${i + 1}" else null }
        }.toList()
        assertEquals("make it once, beside the function (Track.kt: nonAlnum)", emptyList<String>(), bad)
    }

    @Test fun aStationIsFoundInALargeLibraryWithoutReadingANameTwice() {
        val songs = List(10_000) { i -> Track("/s$i", "Song $i", "Artist ${i % 500}", "Album ${i % 900}", "", if (i % 9 == 0) "Hip-Hop" else "Rock", 1, 1, 200_000, 2000, true, null, 0, 0, TrackSource.JELLYFIN) }
        assertEquals(40, RadioStations.fromLibrary("hip hop", songs, take = 40)!!.songs.size)
    }
}
