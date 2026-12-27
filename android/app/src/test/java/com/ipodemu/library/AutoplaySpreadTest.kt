package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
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

    // owner, 5 Dec: "…"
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

    /** 25 Dec (4j7): the same titles as the server's AutoplaySpreadTests. */
    @Test fun `a queue knows a song by its title without the version`() {
        for ((title, key) in listOf("Dreamer Extended Mix" to "dreamer", "Dreamer (Armin Remix)" to "dreamer", "Dreamer - Live at Wembley" to "dreamer", "Dreamer Club Edit" to "dreamer",
            "Dreamer 12 Inch Mix" to "dreamer", "Ignition Remix" to "ignition", "Dreamers" to "dreamers", "Long Live" to "long live", "Club Can't Handle Me" to "club can t handle me", "Remix" to "remix"))
            assertEquals(title, key, tuneKey(title))
    }

    /** 25 Dec (4j7), the same as the web's One_song_pressed_on_an_album_leaves_out_its_own_other_versions. */
    @Test fun oneSongPressedOnAnAlbumLeavesOutItsOwnOtherVersions() {
        fun on(title: String, album: String) = Track(path = "/$album/$title", title = title, artist = "Livin' Joy", album = album, albumArtist = "Livin' Joy", genre = "", trackNo = 1, discNo = 1,
            durationMs = 200_000, year = 1994, isMusic = true, artKey = null, mtime = 0, size = 0)
        fun said(r: Pair<List<Track>, Int>) = "${r.second}: " + r.first.joinToString { it.title }
        val single = listOf(on("Dreamer (Radio Edit)", "Dreamer"), on("Dreamer (Club Mix)", "Dreamer"), on("Dreamer Dub", "Dreamer"))
        assertEquals("0: Dreamer (Club Mix)", said(AutoplaySpread.pressed(single, 1)))
        val album = listOf("Follow the Rules", "Dreamer (Club Mix)", "Dreamer", "Don't Stop Movin'", "Dreamer - Live").map { on(it, "Don't Stop Movin'") }
        assertEquals("1: Follow the Rules, Dreamer, Don't Stop Movin'", said(AutoplaySpread.pressed(album, 2)))
        assertEquals(album to 3, AutoplaySpread.pressed(album, 3))
        val playlist = listOf(on("Dreamer", "One"), on("Dreamer (Club Mix)", "Two")); assertEquals(playlist to 0, AutoplaySpread.pressed(playlist, 0))
        // the parts of one work are not versions of each other: the rest of it follows the one pressed
        for (titles in listOf(listOf("Symphony No. 5 - I. Allegro", "Symphony No. 5 - II. Andante"), listOf("The Wall (Part 1)", "The Wall (Part 2)"),
            listOf("The Book - Chapter 1", "The Book - Chapter 2"), listOf("Suite - I. Prelude (Live)", "Suite - II. Dance (Live)"))) {
            val work = titles.map { on(it, "One Work") }; assertEquals(work to 0, AutoplaySpread.pressed(work, 0))
        }
        val az = listOf(on("Dream On", "Zero"), on("Dreamer", "One"), on("Dreamer (Club Mix)", "Two"), on("Dreamers", "Three"))
        assertEquals("1: Dream On, Dreamer, Dreamers", said(AutoplaySpread.pressed(az, 1, found = true)))
        val skits = listOf(on("Interlude", "One"), on("Song", "One"), on("Interlude", "One")); assertEquals(skits to 0, AutoplaySpread.pressed(skits, 0))
        for ((title, key) in listOf("Dreamer - Skrillex Edit" to "dreamer", "Dreamer (Sped Up)" to "dreamer", "Dreamer (Original)" to "dreamer", "Dreamer – Live" to "dreamer",
            "Song feat. X (Part 2)" to "song part 2", "Medley - Live and Let Die" to "medley live and let die", "Sgt. Pepper (Reprise)" to "sgt pepper reprise",
            "Dreamer (feat. Janice) (2009 Remaster)" to "dreamer", "The Wall (Part 2) [Live]" to "the wall part 2", "!!!" to "!!!"))
            assertEquals(title, key, pieceKey(title))
    }

    /** 25 Dec (4j7): the rule runs at the press, so it may cost nothing to notice, on all songs A to Z as well. */
    @Test fun theRuleIsQuickOnAWholeLibrary() {
        val all = (0 until 30_000).map { Track(path = "/$it", title = if (it % 10 == 0) "Dream $it (Club Mix)" else "Word$it Song", artist = "A${it % 900}", album = "B${it % 3000}", albumArtist = "", genre = "",
            trackNo = 1, discNo = 1, durationMs = 200_000, year = 0, isMusic = true, artKey = null, mtime = 0, size = 0) }
        AutoplaySpread.pressed(all, 20, found = true)
        val ms = (1..5).minOf { n -> val t0 = System.nanoTime(); AutoplaySpread.pressed(all, n * 10, found = true); (System.nanoTime() - t0) / 1_000_000.0 }
        println("pressed on 30,000 songs: $ms ms"); assertTrue("$ms ms", ms < 250)
    }
    /** 27 Dec: "Heroes" (its quotes are part of the title), '39 and $ stand at the top of a real library, and each press of one took all of its titles apart. */
    @Test fun aTitleThatBeginsWithASignIsNotHeldAgainstTheWholeLibrary() {
        val same = AutoplaySpread::startsTheSame
        for ((a, b) in listOf("\"Heroes\"" to "Heroes (Live)", "Heroes" to "\"Heroes\" - 2017 Remaster", "\"Heroes\"" to "\"Heroes\" (Single)", "'39" to "39 (Live)", "$" to "$ (Remix)", "Dreamer" to "dreamer dub", "!!!" to "!!!")) assertTrue("$a, $b", same(a, b))
        for ((a, b) in listOf("\"Heroes\"" to "Hero", "Dream" to "Dreamer", "A" to "All Night", "$" to "Dollar", "'39" to "Song 39", "Song" to "", "" to "Song", "$" to "")) assertTrue("$a, $b", !same(a, b))
        val all = (0 until 14_000).map { "Word$it Song" } + listOf("\"Heroes\"", "Heroes (Live)", "'39", "$", "&burn")
        for (t in listOf("\"Heroes\"", "'39", "$", "&burn")) assertTrue(t, all.count { same(t, it) } <= 2)
    }
}
