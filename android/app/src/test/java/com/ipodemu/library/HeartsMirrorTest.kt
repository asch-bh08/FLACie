package com.ipodemu.library

import android.os.Looper
import com.ipodemu.App
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.net.ServerSocket
import java.net.Socket
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList

/** The phone's likes and a made-up Jellyfin's hearts (4u8). */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class HeartsMirrorTest {
    private val app get() = RuntimeEnvironment.getApplication() as App
    private val server = Fake()
    // (the test phone's clock stands still, so the screen was "just touched" for ever and the background questions about hearts waited for a quiet moment: see SpoiltCopyTest)
    init { com.ipodemu.library.tags.UserActivity.last = -60_000 }
    @After fun close() { app.account.stopWatching(); app.account.signOut(); server.close(); com.ipodemu.library.tags.UserActivity.last = 0 }

    private fun song(n: Int) = Track("${server.url}/Audio/${id(n)}/stream?static=true", "Song ${server.files[n] ?: n}", "Artist", "Album", "Artist", "", n, 1, 200_000, 2020, true, null, 0, 0, TrackSource.JELLYFIN)
    private fun likes() = JSONObject(server.profile).getJSONArray("favorites").let { a -> List(a.length()) { a.getJSONObject(it).getString("t") }.toSet() }
    private fun told(n: Int, on: Boolean) = app.account.onServerMessage("UserDataChanged", JSONObject().put("UserDataList", JSONArray().put(JSONObject().put("ItemId", id(n)).put("IsFavorite", on))))
    private fun met() = JSONObject(server.profile).optJSONObject("hearts")?.optJSONObject("on")?.length() ?: -1

    private fun start(likes: List<Int>, hearts: List<Int>, clean: Boolean = true) {
        hearts.forEach { server.hearts[id(it)] = true }
        server.profile = JSONObject().put("v", 2).put("updated", 5).put("favorites", JSONArray(likes.map { JSONObject().put("p", "/m/$it").put("t", "Song $it").put("a", "Artist").put("w", 100 + it) })).also { if (clean) it.put("likesClean", 1) }.toString()
        app.library.fitShow(server.files.keys.sorted().map { song(it) })
        app.account.signInWithPassword(server.url, "u", "p")
    }

    @Test fun joinedOnceThenEachSideFollowsTheOther() {
        start(listOf(1, 2), listOf(2, 3))
        until { met() == 3 }
        assertEquals(setOf(id(1), id(2), id(3)), server.hearts.keys.toSet()); assertEquals(setOf("Song 1", "Song 2", "Song 3"), likes())
        assertTrue(java.io.File(app.filesDir, "likes-before-one.json").exists())
        // a like and an un-like here
        app.userData.toggleFavorite(song(4)); app.userData.toggleFavorite(song(1))
        until { server.hearts.keys.toSet() == setOf(id(2), id(3), id(4)) && met() == 3 }
        // a heart and an un-heart there
        server.hearts[id(5)] = true; server.hearts.remove(id(2)); told(5, true)
        until { likes() == setOf("Song 3", "Song 4", "Song 5") }
        assertTrue(app.userData.isFavorite(song(5))); assertFalse(app.userData.isFavorite(song(2)))
    }

    @Test fun aSwappedOrMissingSongKeepsItsLikeAndItsPlace() {
        val order = { JSONObject(server.profile).getJSONArray("favorites").let { a -> List(a.length()) { a.getJSONObject(it) }.sortedByDescending { o -> o.optLong("w") }.map { o -> o.getString("t") } } }
        val all = listOf("Song 4", "Song 3", "Song 2", "Song 1")
        start(listOf(1, 2, 3, 4), listOf(1, 2, 3, 4)); until { met() == 4 }; assertEquals(all, order())
        // song 2 is swapped for a better file, which is a new song to Jellyfin; the file of song 3 is gone
        server.files.remove(2); server.files[12] = 2; server.files.remove(3); server.hearts.remove(id(2)); server.hearts.remove(id(3))
        app.library.fitShow(server.files.keys.sorted().map { song(it) }); told(2, false)
        until { server.hearts.containsKey(id(12)) }; pause()
        assertEquals(all, order()); assertEquals(setOf(id(1), id(4), id(12)), server.hearts.keys.toSet()); assertTrue(app.userData.isFavorite(song(12)))
        // song 3 comes back as another file: liked as before, in its old place, and its heart with it
        server.files[13] = 3; app.library.fitShow(server.files.keys.sorted().map { song(it) }); app.account.onServerMessage("SocketOpen", null)
        until { server.hearts.containsKey(id(13)) }; pause()
        assertEquals(all, order()); assertTrue(app.userData.isFavorite(song(13)))
    }

    @Test fun aBadAnswerTakesNothingAway() {
        start(listOf(1, 2, 3), listOf(1, 2, 3)); until { met() == 3 }
        for (bad in listOf("empty", "odd", "part", "fails")) {
            server.answer = bad; server.hearts.remove(id(1)); val asks = server.asksForHearts(); told(1, false)
            until { server.asksForHearts() > asks }; pause()
            assertEquals(bad, setOf("Song 1", "Song 2", "Song 3"), likes()); assertEquals(bad, 3, met()); assertTrue(bad, server.wrote.isEmpty())
        }
        server.answer = "whole"; told(1, false); until { likes() == setOf("Song 2", "Song 3") }
    }

    @Test fun copiedLikesStayOutOfJellyfinUntilTheCleanUp() {
        start(listOf(1, 2), listOf(2), clean = false); until { met() == 1 }; pause()
        assertEquals(setOf(id(2)), server.hearts.keys.toSet()); assertEquals(setOf("Song 1", "Song 2"), likes())
    }

    private fun pause() { val end = System.currentTimeMillis() + 800; while (System.currentTimeMillis() < end) { shadowOf(Looper.getMainLooper()).idle(); Thread.sleep(10) } }
    /** Signing in connects the server, which starts its list of songs anew: put in before that, the songs were gone again when it came later, and no heart was ever asked for (1 Jan). */
    private fun songs() { if (app.library.jellyfinTracks.isEmpty()) app.library.fitShow(server.files.keys.sorted().map { song(it) }) }
    private fun until(done: () -> Boolean) {
        val end = System.currentTimeMillis() + 30_000
        while (!done() && System.currentTimeMillis() < end) { shadowOf(Looper.getMainLooper()).idle(); songs(); Thread.sleep(10) }
        assertTrue("nothing in 30 s; hearts ${server.hearts.keys.map { it.takeLast(1) }}, asked: ${server.asked.takeLast(12).map { it.take(140) }}", done())
    }

    private class Fake : AutoCloseable {
        private val socket = ServerSocket(0)
        val url = "http://127.0.0.1:${socket.localPort}"
        val asked = CopyOnWriteArrayList<String>(); val wrote = CopyOnWriteArrayList<String>(); val hearts = ConcurrentHashMap<String, Boolean>()
        /** The files in the library: number and the song it is. */
        val files = ConcurrentHashMap((1..6).associateWith { it })
        @Volatile var profile = "{}"; @Volatile var answer = "whole"
        fun asksForHearts() = asked.count { "Filters=IsFavorite" in it }
        init { Thread { while (!socket.isClosed) try { val s = socket.accept(); Thread { try { answer(s) } catch (_: Exception) { } }.start() } catch (_: Exception) { } }.start() }

        private fun item(id: String) = JSONObject().put("Id", id).put("Name", "Song ${id.trimStart('0').toInt().let { files[it] ?: it }}").put("AlbumArtist", "Artist").put("UserData", JSONObject().put("IsFavorite", hearts.containsKey(id)).put("PlayCount", 0).put("Played", false))
        private fun list(l: List<String>, total: Int = l.size) = JSONObject().put("Items", JSONArray(l.map { item(it) })).put("TotalRecordCount", total).toString()

        private fun answer(s: Socket) = s.use {
            val input = s.getInputStream()
            fun line(): String { val b = StringBuilder(); while (true) { val c = input.read(); if (c < 0 || c == '\n'.code) return b.toString().trimEnd('\r'); b.append(c.toChar()) } }
            val first = line(); var length = 0
            while (true) { val h = line(); if (h.isEmpty()) break; if (h.startsWith("content-length:", true)) length = h.substringAfter(':').trim().toInt() }
            val body = ByteArray(length); var got = 0
            while (got < length) { val n = input.read(body, got, length - got); if (n < 0) break; got += n }
            asked += first
            val method = first.substringBefore(' '); val path = java.net.URLDecoder.decode(first.substringAfter(' ').substringBefore(' '), "UTF-8")
            var reply = "{}"; var code = "200 OK"
            when {
                "AuthenticateByName" in path -> reply = """{"AccessToken":"t","User":{"Id":"one","Name":"u"}}"""
                path.startsWith("/DisplayPreferences") && method == "GET" -> reply = JSONObject().put("CustomPrefs", JSONObject().put("ipodplayer.profile", profile)).toString()
                path.startsWith("/DisplayPreferences") -> profile = JSONObject(String(body, Charsets.UTF_8)).getJSONObject("CustomPrefs").getString("ipodplayer.profile")
                "/UserFavoriteItems/" in path -> { val id = path.substringAfter("/UserFavoriteItems/").substringBefore('?'); wrote += "$method $id"; if (method == "POST") hearts[id] = true else hearts.remove(id) }
                "Filters=IsFavorite" in path -> { val on = hearts.keys.sorted()
                    when (answer) { "empty" -> reply = list(emptyList()); "odd" -> reply = "{}"; "part" -> reply = if ("StartIndex=0" in path) list(on.take(1), on.size + 1) else list(emptyList(), on.size + 1); "fails" -> code = "403 Forbidden"; else -> reply = list(on) } }
                "Ids=" in path -> reply = list(path.substringAfter("Ids=").substringBefore('&').split(',').filter { it.trimStart('0').toInt().let(files::containsKey) })
            }
            val out = reply.toByteArray()
            s.getOutputStream().apply { write("HTTP/1.1 $code\r\nContent-Type: application/json\r\nContent-Length: ${out.size}\r\nConnection: close\r\n\r\n".toByteArray()); write(out); flush() }
        }
        override fun close() = socket.close()
    }
    companion object { private fun id(n: Int) = n.toString().padStart(32, '0') }
}
