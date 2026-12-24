package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

/** One playlist changed on two devices (3s4, 24 Dec): the web's PlaylistTwoDevicesTests, on the phone. */
class PlaylistSyncTest {
    @get:Rule val tmp = TemporaryFolder()
    private fun song(n: String, from: String = "phone") = PlaylistSync.Song("/$from/$n", n, "Artist")
    private fun list(m: Long, vararg songs: String, name: String = "Gym", pub: Boolean = true, from: String = "phone") = PlaylistSync.Copy(name, m, pub, emptyList(), songs.map { song(it, from) })
    private fun PlaylistSync.Copy?.titles() = this!!.songs.map { it.t }

    @Test fun songs_added_on_both_sides_are_both_kept() {
        val was = PlaylistSync.was(list(1, "One", "Two"))
        assertEquals(listOf("One", "Two", "Web", "Phone"), PlaylistSync.merge(list(5, "One", "Two", "Phone"), list(9, "One", "Two", "Web", from = "web"), was).titles())
        val here = PlaylistSync.merge(list(9, "One", "Two", "Phone"), list(5, "One", "Two", "Web", from = "web"), was)
        assertEquals(listOf("One", "Two", "Phone", "Web"), here.titles()); assertEquals(10L, here!!.m)
    }

    @Test fun a_song_taken_out_on_either_side_stays_out() {
        val was = PlaylistSync.was(list(1, "One", "Two", "Three"))
        assertEquals(listOf("Three"), PlaylistSync.merge(list(5, "Two", "Three"), list(9, "One", "Three", from = "web"), was).titles())
    }

    @Test fun changed_on_one_side_only_the_newer_one_counts() {
        val was = PlaylistSync.was(list(1, "One"))
        assertNull(PlaylistSync.merge(list(5, "One", "Two"), list(1, "One"), was))
        assertEquals(listOf("Two"), PlaylistSync.merge(list(1, "One"), list(5, "Two"), was).titles())
        assertEquals(listOf("Two"), PlaylistSync.merge(list(3, "One"), list(5, "Two"), null).titles())
        assertNull(PlaylistSync.merge(list(5, "One"), list(5, "Two"), was))
    }

    @Test fun a_name_given_there_and_a_playlist_made_private_here_both_stay() {
        val out = PlaylistSync.merge(list(9, "One", pub = false), list(5, "One", name = "Running"), PlaylistSync.was(list(1, "One")))!!
        assertEquals("Running", out.name); assertEquals(false, out.pub)
    }

    @Test fun what_the_account_held_is_still_known_after_the_app_was_closed() {
        val f = java.io.File(tmp.root, "held.json"); PlaylistSync.Held(f).set(listOf("gym" to list(1, "One", "Two")))
        val again = PlaylistSync.Held(f).get("gym")
        assertEquals(listOf("One", "Two", "Web", "Phone"), PlaylistSync.merge(list(5, "One", "Two", "Phone"), list(9, "One", "Two", "Web"), again).titles())
        f.writeText("{half"); assertNull(PlaylistSync.Held(f).get("gym"))
    }

    @Test fun the_phones_own_playlist_takes_both_sides_songs() {
        val ud = UserData(tmp.root); val base = AccountSync.RemotePlaylist("gym", "Gym", 1, null, listOf(Triple("/a", "One", "Artist")))
        ud.mergeRemote(emptyList(), emptyList(), listOf(base), emptyList()); ud.held.set(listOf("gym" to base.copy()))
        ud.playlists.single().let { it.paths.add("/phone"); it.mtime = 5 }; ud.meta["/phone"] = "Phone" to "Artist"
        ud.mergeRemote(emptyList(), emptyList(), listOf(AccountSync.RemotePlaylist("gym", "Gym", 9, null, listOf(Triple("/a", "One", "Artist"), Triple("/web", "Web", "Artist")))), emptyList())
        assertEquals(listOf("/a", "/web", "/phone"), ud.playlists.single().paths.toList()); assertTrue(ud.playlists.single().mtime > 9)
    }
}
