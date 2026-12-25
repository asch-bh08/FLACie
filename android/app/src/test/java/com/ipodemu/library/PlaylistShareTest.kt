package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** Playlists per person (owner, 17 Dec, 1y5/2d1): ones from before are public, new ones private; Make public and the people kept over a restart. */
class PlaylistShareTest {
    @Test fun old_ones_public_new_ones_private_and_sharing_is_kept() {
        val dir = kotlin.io.path.createTempDirectory("ud").toFile()
        File(dir, "userdata.json").writeText(
            """{"fav":[],"favat":{},"favgone":[],"ratings":[],"recent":[],"recentat":{},"dl":[],"plays":{},""" +
                """"lists":[{"id":"u1","n":"old","p":[],"m":1,"jf":""}],"meta":{},"deleted":[],"deljf":[]}"""
        )
        val ud = UserData(dir)
        assertTrue(ud.playlists.single().pub)
        val made = ud.createPlaylist("new")
        assertFalse(made.pub)
        ud.share(made.id, "dad", true); ud.share(made.id, "sam", true); ud.share(made.id, "dad", true); ud.share(made.id, "sam", false)
        ud.setPublic(made.id, true)
        Thread.sleep(600)   // the file is written on a thread of its own
        val again = UserData(dir).playlists.first { it.id == made.id }
        assertTrue(again.pub)
        assertEquals(listOf("dad"), again.with)
    }

    // 25 Dec (2d1): beside a FLACie Web that carries the playlists to Jellyfin itself

    private fun song(i: Int) = "http://jf.test/Audio/${i.toString().padStart(32, '0')}/stream" to ("Song $i" to "Artist")

    @Test fun one_made_in_Jellyfin_keeps_who_may_see_it() {
        val lists = mutableListOf<UserPlaylist>()
        val server = listOf(ServerList("a", "Mine alone", listOf(song(1))), ServerList("b", "With dad", listOf(song(2))), ServerList("c", "Everyone's", listOf(song(3))), ServerList("d", "Old Jellyfin", emptyList()))
        val said = mapOf("a" to """{"OpenAccess":false,"Shares":[]}""", "b" to """{"OpenAccess":false,"Shares":[{"UserId":"dad","CanEdit":false}]}""", "c" to """{"OpenAccess":true,"Shares":[]}""")
        PlaylistMerge.fromJellyfin(lists, server, 5, emptySet(), emptySet(), mutableMapOf(), sharing = said.mapValues { PlaylistMerge.sharingOf(200, it.value)!! })
        assertEquals(listOf(false, false, true, true), lists.map { it.pub })
        assertEquals(listOf(emptyList(), listOf("dad"), emptyList<String>(), emptyList()), lists.map { it.with })
        assertEquals(null, PlaylistMerge.sharingOf(404, ""))
    }

    @Test fun the_copy_the_web_just_made_is_not_a_second_playlist() {
        val own = UserPlaylist("trip", "Trip", mutableListOf(song(1).first), 9, "x", pub = false)
        val lists = mutableListOf(own, UserPlaylist("jfx", "Trip", mutableListOf(song(1).first), 5, "x"), UserPlaylist("jfy", "Other", mutableListOf(), 5, "y"))
        PlaylistMerge.fromJellyfin(lists, listOf(ServerList("x", "Trip", listOf(song(1))), ServerList("y", "Other", emptyList())), 5, emptySet(), emptySet(), mutableMapOf())
        assertEquals(listOf("trip", "jfy"), lists.map { it.id })
    }

    @Test fun the_account_is_sent_with_the_ids_just_given() {
        val profile = org.json.JSONObject("""{"playlists":[{"id":"new","jf":null},{"id":"known","jf":"k"},{"id":"none","jf":null}]}""")
        PlaylistMerge.withNewIds(profile, mapOf("new" to "x", "known" to "other", "none" to null))
        val out = profile.getJSONArray("playlists")
        assertEquals("x", out.getJSONObject(0).getString("jf")); assertEquals("k", out.getJSONObject(1).getString("jf")); assertTrue(out.getJSONObject(2).isNull("jf"))
    }

    @Test fun whoMayChangeItInJellyfinKeepsThat() {
        val j = """{"Shares":[{"UserId":"AB-1","CanEdit":true},{"UserId":"cd2","CanEdit":false}]}"""
        assertEquals(setOf("ab1"), PlaylistMerge.editorsOf(200, j))
        assertEquals(emptySet<String>(), PlaylistMerge.editorsOf(404, ""))
    }

    @Test fun anEmptyPlaylistReachesJellyfinOnlyOnceItIsSharedAndTheSongsAreRead() {
        assertEquals(true, PlaylistMerge.makesCopy(2, false, false, 0))
        assertEquals(true, PlaylistMerge.makesCopy(0, true, false, 1)); assertEquals(true, PlaylistMerge.makesCopy(0, true, true, 0))
        assertEquals(false, PlaylistMerge.makesCopy(0, true, false, 0)); assertEquals(false, PlaylistMerge.makesCopy(0, false, true, 1))
    }

