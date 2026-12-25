package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File

/**
 * "Placement happened before lookahead" stopped the app on Home twice as the screen changed size (23 and 24 Dec, by the home-short walk). Compose can only stop on
 * that inside a lookahead scope, and the only one was the shared transition round the whole app, for one flying cover ([CoverTrip] does it now). It also
 * laid every page out twice. So: no such scope anywhere in the app.
 */
class NoLookaheadTest {
    @Test fun nothingInTheAppOpensALookaheadScope() {
        val scope = Regex("""\b(SharedTransitionLayout|SharedTransitionScope|LookaheadScope|animateBounds)\s*[({]""")
        val found = File("src/main/java").walkTopDown().filter { it.extension == "kt" }.flatMap { f -> f.readLines().mapIndexedNotNull { i, l -> if (scope.containsMatchIn(l.substringBefore("//"))) "${f.name}:${i + 1}" else null } }.toList()
        assertEquals(emptyList<String>(), found)
    }
}
