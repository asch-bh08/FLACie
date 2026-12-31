package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The DJ's playlist steps on the phone's playlists: by name, through UserData so they sync as any edit does. */
class DjPlaylistEditsTest {
    private fun ud() = UserData(kotlin.io.path.createTempDirectory("djedits").toFile())

    @Test fun addingMakesTheMissingPlaylistAndSkipsRepeats() {
        val u = ud(); var synced = 0; u.onChanged = { synced++ }
        val e = DjPlaylistEdits(u)
        e.add("Pop", listOf("a", "b"))
        e.add("pop", listOf("b", "c"))
        assertEquals(1, u.playlists.size)
        assertEquals(listOf("a", "b", "c"), u.playlists[0].paths)
        assertEquals("Pop", u.playlists[0].name)
        assertTrue(synced > 0)
    }

    /** 4l1: a hundred songs added are one change to save and send, not a hundred. */
    @Test fun manySongsAreOneChange() {
        val u = ud(); val id = u.createPlaylist("Pop", "s5").id; var synced = 0; u.onChanged = { synced++ }; val heard = ArrayList<String>(); u.onListen = { _, p, _ -> heard += p }
        u.addToPlaylist(id, List(100) { "s$it" } + "s1")
        assertEquals(1, synced); assertEquals(listOf("s5") + List(100) { "s$it" }.filter { it != "s5" }, u.playlists[0].paths); assertEquals(99, heard.size)
        u.addToPlaylist(id, emptyList()); assertEquals(1, synced)
    }

    /** 4q8, "undo that": what the DJ did to the playlists is put back, and what the person changed since is left. */
    @Test fun anUndoPutsThePlaylistsBack() {
        val u = ud(); val e = DjPlaylistEdits(u)
        e.add("Pop", listOf("a", "b", "c")); e.add("Old", listOf("x"))
        val before = e.now()
        e.remove("Pop", listOf("b")); e.create("New", listOf("q")); u.deletePlaylist(u.playlists.first { it.name == "Old" }.id)
        val after = e.now()
        assertEquals(3, e.putBack(before, after).size)
        assertEquals(listOf("a", "b", "c"), u.playlists.first { it.name == "Pop" }.paths)
        assertEquals(listOf("x"), u.playlists.first { it.name == "Old" }.paths); assertTrue(u.playlists.none { it.name == "New" })
        val was = e.now(); e.add("Pop", listOf("d")); val left = e.now(); e.add("Pop", listOf("mine"))
        assertEquals(listOf("Pop was changed since, so I left it."), e.putBack(was, left)); assertTrue("mine" in u.playlists.first { it.name == "Pop" }.paths)
    }

    @Test fun removingTakesOnlyThoseSongsAndIgnoresAMissingPlaylist() {
        val u = ud(); val e = DjPlaylistEdits(u)
        e.add("Pop", listOf("a", "b", "c"))
        e.remove("POP", listOf("b"))
        e.remove("Nope", listOf("a"))
        assertEquals(listOf("a", "c"), u.playlists[0].paths)
        assertEquals(1, u.playlists.size)
    }

    @Test fun creatingFillsAndRenamingKeepsTheSongs() {
        val u = ud(); val e = DjPlaylistEdits(u)
        e.create("Backroads", listOf("x", "y"))
        e.rename("backroads", "Country Roads")
        assertEquals("Country Roads", u.playlists[0].name)
        assertEquals(listOf("x", "y"), u.playlists[0].paths)
        e.rename("Missing", "Other"); e.rename("Country Roads", " ")
        assertEquals("Country Roads", u.playlists[0].name)
        e.create("Empty", emptyList())
        assertEquals(emptyList<String>(), u.playlists.first { it.name == "Empty" }.paths)
        assertNull(u.playlists.firstOrNull { it.name == "Other" })
    }

    @Test fun somebodyElsesOfThatNameIsLeftAlone() {
        val u = ud(); val e = DjPlaylistEdits(u)
        val dads = UserPlaylist("jfdad", "Pop", mutableListOf("a"), theirs = true); u.playlists.add(dads)
        e.add("Pop", listOf("b"))
        e.remove("Pop", listOf("a"))
        assertEquals(listOf("a"), dads.paths)
        assertEquals(listOf("b"), u.playlists.first { !it.theirs }.paths)
    }
}