    @Test fun aPlaylistEmptiedOrRenamedHereSinceTheLastSyncKeepsThat() {
        val lists = arrayListOf(UserPlaylist("u1", "New name", arrayListOf(), 2000L, "j1"))
        val server = listOf(Triple("j1", "Old name", listOf("p" to ("S" to "A"))))
        PlaylistMerge.fromJellyfin(lists, server, 1000L, emptySet(), emptySet(), HashMap()); assertEquals("New name", lists[0].name); assertEquals(0, lists[0].paths.size)
        PlaylistMerge.fromJellyfin(lists, server, 3000L, emptySet(), emptySet(), HashMap()); assertEquals("Old name", lists[0].name)
    }

    /** FLACie Web made the copy a moment ago: taken up, not made a second time. Not one of somebody else, nor another playlist of the same name. */
    @Test fun aCopyTheWebMadeIsTakenUp() {
        val own = """{"CanEdit":true}"""; fun list(vararg ids: String, shares: String = "") = """{"OpenAccess":false,"Shares":[$shares],"ItemIds":[${ids.joinToString(",") { "\"$it\"" }}]}"""
        assertEquals(true, PlaylistMerge.isCopyOf(listOf("a1", "b2"), 200, list("A1", "b2"), 200, own, "me"))
        assertEquals(true, PlaylistMerge.isCopyOf(listOf("a1"), 200, list(), 200, own, "me"))
        assertEquals(false, PlaylistMerge.isCopyOf(listOf("a1"), 200, list("a1", "c3"), 200, own, "me"))
        assertEquals(false, PlaylistMerge.isCopyOf(listOf("a1"), 200, list("a1", shares = """{"UserId":"me","CanEdit":true}"""), 200, own, "me"))
        assertEquals(false, PlaylistMerge.isCopyOf(listOf("a1"), 200, list("a1"), 404, "", "me"))
        assertEquals(false, PlaylistMerge.isCopyOf(listOf("a1"), 404, "", 404, "", "me"))
    }

    /** The web's fresh copy, read before this phone knew its id: not listed as another playlist (its id was taken then, and a second copy was made, 25 Dec). One with other songs is another one. */
    @Test fun theWebsFreshCopyIsNotListedBesideThePlaylist() {
        fun song(i: Int) = "http://jf/Audio/${"a".repeat(31)}$i/stream?static=true"
        fun fold(vararg songs: Int): List<UserPlaylist> {
            val lists = arrayListOf(UserPlaylist("u1", "Trip", arrayListOf(song(1), "smb://nas/two.flac"), 2000L, null))
            val meta = hashMapOf("smb://nas/two.flac" to ("Two" to "A")); val names = mapOf(1 to "One", 2 to "Two", 3 to "Three")
            PlaylistMerge.fromJellyfin(lists, listOf(Triple("pl2", "Trip", songs.map { song(it) to (names.getValue(it) to "A") })), 1000L, emptySet(), emptySet(), meta); return lists
        }
        assertEquals(listOf("u1"), fold(1).map { it.id }); assertEquals(listOf("u1"), fold(1, 2).map { it.id }); assertEquals(null, fold(1)[0].jfId)
        assertEquals(listOf("u1", "jfpl2"), fold(1, 3).map { it.id })
    }

    @Test fun ofTwoCopiesTheOlderOneStays() {
        val a = "2026-12-25T08:00:00.12Z"; val b = "2026-12-25T08:00:00.1200001Z"
        assertEquals(true, PlaylistMerge.madeBefore(a, "x", b, "y")); assertEquals(false, PlaylistMerge.madeBefore(b, "y", a, "x"))
        assertEquals(true, PlaylistMerge.madeBefore(a, "A-1", a, "a2")); assertEquals(false, PlaylistMerge.madeBefore(a, "a2", a, "A-1"))
        assertEquals(true, PlaylistMerge.madeBefore("2026-12-25T08:00:00Z", "x", a, "y"))
        assertEquals(false, PlaylistMerge.madeBefore("", "x", a, "y")); assertEquals(false, PlaylistMerge.madeBefore(a, "x", "", "y"))
    }

    @Test fun songsTheOthersDoNotGetAreSaid() {
        assertEquals(null, PlaylistMerge.missingWords(0, 5))
        assertEquals("1 song is not on Jellyfin, so other people don't get it.", PlaylistMerge.missingWords(1, 5))
        assertEquals("These songs are not on Jellyfin, so other people don't get them.", PlaylistMerge.missingWords(5, 5))
    }
}
