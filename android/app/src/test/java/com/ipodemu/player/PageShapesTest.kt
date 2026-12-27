package com.ipodemu.player

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Test

/** A list that is on its way shows its shape from the first frame, never a word alone (4r9): the pages that load a list hold no other kind of wait. */
class PageShapesTest {
    @Test fun noPageWaitsWithAWordAlone() {
        val word = Regex("""(EmptyState\((if [^\n]*)?|BusyLine\(|else )"(Loading|Finding (stations|playlists|songs)|Tuning)[^"\n]*"""")
        val found = listOf("PlayerUi.kt", "ExploreUi.kt", "RadioUi.kt", "StationsUi.kt", "PlaylistRecsUi.kt", "SharedPageUi.kt").flatMap { f ->
            File("src/main/java/com/ipodemu/player/$f").readLines().mapIndexedNotNull { i, l -> if (word.containsMatchIn(l)) "$f:${i + 1}" else null } }
        assertEquals(emptyList<String>(), found)
    }
}
