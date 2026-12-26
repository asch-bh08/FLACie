package com.ipodemu.player

import com.ipodemu.library.LinkAnswers
import com.ipodemu.library.TapToEar
import org.junit.Assert.assertEquals
import org.junit.Test

/** The page behind a share link (4l7) and an album's missing songs in their places (4l8). */
class SharedSongsTest {
    private fun song(t: String) = TapToEar.track("https://w.example.test", "Artist", t, "", 0).copy(path = "file/$t")
    private val stream = { s: com.ipodemu.library.RadioStations.Song -> TapToEar.track("https://w.example.test", s.artist, s.title, "", 0) }
    private val list = LinkAnswers.parse("""{"kind":"list","name":"Trip","by":"Alex","of":"playlist","count":3,"tracks":[{"artist":"Artist","title":"One"},{"artist":"Artist","title":"Two"},{"artist":"Artist","title":"One"}]}""") as LinkAnswers.ListOf

    @Test fun `it says who shared it, and an older server's answer still reads`() {
        assertEquals("Alex" to "playlist", list.by to list.of)
        val old = LinkAnswers.parse("""{"kind":"list","name":"Trip","count":1,"tracks":[{"artist":"A","title":"B"}]}""") as LinkAnswers.ListOf
        assertEquals("" to "", old.by to old.of)
    }

    @Test fun `it plays the songs that are here, each once, and lists the rest`() {
        val s = SharedSongs.of(list, { t, _ -> if (t == "One") song(t) else null }, stream)
        assertEquals(listOf("One"), s.here.map { it.title }); assertEquals(listOf("Two" to "Artist"), s.rest); assertEquals(s.here, s.plays)
    }

    @Test fun `with none of them here they stream, and offline nothing plays`() {
        assertEquals(listOf("One", "Two"), SharedSongs.of(list, { _, _ -> null }, stream).plays.map { it.title })
        assertEquals(emptyList<Any>(), SharedSongs.of(list, { _, _ -> null }, null).plays)
    }

    @Test fun `a saved list gets a free name`() {
        assertEquals("Trip", SharedSongs.freeName("Trip", listOf("Other")))
        assertEquals("Trip 3", SharedSongs.freeName("Trip", listOf("trip", "Trip 2")))
    }

    @Test fun `a missing song pressed plays the album in its order from there`() {
        val here = listOf(song("One"), song("Three"))
        val before = mapOf(1 to listOf("Two" to "Artist"), 2 to listOf("Four" to "Artist"))
        val (q, at) = albumWhole(here, before, "Two" to "Artist") { (t, a) -> stream(com.ipodemu.library.RadioStations.Song(t, a, 0)) }
        assertEquals(listOf("One", "Two", "Three", "Four"), q.map { it.title }); assertEquals(1, at)
    }

    @Test fun `a row says the format and not where it comes from`() {
        assertEquals("Streaming · AAC 131k", TapToEar.rowLabel(TapToEar.Info("youtube", "AAC", 131)))
        assertEquals("Streaming", TapToEar.rowLabel(TapToEar.Info("", "", 0)))
    }
}
