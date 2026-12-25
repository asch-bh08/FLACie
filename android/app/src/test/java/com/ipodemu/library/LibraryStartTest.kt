package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** 3y8, 22 Dec: opening the app never sorts the whole library on the main thread. */
class LibraryStartTest {
    private val src = java.io.File("src/main/java/com/ipodemu/library/Library.kt").readText()
    private fun t(n: Int, title: String, album: String, disc: Int, no: Int) =
        Track("p$n", title, "Someone", album, "Someone", "", no, disc, 180_000, 2000, true, null, 0, 0, TrackSource.JELLYFIN)

    @Test fun theLibraryIsOnlyShownWithItsViewsMade() {
        assertEquals("the list is swapped in one place", 1, Regex("""\btracks = """).findAll(src).count())
        assertTrue("private fun show(list: List<Track>) { val d = views(" in src)
    }

    @Test fun theOrderIsTheSame() {
        val r = java.util.Random(7)
        val all = List(600) { t(it, listOf("The ", "a ", "", "AN ").random(kotlin.random.Random(it)) + "Song ${r.nextInt(90)}", "The Album ${r.nextInt(12)}", r.nextInt(3), r.nextInt(9)) }
        val keys = SortKeys()
        assertEquals(all.sortedWith(compareBy({ it.discNo }, { it.trackNo }, { sortKey(it.title) })), all.sortedWith(keys.trackOrder))
        assertEquals(all.sortedWith(compareBy({ sortKey(it.album) }, { it.discNo }, { it.trackNo }, { sortKey(it.title) })), all.sortedWith(keys.albumOrder))
    }

    /** 4i2, 25 Dec: the saved library is read from two files; the same song is then one object, not two. */
    @Test fun aSongReadTwiceIsKeptOnce() {
        val shown = List(300) { t(it, "Song $it", "Album ${it % 9}", 1, it) }
        val fresh = shown.map { if (it.path == "p7") it.copy(title = "New name") else it.copy() } + t(999, "Extra", "Album", 1, 1)
        val out = LibraryOpen.reuse(fresh, shown.associateBy { it.path })
        assertEquals("nothing is changed by it", fresh, out)
        assertEquals("all but the renamed and the new one", 299, out.count { o -> shown.any { it === o } })
        assertTrue(LibraryOpen.same(shown, shown.map { it.copy() }))
        assertTrue("one renamed is not the same", !LibraryOpen.same(shown, out.dropLast(1)))
        assertTrue("another order is not the same", !LibraryOpen.same(shown, shown.reversed()))
    }

    @Test fun theSameFixesAgainChangeNothing() {
        val some = """{"fixes":[{"id":"877e7bb10eec5eef416c403ebb265f65","album":"Impossible"}],"hidden":["aa"]}"""
        LibraryFixes.parse(some); val v = LibraryFixes.version
        LibraryFixes.parse(some); assertEquals(v, LibraryFixes.version)
        LibraryFixes.parse("""{"fixes":[],"hidden":[]}"""); assertNotEquals(v, LibraryFixes.version)
    }
}
