package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Test

/** Favourites between devices, by the web's rule (FavoriteSync.cs): per song the latest of favouriting and removing wins. */
class FavoriteSyncTest {
    private fun f(t: String, w: Long, p: String = "/m/$t") = FavoriteSync.Fav(p, t, "Artist", w)
    private fun titles(l: List<FavoriteSync.Fav>) = l.map { it.t }.sorted()

    @Test fun both_sides_kept() = assertEquals(listOf("One", "Two"), titles(FavoriteSync.merge(listOf(f("One", 10)), emptyList(), listOf(f("Two", 20)), emptyList()).first))

    @Test fun the_newest_like_first_and_one_without_a_time_last() {
        // those of one moment, and those without a time, by title and artist: the same on the phone and the web however each keeps its list (FavoriteSyncTests.cs has the same songs)
        val names = mapOf("1" to ("None B" to "x"), "2" to ("none a" to "x"), "3" to ("Old" to "x"), "4" to ("New" to "x"), "5" to ("Mid" to "b"), "6" to ("mid" to "A"))
        val at = mapOf("3" to 1L, "4" to 3L, "5" to 2L, "6" to 2L); val want = listOf("4", "6", "5", "3", "2", "1")
        assertEquals(want, FavoriteSync.newestFirst(listOf("1", "2", "3", "4", "5", "6"), at, names))
        assertEquals(want, FavoriteSync.newestFirst(listOf("6", "5", "4", "3", "2", "1"), at, names))
    }

    @Test fun undo_after_clear_keeps_the_order_the_page_had() {
        val ud = UserData(java.nio.file.Files.createTempDirectory("likes").toFile())
        ud.mergeRemote(listOf(f("None", 0), f("Old", 1), f("New", 3), f("Mid", 2)), emptyList(), emptyList(), emptyList())
        val was = ud.favouritesNewestFirst(); assertEquals(listOf("/m/New", "/m/Mid", "/m/Old", "/m/None"), was)
        ud.restoreFavorites(ud.clearFavorites())
        assertEquals(was, ud.favouritesNewestFirst())
    }

    @Test fun a_later_removal_elsewhere_removes_it() {
        val (favs, gone) = FavoriteSync.merge(listOf(f("One", 10), f("Two", 10)), emptyList(), emptyList(), listOf(f("One", 50)))
        assertEquals(listOf("Two"), titles(favs)); assertEquals(listOf("One"), titles(gone))
    }

    @Test fun favourited_again_after_the_removal_stays() =
        assertEquals(listOf("One"), titles(FavoriteSync.merge(listOf(f("One", 90)), emptyList(), emptyList(), listOf(f("One", 50))).first))

    @Test fun the_same_song_under_another_path_is_one() =
        assertEquals(1, FavoriteSync.merge(listOf(f("One", 10)), emptyList(), listOf(f("One", 5, "jf:abc")), emptyList()).first.size)

    @Test fun two_likes_of_one_moment_keep_their_order() {
        val ud = UserData(java.nio.file.Files.createTempDirectory("likes").toFile())
        val songs = listOf("/m/c", "/m/a", "/m/b"); songs.forEach { ud.toggleFavorite(it) }
        assertEquals(songs.reversed(), ud.favouritesNewestFirst())
    }
}
