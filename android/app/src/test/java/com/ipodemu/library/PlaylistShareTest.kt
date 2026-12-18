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
}
