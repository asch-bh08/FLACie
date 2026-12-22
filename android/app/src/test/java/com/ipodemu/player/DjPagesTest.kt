package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** A page asked of the DJ opens that page on the phone, as it does on the web (22 Dec, 3v2): the charts opened Home, and the library opened Explore. */
class DjPagesTest {
    @Test fun libraryAndCharts() {
        assertEquals(Tab.LIBRARY.root, DjPages.SCREENS["library"])
        assertEquals(Screen.Library, DjPages.SCREENS["charts"])   // Explore, on its Charts tab
    }

    @Test fun aJamYouAreInIsShownNotStartedAgain() {
        assertEquals("show", DjPages.jam("start", inJam = true)); assertEquals("start", DjPages.jam("start", inJam = false)); assertEquals("leave", DjPages.jam("leave", inJam = true))
    }

    @Test fun onlyHomeOpensHome() = assertEquals(setOf("home"), DjPages.SCREENS.filterValues { it == Screen.Home }.keys)

    /** The names the server can answer with, read from its own code: a new one without a page here fails. */
    @Test fun everyPageTheServerNamesHasOneHere() {
        val cs = File("../../ipodsync/src/FLACie.Core/Dj/DjControls.cs").readText()
        val asked = Regex("""\(\?<p>(settings.*?)\)\(\?: page""").find(cs)!!.groupValues[1]
        val plain = asked.replace(Regex("""\(\?:[^()]*\)\??"""), "").split("|")   // the names without their optional endings
        val renamed = Regex(""""([^"]+)" => "([a-z]+)"""").findAll(cs.substringAfter("""pg.Groups["p"].Value switch""").substringBefore("var x => x")).toList()
        val said = Regex(""""([a-z ]+)"""").findAll(cs.substringAfter("""pg.Groups["p"].Value switch""").substringBefore("var x => x")).map { it.groupValues[1] }.toSet()
        val pages = plain.filter { it !in said && it != "import" && "?" !in it }.toSet() + renamed.map { it.groupValues[2] } + "import"
        assertTrue("read too few names: $pages", pages.size >= 18 && "charts" in pages && "library" in pages)
        assertEquals(emptySet<String>(), pages - DjPages.SCREENS.keys - setOf("dj"))   // (the DJ's settings are a part of Settings: openForDj)
    }
}
