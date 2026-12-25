package com.ipodemu.library

import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** What the phone sends to make a share (/api/share): song or playlist, its name, and each song's path, title and artist, in order. */
class ShareLinksTest {
    private fun t(title: String) = Track(path = "p/$title", title = title, artist = "Artist", album = "Al", albumArtist = "Artist", genre = "", trackNo = 0, discNo = 0,
        durationMs = 0, year = 0, isMusic = true, artKey = null, mtime = 0, size = 0, source = TrackSource.JELLYFIN)

    @Test fun the_request_carries_the_songs_in_order() {
        val o = JSONObject(ShareLinks.body("playlist", "Road trip", listOf(t("One"), t("Two"))))
        assertEquals("playlist", o.getString("kind")); assertEquals("Road trip", o.getString("name"))
        val e = o.getJSONArray("entries")
        assertEquals(2, e.length())
        assertEquals("Two", e.getJSONObject(1).getString("t")); assertEquals("Artist", e.getJSONObject(1).getString("a")); assertEquals("p/Two", e.getJSONObject(1).getString("p"))
    }

    /** 3e8: a press on Share waits for the server's link, so a slow one is said on screen meanwhile, and a quick one says nothing. */
    @Test fun a_slow_link_is_said_while_it_is_waited_for() = runBlocking {
        val said = CountDownLatch(1); var times = 0
        // the work ends only once the words were said: it cannot pass by being quick
        val got = ShareLinks.saidWhenSlow(20, { times++; said.countDown() }) { said.await(10, TimeUnit.SECONDS) }
        assertTrue("said before the link came", got); assertEquals(1, times)
    }

    @Test fun a_quick_link_says_nothing() = runBlocking {
        var times = 0
        assertEquals("link", ShareLinks.saidWhenSlow(60_000, { times++ }) { "link" })
        assertEquals(0, times)
    }
}
