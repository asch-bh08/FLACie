package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** Text is never cut with "…" (owner, 7 Dec): the fitting rule, a song row's shorter line, and a lint that keeps the ellipsis out of the code. */
class NoCutTest {
    @Test fun aLineThatFitsStaysItsSize() {
        assertEquals(1f, NoCut.scaleFor(200, 300))
        assertEquals(1f, NoCut.scaleFor(300, 300))
    }

    @Test fun aLittleTooLongShrinksToFit() {
        val s = NoCut.scaleFor(330, 300)!!
        assertTrue(s < 1f && s >= NoCut.FLOOR)
        assertTrue(330 * s <= 300f)
    }

    @Test fun tooLongEvenAtTheFloorRolls() {
        assertNull(NoCut.scaleFor(400, 300))
        assertNull(NoCut.scaleFor(1000, 0))
    }

    @Test fun aSongRowDropsTheAlbumWholeNotHalfTheArtist() {
        assertEquals("Akon · Konvicted", NoCut.songLine(null, "Akon", "Konvicted"))
        assertEquals("Akon", NoCut.songLine(null, "Akon", "Konvicted", dropAlbum = true))
        assertEquals("Song · Akon", NoCut.songLine("Song", "Akon", "Konvicted", dropAlbum = true))
        assertEquals("Konvicted", NoCut.songLine(null, "", "Konvicted", dropAlbum = true))
        assertEquals("Akon", NoCut.songLine(null, "Akon", ""))
    }

    /** No code cuts text with "…": no TextOverflow.Ellipsis, no ellipsize="end" in a layout, no `take(n) + "…"`. */
    @Test fun noEllipsisInTheCode() {
        val hits = ArrayList<String>()
        File("src/main/java").walkTopDown().filter { it.extension == "kt" }.forEach { f ->
            f.readLines().forEachIndexed { i, line ->
                val code = line.substringBefore("//")
                if ("TextOverflow.Ellipsis" in code || Regex("""\.take\(\d+\)\s*\+\s*"…"""").containsMatchIn(code)) hits.add("${f.name}:${i + 1}")
            }
        }
        File("src/main/res").walkTopDown().filter { it.extension == "xml" }.forEach { f ->
            f.readLines().forEachIndexed { i, line -> if (Regex("""ellipsize="(end|start|middle)"""").containsMatchIn(line)) hits.add("${f.name}:${i + 1}") }
        }
        // MicTurn's car line is cut for the car's own screen (Android Auto draws it; the phone never does)
        hits.removeAll { it.startsWith("MicTurn.kt") }
        assertTrue("Text cut with an ellipsis; use NoCutText (shrink a little, then roll) instead: $hits", hits.isEmpty())
    }
}
