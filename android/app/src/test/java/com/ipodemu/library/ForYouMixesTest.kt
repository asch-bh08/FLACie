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
