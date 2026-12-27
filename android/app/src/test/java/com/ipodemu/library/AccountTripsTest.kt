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
import java.util.concurrent.atomic.AtomicLong

/** 4q2: what the account costs on mobile data. With nothing changed it is read once and nothing is written; a heart sends the heart, not every playlist. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class AccountTripsTest {
    private val app get() = RuntimeEnvironment.getApplication() as App
    private val server = Fake()
    @After fun close() { app.account.stopWatching(); server.close() }

    private fun synced(what: () -> Unit) {
        val before = app.prefs.accountSyncedAt; server.asked.clear(); server.bytes.set(0); what()
        until { app.prefs.accountSyncedAt > before && !app.account.busy }
        Thread.sleep(700)   // (whatever still comes behind it)
    }
    private fun say(what: String) = println("$what: ${server.asked.size} requests, ${server.bytes.get() / 1024} KB; whole account read ${server.reads()} times, written ${server.writes()}")

    @Test fun aStartWithNothingChangedReadsTheAccountOnceAndWritesNothing() {
        signIn(); synced { app.account.sync() }   // the first one may save what only this phone knows
        val kept = server.profile
        synced { app.account.sync() }; say("start, nothing changed")
        assertEquals("read once", 1, server.reads())
        assertEquals("nothing written: ${server.wrote()}", emptyList<String>(), server.wrote())
        assertEquals(kept, server.profile)
        assertEquals(LISTS, app.userData.playlists.size); assertEquals(LISTS, app.account.lastMirrored)
        assertTrue(app.account.turnedDown.isEmpty()); assertFalse(app.account.cannotShare)
    }

    @Test fun aHeartSendsTheHeartAndLeavesThePlaylistsAlone() {
        signIn(); synced { app.account.sync() }
        synced { app.userData.toggleFavorite("/m/heart.flac") }; say("a heart")
        assertEquals("read once, to merge", 1, server.reads()); assertEquals(1, server.writes())
        assertEquals("no playlist asked for", 0, server.asked.count { "/Playlists/" in it })
        assertTrue("/m/heart.flac" in JSONObject(server.profile).getJSONArray("favorites").toString().replace("\\", ""))
        assertEquals("the record goes back whole", "kept", server.dto.getString("SortBy"))
    }

    @Test fun aPlaylistChangedInJellyfinIsPutRightByTheNextStart() {
        signIn(); synced { app.account.sync() }
        server.songs[id(3)] = listOf(song(3, 0)); server.names[id(4)] = "Renamed there"
        synced { app.account.sync() }; say("start, two playlists differ")
        assertEquals(List(SONGS) { song(3, it) }, server.songs[id(3)]); assertEquals("List 4", server.names[id(4)])
        assertEquals("only those two are written", setOf(id(3), id(4)), server.wrote().filter { "/Playlists/" in it }.map { it.substringAfter("/Playlists/").take(32) }.toSet())
    }

    @Test fun aSaveFromAnotherDeviceStillComesThrough() {
        signIn(); synced { app.account.sync() }
        server.profile = JSONObject(server.profile).apply { put("updated", 9L); getJSONArray("favorites").put(JSONObject("""{"p":"/m/car.flac","t":"Car","a":"B","w":2000}""")) }.toString()
        synced { app.account.sync() }
        assertTrue("/m/car.flac" in app.userData.favorites)
    }

    @Test fun theSameCopyIsToldFromAChangedOne() {
        val a = JSONObject("""{"v":2,"updated":1,"account":{"server":"s","userId":"u","token":"x"},"hidden":["1","2"],"favorites":[{"p":"/a","w":5}],"z":null}""")
        val b = JSONObject("""{"v":1,"updated":7,"account":{"server":"s","userId":"u","token":"y"},"hidden":["2","1"],"z":null}""").put("favorites", JSONArray().put(JSONObject().put("w", 5L).put("p", "/a")))
        assertTrue(AccountCopy.same(a, b))
        assertFalse("another time", AccountCopy.same(a, JSONObject(b.toString()).apply { getJSONArray("favorites").getJSONObject(0).put("w", 6) }))
        assertFalse("something new", AccountCopy.same(a, JSONObject(b.toString()).put("more", 1)))
        assertFalse("another person", AccountCopy.same(a, JSONObject(b.toString()).apply { getJSONObject("account").put("userId", "w") }))
    }

    private fun signIn() {
        for (l in 0 until LISTS) { server.names[id(l)] = "List $l"; server.songs[id(l)] = List(SONGS) { song(l, it) } }
        app.prefs.accountServer = server.url; app.prefs.accountToken = "t"; app.prefs.accountUserId = "one"; app.prefs.flacieWebUrl = server.url
        server.profile = JSONObject().put("v", 2).put("updated", 1).put("favorites", JSONArray().put(JSONObject("""{"p":"/m/a.flac","t":"A","a":"B","w":1000}""")))
            .put("history", JSONArray().also { h -> repeat(300) { h.put(JSONObject().put("p", "/m/h$it.flac").put("t", "Song number $it").put("a", "Somebody").put("w", 1_000_000L - it * 1000)) } })
            .put("settings", JSONObject("""{"a":{"json":"1","at":1}}""")).toString()
    }

    private fun until(done: () -> Boolean) {
        val end = System.currentTimeMillis() + 30_000
        while (!done() && System.currentTimeMillis() < end) { shadowOf(Looper.getMainLooper()).idle(); Thread.sleep(10) }
        assertTrue("nothing in 30 s; asked: ${server.asked.takeLast(12)}; ${app.account.status}", done())
    }

    private companion object {
        const val LISTS = 8; const val SONGS = 20
        fun id(l: Int) = "%032x".format(0xa000 + l)
        fun song(l: Int, i: Int) = "%032x".format(0xb0000 + l * 100 + i)
    }

    /** Jellyfin and FLACie Web in one, with playlists of its own; every request and every byte of a body counted. */
    private class Fake : AutoCloseable {
        private val socket = ServerSocket(0)
        val url = "http://127.0.0.1:${socket.localPort}"
        val asked = CopyOnWriteArrayList<String>(); val bytes = AtomicLong()
        val names = ConcurrentHashMap<String, String>(); val songs = ConcurrentHashMap<String, List<String>>()
        @Volatile var profile = ""
        @Volatile var dto = JSONObject().put("Id", "x").put("SortBy", "kept")
        fun reads() = asked.count { it.startsWith("GET /DisplayPreferences") }
        fun writes() = asked.count { it.startsWith("POST /DisplayPreferences") }
        fun wrote() = asked.filter { !it.startsWith("GET") }
        init { Thread { while (!socket.isClosed) try { val s = socket.accept(); Thread { try { answer(s) } catch (_: Exception) { } }.start() } catch (_: Exception) { } }.start() }

        private fun answer(s: Socket) = s.use {
            val input = s.getInputStream()
            fun line(): String { val b = StringBuilder(); while (true) { val c = input.read(); if (c < 0 || c == '\n'.code) return b.toString().trimEnd('\r'); b.append(c.toChar()) } }
            val first = line(); var length = 0
            while (true) { val h = line(); if (h.isEmpty()) break; if (h.startsWith("content-length:", true)) length = h.substringAfter(':').trim().toInt() }
            val body = ByteArray(length); var got = 0
            while (got < length) { val n = input.read(body, got, length - got); if (n < 0) break; got += n }
            val method = first.substringBefore(' '); val path = first.substringAfter(' ').substringBefore(' '); val said = String(body, Charsets.UTF_8)
            val counts = "/DisplayPreferences" in path || "/Playlists" in path || "Items?" in path || "/api/account/changed" in path
            if (counts) asked += "$method $path"
            val list = Regex("/Playlists/([0-9a-f]{32})").find(path)?.groupValues?.get(1)
            fun query(k: String) = path.substringAfter("$k=", "").substringBefore('&').split(',').filter { it.isNotEmpty() }
            var reply = "{}"
            when {
                path.startsWith("/DisplayPreferences") && method == "GET" -> reply = JSONObject(dto.toString()).put("CustomPrefs", JSONObject().put("ipodplayer.profile", profile)).toString()
                path.startsWith("/DisplayPreferences") -> { dto = JSONObject(said); profile = dto.getJSONObject("CustomPrefs").getString("ipodplayer.profile") }
                "IncludeItemTypes=Playlist" in path -> reply = JSONObject().put("Items", JSONArray().also { a -> names.toSortedMap().forEach { (k, v) -> a.put(JSONObject().put("Id", k).put("Name", v).put("MediaType", "Audio")) } }).toString()
                list != null && "/Items" in path -> {
                    val now = songs[list].orEmpty()
                    if (method == "DELETE") songs[list] = now.filterIndexed { i, _ -> "e$i" !in query("entryIds") }
                    else if (method == "POST") songs[list] = now + query("ids")
                    else reply = JSONObject().put("Items", JSONArray().also { a -> now.forEachIndexed { i, x -> a.put(JSONObject().put("Id", x).put("PlaylistItemId", "e$i").put("Type", "Audio").put("Name", "Song $x").put("AlbumArtist", "Somebody")) } }).toString()
                }
                list != null && "/Users/" in path -> reply = """{"UserId":"one","CanEdit":true}"""
                list != null && method == "POST" -> names[list] = JSONObject(said).getString("Name")
                list != null -> reply = """{"OpenAccess":true,"Shares":[]}"""
                "/api/account/wait" in path -> { Thread.sleep(300); reply = """{"rev":"1"}""" }
                "/api/invites" in path -> Thread.sleep(500)
            }
            val out = reply.toByteArray(); if (counts) bytes.addAndGet((out.size + length).toLong())
            s.getOutputStream().apply { write("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: ${out.size}\r\nConnection: close\r\n\r\n".toByteArray()); write(out); flush() }
        }
        override fun close() = socket.close()
    }
}
