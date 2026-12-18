package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * 1y5 gap (18 Dec): a playlist someone else shared with you, or made public, arrived from Jellyfin as if it were yours, and the phone sent
 * Jellyfin its edits, sharing and deletes. Jellyfin (10.9+) says whose a playlist is: GET /Playlists/{id}/Users/{you} answers CanEdit for its
 * owner, and a person it is shared with is in its Shares. Someone else's is played, never changed on the server.
 */
class SomeoneElsesPlaylistTest {
    private val me = "11112222333344445555666677778888"
    private val dashed = "11112222-3333-4444-5555-666677778888"

    @Test fun whoseItIsAsJellyfinSaysIt() {
        // the owner: not in Shares, and its own permission says CanEdit
        assertTrue(PlaylistMerge.ownedByMe(200, """{"OpenAccess":false,"Shares":[{"UserId":"aaaa","CanEdit":false}]}""", 200, """{"UserId":"$dashed","CanEdit":true}""", me))
        // shared with me: I am in its Shares, even when I may edit it
        assertFalse(PlaylistMerge.ownedByMe(200, """{"OpenAccess":false,"Shares":[{"UserId":"$dashed","CanEdit":true}]}""", 200, """{"UserId":"$dashed","CanEdit":true}""", me))
        // someone else's public playlist: no share for me, so Jellyfin says 404
        assertFalse(PlaylistMerge.ownedByMe(200, """{"OpenAccess":true,"Shares":[]}""", 404, "", me))
        // a Jellyfin from before 10.9 can't say: as before, it is treated as mine
        assertTrue(PlaylistMerge.ownedByMe(404, "", 404, "", me))
    }

    private fun server(vararg ids: String) = ids.map { ServerList(it, "Dan's mix", listOf("http://jf/Audio/${"b".repeat(32)}/stream" to ("Song" to "Artist"))) }

    @Test fun someoneElsesIsMarkedAsTheirsAndMineStaysMine() {
        val theirs = "c".repeat(32); val mine = "d".repeat(32)
        val lists = ArrayList<UserPlaylist>()
        PlaylistMerge.fromJellyfin(lists, server(theirs, mine), 1000L, emptySet(), emptySet(), HashMap(), setOf(theirs))
        assertEquals(mapOf(theirs to true, mine to false), lists.associate { it.jfId to it.theirs })
        // a list the profile already held (pushed as if mine before this fix) is marked too
        PlaylistMerge.fromJellyfin(lists, server(theirs, mine), 2000L, emptySet(), emptySet(), HashMap(), setOf(mine))
        assertEquals(mapOf(theirs to false, mine to true), lists.associate { it.jfId to it.theirs })
    }

    @Test fun removingSomeoneElsesOnlyHidesItHere() {
        val dir = kotlin.io.path.createTempDirectory("theirs").toFile()
        val ud = UserData(dir)
        val jf = "e".repeat(32)
        PlaylistMerge.fromJellyfin(ud.playlists, server(jf), 1000L, emptySet(), emptySet(), HashMap(), setOf(jf))
        ud.deletePlaylist("jf$jf")
        assertTrue("no delete is sent to Jellyfin for someone else's playlist", synchronized(ud.deletedPlaylistJf) { ud.deletedPlaylistJf.isEmpty() })
        // and the server's list doesn't bring it back
        PlaylistMerge.fromJellyfin(ud.playlists, server(jf), 2000L, ud.deletedPlaylists, emptySet(), HashMap(), setOf(jf))
        assertTrue(ud.playlists.isEmpty())
        dir.deleteRecursively()
    }

    @Test fun theMirrorNeverWritesToSomeoneElsesPlaylist() {
        val src = File("src/main/java/com/ipodemu/library/AccountSync.kt").readText()
        val mirror = src.substringAfter("private suspend fun mirrorPlaylists()").substringBefore("\n    private ")
        assertTrue("mirrorPlaylists skips theirs", Regex("""if \(pl\.theirs\) continue""").containsMatchIn(mirror))
        assertTrue("the pull asks Jellyfin whose each one is", src.substringAfter("private suspend fun pullJellyfinPlaylists()").substringBefore("\n    private ").contains("ownedByMe("))
    }
}
