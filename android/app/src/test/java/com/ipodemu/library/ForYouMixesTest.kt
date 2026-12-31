package com.ipodemu.library

import org.junit.Assert.*
import org.junit.Test

/** The phone's own For You mixes (4j9, 24 Dec): the web's rules (ForYouMixesTests.cs) without what only the server knows; and the server's, kept for the day. */
class ForYouMixesTest {
    private fun song(path: String, title: String, artist: String, genre: String = "", year: Int = 0) = Track(path, title, artist, "$artist album", artist, genre, 1, 1, 200_000, year, true, null, 0, 0, TrackSource.JELLYFIN)
    private fun oneArtistManyVersions(): List<Track> =
        (0 until 6).map { song("a$it", "Hit ${'A' + it}", "Star", "Eurodance", 1995) } + (0 until 10).map { song("r$it", "Hit A (Club Mix $it)", "Star", "Eurodance", 1995) } +
            (0 until 20).flatMap { n -> (0 until 3).map { k -> song("o$n-$k", "Tune $n $k", "Other $n", if (n % 2 == 0) "Trance" else "House", 1996) } }
    private fun daily(l: List<Mix>) = l.first { it.id == "daily0" }

    @Test fun theNoiseIsTheWebsNumber() {
        assertEquals(0.07809102558530867, ForYouMixes.noise("a|b", 20442, "daily0"), 1e-12)
        assertEquals(0.12556746043264866, ForYouMixes.noise("dreamer|livin joy", 20443, "discover"), 1e-12)
        assertEquals(0.8426771515514702, ForYouMixes.noise("sigur rós", 20500, "genre:rock"), 1e-12)
    }
    /** The processor time this thread has used, ns: with a release building beside the test the clock said 8 s for work of under one (31 Dec). */
    private fun spent(): Long {
        val bean = Class.forName("java.lang.management.ManagementFactory").getMethod("getThreadMXBean").invoke(null)
        return Class.forName("java.lang.management.ThreadMXBean").getMethod("getCurrentThreadCpuTime").invoke(bean) as Long
    }
    @Test fun fourteenThousandSongsAreMixedInAMoment() {
        // (made off the screen's thread once a day, when there is no server to ask; the bound is wide, for a busy test machine)
        val tags = listOf("Rock", "Hip-Hop", "Rap", "Trance", "Pop", "Indie Rock", "Jazz", "")
        val one = oneArtistManyVersions().first()
        val lib = List(14_000) { one.copy(path = "p$it", title = "Song $it", artist = "Artist ${it % 1500}", album = "Album ${it % 3000}", albumArtist = "Artist ${it % 1500}", genre = tags[it % 1500 % tags.size], year = 1980 + it % 40) }
        val plays = lib.filterIndexed { i, _ -> i % 9 == 0 }.associate { it.path to 1 + it.title.length % 5 }
        ForYouMixes.build(lib, plays, emptyList(), emptyList(), 20442)
        val t = spent(); val got = ForYouMixes.build(lib, plays, emptyList(), lib.take(40).map { it.path }, 20443); val ms = (spent() - t) / 1_000_000
        println("14,000 songs mixed in $ms ms"); assertTrue("$ms ms", ms < 3000); assertTrue(got.size >= 10)
    }
    @Test fun thePhoneMakesTheSameMixesAsTheWeb() {
        // the web's test (The_phone_makes_the_same_mixes) has the same library, plays and answer
        val got = ForYouMixes.build(oneArtistManyVersions(), mapOf("a0" to 30, "r1" to 9, "o3-1" to 4, "o6-0" to 2), listOf("o5-0"), listOf("a0", "o3-1"), 20442)
        assertEquals(TWIN, got.map { m -> m.id + ": " + m.tracks.joinToString(" ") { it.path } })
    }
    private val TWIN = listOf(
        "daily0: a3 o0-2 o18-0 o14-0 o10-0 o12-0 o8-1 o14-1 o10-2 o6-1 o19-2 o9-1 o3-0 o13-0 o9-2 o15-2 o11-2 o17-1 o3-1 o5-1 o11-1 o5-0 o7-1 o1-0 o4-1 o2-2 o6-0 a5 o16-2 a2",
        "daily1: o19-0 o17-0 o13-1 o19-1 o6-2 o2-1 o14-2 o0-1 o2-0 o8-2 o4-0 o8-0 o16-1 o7-2 o1-1 o15-1 o3-2 o7-0 o13-2 o17-2 o11-0 o9-0 o15-0 o1-2 o5-2 o12-2 o10-1 a4 o18-2 a0",
        "suggested: o11-2 o3-0 o7-1 o3-2 o5-0 o15-1 o13-2 o9-1 o1-2 o17-1 o19-1 o18-0 o16-1 o14-2 o10-2 o0-2 o2-1 o6-0 o18-2 o4-1 o8-2 o12-0 o7-0 o13-0 o15-2 o11-0 o19-2 a2 o9-2 a3",
        "repeat: a0 o3-1 o6-0",
        "discover: o11-2 o9-0 o5-2 o7-0 o13-1 o19-2 o9-1 o15-0 o3-0 o1-2 o12-1 o10-1 o18-1 o12-2 o10-0 o16-0 o14-2 o6-1 o14-0 o8-1 o0-0 o2-2 o4-0 o2-0 o3-2 o1-1 o17-0 a1 o7-1 a3",
        "genre:house: o13-2 o19-2 o3-0 o11-2 o15-2 o1-1 o15-1 o5-2 o19-1 o5-1 o17-1 o1-0 o17-2 o11-0 o9-2 o13-0 o17-0 o3-2 o7-1 o5-0 o13-1 o15-0 o3-1 o7-0 o11-1 o19-0 o9-0 o7-2 o9-1 o1-2",
        "genre:trance: o16-0 o14-0 o4-2 o12-2 o4-1 o2-1 o0-1 o2-2 o6-0 o8-2 o10-2 o6-2 o4-0 o10-0 o16-1 o0-2 o16-2 o14-2 o18-2 o8-0 o18-1 o14-1 o18-0 o0-0 o6-1 o12-0 o8-1 o12-1 o10-1 o2-0",
        "decade:1990: o8-0 o12-0 o10-0 o6-0 o0-1 o14-0 o4-1 o17-2 o3-1 o5-0 o15-0 o19-1 o11-0 o5-1 o15-1 o11-2 o19-2 o9-0 o7-1 o13-2 o7-0 o17-0 o1-0 o2-1 o6-2 o18-1 o10-2 o12-1 o16-2 o18-2 o16-0 o2-2 o4-0 o0-2 o14-1 o13-1 o9-2 a4 o3-0 a0",
    )
    /** The web's HardLibrary, song for song: versions named without brackets, under the remixer, by two artists; a guest in half the credits; no tag, a rare one. */
    private fun hardLibrary(): List<Track> =
        (0 until 24).map { song("s$it", "Glow $it", if (it % 3 == 0) "Star feat. Guest" else "Star", "Hyperflip", 2004) } +
            (0 until 6).flatMap { listOf(song("e$it", "Glow $it Extended Mix", "Star", "Hyperflip", 2004), song("m$it", "Glow $it (Junior Remix)", "Junior & Star", "", 2005), song("v$it", "Glow $it - Live", "Star", "", 2006)) } +
            (0 until 12).flatMap { n -> (0 until 3).map { k -> song("q$n-$k", "Hush $n $k", "Quiet $n") } } +
            (0 until 14).flatMap { n -> (0 until 3).map { k -> song("t$n-$k", "Pulse $n $k", "Tekno $n", if (n % 2 == 0) "Techno" else "House", 1998 + n) } } +
            listOf(song("x", "Glow 1", "Somebody Else", "Techno", 2001), song("blank", "", "Nameless", "Techno", 2001))
    @Test fun thePhoneMakesTheSameMixesOfAHardLibrary() {
        val near = (0 until 8).map { "quiet $it" }.toSet()
        val got = ForYouMixes.build(hardLibrary(), mapOf("s0" to 12, "e1" to 20, "m2" to 7, "s9" to 3, "t1-0" to 6, "t4-1" to 5, "q3-0" to 2), listOf("s5", "t2-2"), listOf("e1", "s0", "t1-0"), 20446,
            { a, b -> if (a == "star" && b in near) 0.9 else 0.0 }, 0.5)
        assertEquals(HARD_TWIN, got.map { m -> m.id + ": " + m.tracks.joinToString(" ") { it.path } })
        assertEquals("Star and similar", daily(got).subtitle)   // (not "Star feat. Guest")
    }
    private val HARD_TWIN = listOf(
        "daily0: q0-0 q2-2 q3-0 blank t1-0 t0-2 s12 q4-1 q5-0 q1-2 q7-2 m2 s10 q5-1 q6-2 t2-2 t4-1 t13-2 t6-1 t5-0 s9 q6-1 q1-1 q4-0 q0-2 q2-0 q3-2 q9-2 t3-0 q7-0",
        "daily1: t5-2 t3-2 t7-2 t11-2 t10-1 t12-0 t10-0 t8-1 t6-0 t4-0 t0-0 t4-2 t0-1 t8-2 t12-1 t2-0 t1-2 t3-1 t5-1 t7-0 t9-1 t11-1 t13-1 t9-2 t13-0 t1-1 t2-1 x t6-2 s0",
        "daily2: s4 q5-2 t10-2 t7-1 q10-1 q9-0 q10-2 q11-0 q10-0 q8-0 q1-0 q0-1 q11-2 q8-2 q6-0 t12-2 t8-0 t11-0 s6 q7-1 e1 q4-2 q8-1 q9-1 q3-1 q11-1 t9-0 s5 q2-1",
        "suggested: q6-1 t3-2 t7-1 t9-0 t11-2 t6-0 blank x t8-0 t10-1 t4-1 m2 t0-1 t1-2 t5-0 s5 q4-1 q8-1 q3-0 q1-1 q11-0 q2-1 q7-0 q0-0 t13-2 t12-1 t2-2 s9 q5-1 q10-2",
        "repeat: e1 s0 m2 t1-0 t4-1 s9 q3-0",
        "rediscover: t2-2 t4-1 s9 q3-0 m2 s5",
        "discover: t2-1 blank t4-2 t7-2 t9-1 t11-0 t13-2 t1-2 t3-1 x t0-0 t10-0 t6-1 s10 q3-1 q1-0 q0-2 q6-1 q10-1 q4-0 q5-2 q7-2 q11-2 s11 q2-2 q9-2 t5-1 t8-0 t12-1 q8-2",
        "genre:techno: t6-0 t4-1 blank t4-0 x t6-1 t8-2 t6-2 t8-1 t10-1 t12-1 t10-0 t12-2 t10-2 t8-0 t12-0 t4-2 t2-2 t0-1 t2-0 t0-2 t2-1 t0-0",
        "genre:house: t11-2 t9-0 t7-0 t5-0 t3-2 t1-2 t3-1 t1-1 t5-1 t7-2 t5-2 t7-1 t9-1 t11-1 t13-0 t11-0 t13-1 t9-2 t13-2 t3-0 t1-0",
        "decade:2000: t3-2 t5-1 t7-2 t5-0 t9-1 t11-2 t5-2 t4-2 x t2-2 t6-0 t8-2 t10-1 t4-1 t2-0 t4-0 t10-2 t11-1 t9-2 t7-1 t3-0 t7-0 t8-0 t10-0 blank t2-1 t6-2 t3-1 t9-0 t11-0 s5 t6-1 s0 m2 s9 t8-1 s14",
    )
    @Test fun aDailyMixIsFullLengthWideAndHasOneVersionOfASong() {
        val t = daily(ForYouMixes.build(oneArtistManyVersions(), mapOf("a0" to 30, "r1" to 9, "a1" to 12), emptyList(), listOf("a0"), 20442)).tracks
        assertEquals(ForYouMixes.LENGTH, t.size); assertTrue(t.count { it.artist == "Star" } <= ForYouMixes.PER_LEAD); assertEquals(t.size, t.map { it.songKey }.distinct().size)
        for (i in 1 until t.size) assertNotEquals(t[i - 1].artist, t[i].artist)
    }
    @Test fun ofASongsVersionsTheOnePlayedIsTakenElseTheOriginal() {
        fun taken(plays: Map<String, Int>) = ForYouMixes.build(oneArtistManyVersions().reversed(), plays, emptyList(), emptyList(), 20442).filter { it.id != "repeat" }.flatMap { it.tracks }.filter { it.songKey == songKey("Hit A", "Star") }.map { it.path }.distinct()
        assertEquals(listOf("r3"), taken(mapOf("r3" to 8))); assertEquals(listOf("a0"), taken(mapOf("o1-1" to 8)))
    }
    @Test fun noTagOrARareOneIsNoDeadEnd() {
        for (tag in listOf("", "Hyperflip")) assertEquals(ForYouMixes.LENGTH, daily(ForYouMixes.build(oneArtistManyVersions().map { if (it.artist == "Star") it.copy(genre = tag) else it }, mapOf("a0" to 30), emptyList(), emptyList(), 20442)).tracks.size)
    }
    @Test fun theOrderOfTheLibraryChangesNothingAndTheNextDayDoes() {
        fun all(l: List<Track>, day: Long) = ForYouMixes.build(l, mapOf("a0" to 30, "o3-1" to 4), listOf("o5-0"), listOf("a0", "o3-1"), day).flatMap { m -> m.tracks.map { m.id + it.path } }
        val l = oneArtistManyVersions(); assertEquals(all(l, 20442), all(l.reversed(), 20442)); assertNotEquals(all(l, 20442), all(l, 20443))
    }
    @Test fun theServersMixesAreReadKeptAndFoundOnThePhone() {
        val json = """{"mixes":[{"id":"daily0","title":"Daily Mix 1","subtitle":"Star and similar","tracks":[{"path":"a0","title":"Hit A","artist":"Star"},{"path":"a1","title":"Hit B","artist":"Star"},{"path":"a2","title":"Hit C","artist":"Star"},{"path":"x","title":"Gone","artist":"Nobody"}]},{"id":"discover","title":"Discover","subtitle":"","tracks":[{"path":"x","title":"Gone","artist":"Nobody"},{"path":"y","title":"Gone 2","artist":"Nobody"}]}]}"""
        val kept = DayMixes.read(DayMixes.write(DayMixes.Kept(20442, "me", DayMixes.parse(json))))!!
        assertEquals(20442L, kept.day); assertEquals("me", kept.who)
        val by = oneArtistManyVersions().associateBy { it.path }; val m = DayMixes.found(kept.mixes) { by[it.first] }
        assertEquals(listOf("daily0"), m.map { it.id }); assertEquals(listOf("a0", "a1", "a2"), m[0].tracks.map { it.path }); assertNull(DayMixes.read("half a fi"))
    }
}
