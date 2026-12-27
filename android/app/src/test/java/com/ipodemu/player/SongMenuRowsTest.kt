package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Owner, 21 Dec (3l5): the song menu as in the mockup, as the web's (3l5-song-menu.spec.ts): Start a radio from this, and Song info. */
class SongMenuRowsTest {
    @Test fun songInfoListsTheFacts() {
        val f = SongFacts.of("Greatest Hits", 1993, 270_000, "/music/What Is Love.flac", 31_457_280, "Dance")
        assertEquals(listOf("Album" to "Greatest Hits (1993)", "Length" to "4:30", "Format" to "FLAC", "Size" to "30.0 MB", "Genre" to "Dance"), f)
    }
    @Test fun longOnesHaveHours() = assertEquals("1:01:05", SongFacts.of("", 0, 3_665_000, "x", 0, "").first { it.first == "Length" }.second)
    @Test fun theMenuHasBothRows() {
        val src = java.io.File("src/main/java/com/ipodemu/player/PlayerUi.kt").readText()
        assertTrue("Start a radio from this" in src); assertTrue("SheetItem(\"Song info\"" in src)
    }

    private fun row(label: String, group: String? = "g") = SheetItem(label, Glyph.LIST, group = group) {}

    /** 4d7 (23 Dec): short first; behind More every other row, once, in the web's order, and one nobody listed last instead of lost. */
    @Test fun theRestIsAllThereOnceInOrder() {
        val rate = SheetItem("Rate", Glyph.STAR) {}.also { it.stars = 3 }
        val all = listOf("Go to artist", "Go to album", "Start a radio from this", "Song info", "Share", "Remove from offline", "Not for me").map { row(it) } + rate +
            listOf("Rate", "The DJ and this song", "✦ Hi-Res version", "Make a version", "Fix the match", "Something new", "Select songs").map { row(it) }
        val out = SongMenuShort.rest(all)
        assertEquals(listOf("Start a radio from this", "Remove from offline", "Make a version", "Rate", "The DJ and this song", "Not for me", "Song info", "Fix the match", "✦ Hi-Res version", "Select songs", "Something new"), out.map { it.label })
        assertEquals(3, out.first { it.label == "Rate" }.stars); assertTrue(out.none { it.group != null })
    }

    /** The short menu is one list: no "Go to" heading in it, which pushed More under the screen's edge (23 Dec). */
    @Test fun theEverydayRowsHaveNoHeadings() {
        val out = SongMenuShort.everyday(listOf("Go to artist", "Go to album", "Song info", "Share").map { row(it) })
        assertEquals(listOf("Go to artist", "Go to album", "Share"), out.map { it.label }); assertTrue(out.none { it.group != null })
    }

    @Test fun aPlaylistsOwnRowsStandInOneBar() {
        val extra = listOf(row("Move up", null), row("Move to top", null), row("Move down", null), row("Remove from playlist", null), row("Select songs"))
        assertEquals(listOf("Move to top", "Move up", "Move down", "Remove from playlist"), SongMenuShort.bar(extra).map { it.label })
    }

    /** A move that can do nothing stays in its place, dim, and stays so in the copies the menu makes (23 Dec). */
    @Test fun aMoveThatCanDoNothingKeepsItsPlace() {
        val first = listOf(row("Move up", null).also { it.enabled = false }, row("Move to top", null).also { it.enabled = false }, row("Move down", null), row("Remove from playlist", null))
        assertEquals(listOf(false, false, true, true), SongMenuShort.bar(first).map { it.enabled })
        assertTrue(!first[0].under("x").enabled)
    }

    /** 4n6: Now Playing and Up next open the same menu as a list's row, and only add what belongs to them. */
    @Test fun oneSongMenuEverywhere() {
        fun src(name: String) = java.io.File("src/main/java/com/ipodemu/player/$name").readText()
        assertTrue("openTrackSheet(app, nav, t, place = SheetItem(PlayerOptions.LABEL" in src("LivingSleeve.kt")); assertFalse("PlayerMoreSheet" in src("LivingSleeve.kt"))
        assertTrue("openTrackSheet(app, n, p.second, upNextPlace(" in src("UpNextDrawer.kt"))
        assertEquals("Player options", PlayerOptions.LABEL); assertEquals("Speed, sleep timer, sound, settings", PlayerOptions.WORDS)
        assertEquals(listOf("Move to top", "Remove from the queue"), SongMenuShort.bar(listOf(row("Remove from the queue", null), row("Move to top", null))).map { it.label })
    }

    /** Song info draws each fact with its value; only the names were there (23 Dec). */
    @Test fun songInfoIsReadNotTapped() {
        val src = java.io.File("src/main/java/com/ipodemu/player/PlayerUi.kt").readText().substringAfter("internal fun songInfoSheet").substringBefore("\n}")
        assertTrue("it.fact = true" in src); assertTrue("item.fact" in java.io.File("src/main/java/com/ipodemu/player/Kit.kt").readText())
    }

    @Test fun withoutAConnectionNobodyElseIsBlamed() {
        assertEquals("MusicBrainz did not answer. Try again in a minute.", noAnswer("MusicBrainz", online = true))
        assertTrue(noAnswer("MusicBrainz", online = false).startsWith("No connection"))
    }

    /** The words under More for this song name the DJ only when it is behind it (23 Dec). */
    @Test fun moreNamesOnlyWhatIsThere() {
        assertEquals("Save, radio, rate, info", SongMenuShort.what(listOf(row("Rate"), row("Song info"))))
        assertEquals("Save, radio, rate, the DJ, info", SongMenuShort.what(listOf(row("Rate"), row("The DJ and this song"))))
    }
}
