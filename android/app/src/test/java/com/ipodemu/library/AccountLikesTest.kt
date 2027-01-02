package com.ipodemu.library

import android.os.Looper
import com.ipodemu.App
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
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
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** 4u4: no like ever goes from one account into another on the same phone, and none is lost by changing accounts. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class AccountLikesTest {
    private val app get() = RuntimeEnvironment.getApplication() as App
    private val server = Fake()
    @After fun close() { app.account.stopWatching(); server.hold?.countDown(); server.close() }

    private fun id(n: Int) = n.toString(16).padStart(32, '0')
    private fun song(n: Int) = "${server.url}/Audio/${id(n)}/stream?static=true"
    private fun profile(vararg n: Int) = JSONObject().put("v", 2).put("updated", 1).put("playlists", JSONArray())
        .put("favorites", JSONArray().also { a -> n.forEach { a.put(JSONObject().put("p", song(it)).put("t", "Song $it").put("a", "Artist").put("w", 10L + it)) } }).toString()
    private fun likes() = app.userData.favorites.toList().map { app.userData.meta[it]?.first }.toSet()
    private fun saved(u: String) = JSONObject(server.profiles[u] ?: "{}").optJSONArray("favorites")?.let { a -> List(a.length()) { a.getJSONObject(it).getString("t") } }.orEmpty().toSet()
    /** (until it is [u] who is in: "Synced" alone may still be the account's before) */
    private fun signIn(u: String) { app.account.signInWithPassword(server.url, u, "p"); until { app.prefs.accountUserId == u && (app.account.status == "Synced" || app.account.status.orEmpty().startsWith("Synced,")) } }

    @Test fun aSyncStillUnderWayAtSignOutBringsNothingIntoTheNextAccount() {
        server.profiles["one"] = profile(1); server.profiles["two"] = profile(2)
        val hold = CountDownLatch(1); server.hold = hold
        app.account.signInWithPassword(server.url, "one", "p")
        until { server.holding }
        app.account.signOut()
        server.hold = null; hold.countDown()
        until { !app.account.busy }
        assertEquals(emptySet<String?>(), likes()); assertEquals("", app.prefs.accountUserId)
        signIn("two")
        assertEquals(setOf("Song 2"), likes()); assertEquals(setOf("Song 2"), saved("two")); assertEquals(setOf("Song 1"), saved("one"))
    }

    @Test fun aLikeMadeSignedOutDoesNotGoIntoADifferentAccount() {
        server.profiles["one"] = profile(1); server.profiles["two"] = profile(2)
        signIn("one"); app.account.signOut()
        app.userData.toggleFavorite("/m/nobodys.flac")
        signIn("two")
        assertEquals(setOf("Song 2"), likes()); assertEquals(setOf("Song 2"), saved("two"))
    }

    @Test fun afterARefusedSignInTheNextAccountDoesNotGetTheLikes() {
        server.profiles["one"] = profile(1); server.profiles["two"] = profile(2)
        signIn("one"); assertEquals(setOf("Song 1"), likes())
        app.prefs.dataOwner = ""   // (a phone from before that was kept)
        signIn("two")
        assertEquals(setOf("Song 2"), likes()); assertEquals(setOf("Song 2"), saved("two"))
    }

    @Test fun aSaveStillUnderWayAtSignOutBringsNothingIntoTheNextAccount() {
        server.profiles["one"] = profile(1); server.profiles["two"] = profile(2)
        signIn("one"); until { !app.account.busy }
        // saved on the web meanwhile, so the phone's next save reads it in first
        server.profiles["one"] = profile(1, 3)
        val hold = CountDownLatch(1); server.holding = false; server.hold = hold
        app.userData.toggleFavorite(song(4))
        until { server.holding }
        app.account.signOut()
        server.hold = null; hold.countDown()
        signIn("two")
        assertEquals(setOf("Song 2"), likes()); assertEquals(setOf("Song 2"), saved("two")); assertTrue("Song 1" in saved("one"))
    }

    @Test fun aLikeThatNeverReachedTheAccountComesBackToItAndToNobodyElse() {
        server.profiles["one"] = profile(1); server.profiles["two"] = profile(2)
        signIn("one"); until { !app.account.busy }
        // no signal: a like given and one taken away, then somebody else signs in
        server.down = true
        app.userData.meta[song(5)] = "Song 5" to "Artist"; app.userData.toggleFavorite(song(5)); app.userData.toggleFavorite(song(1))
        app.account.signOut(); server.down = false
        signIn("two")
        assertEquals(setOf("Song 2"), likes()); assertEquals(setOf("Song 2"), saved("two")); assertEquals(setOf("Song 1"), saved("one"))
        app.account.signOut(); signIn("one")
        assertEquals(setOf("Song 5"), likes()); assertEquals(setOf("Song 5"), saved("one"))
        app.account.signOut(); signIn("two")
        assertEquals(setOf("Song 2"), likes()); assertEquals(setOf("Song 2"), saved("two"))
    }

    private fun until(done: () -> Boolean) {
        val end = System.currentTimeMillis() + 30_000
        while (!done() && System.currentTimeMillis() < end) { shadowOf(Looper.getMainLooper()).idle(); Thread.sleep(10) }
        assertTrue("nothing in 30 s; status ${app.account.status}; asked: ${server.asked.takeLast(12)}", done())
    }

    /** One Jellyfin with two people, whose id is their name. */
    private class Fake : AutoCloseable {
        private val socket = ServerSocket(0)
        val url = "http://127.0.0.1:${socket.localPort}"
        val asked = CopyOnWriteArrayList<String>()
        val profiles = ConcurrentHashMap<String, String>()
        val hearts = mapOf<String, MutableSet<String>>("one" to ConcurrentHashMap.newKeySet(), "two" to ConcurrentHashMap.newKeySet())
        /** The account's copy is answered only after this. */
        @Volatile var hold: CountDownLatch? = null
        @Volatile var holding = false
        /** Every answer is a fault, as with no signal. */
        @Volatile var down = false
        init { Thread { while (!socket.isClosed) try { val s = socket.accept(); Thread { try { answer(s) } catch (_: Exception) { } }.start() } catch (_: Exception) { } }.start() }

        private fun item(id: String, u: String) = JSONObject().put("Id", id).put("Type", "Audio").put("Name", "Song ${id.toBigInteger(16)}").put("Artists", JSONArray().put("Artist")).put("AlbumArtist", "Artist")
            .put("UserData", JSONObject().put("IsFavorite", id in hearts[u]!!))

        private fun answer(s: Socket) = s.use {
            val input = s.getInputStream()
            fun line(): String { val b = StringBuilder(); while (true) { val c = input.read(); if (c < 0 || c == '\n'.code) return b.toString().trimEnd('\r'); b.append(c.toChar()) } }
            val first = line(); var length = 0
            while (true) { val h = line(); if (h.isEmpty()) break; if (h.startsWith("content-length:", true)) length = h.substringAfter(':').trim().toInt() }
            val body = ByteArray(length); var got = 0
            while (got < length) { val n = input.read(body, got, length - got); if (n < 0) break; got += n }
            asked += first
            val method = first.substringBefore(' '); val path = first.substringAfter(' ').substringBefore(' '); val text = String(body, Charsets.UTF_8)
            val u = Regex("userId=(\\w+)").find(path)?.groupValues?.get(1) ?: Regex("/Users/(one|two)/").find(path)?.groupValues?.get(1) ?: ""
            var reply = "{}"
            when {
                "AuthenticateByName" in path -> JSONObject(text).getString("Username").let { reply = """{"AccessToken":"t-$it","User":{"Id":"$it","Name":"$it"}}""" }
                path.startsWith("/DisplayPreferences") && method == "GET" -> {
                    val said = profiles[u]
                    hold?.let { holding = true; it.await(20, TimeUnit.SECONDS) }
                    if (said != null) reply = JSONObject().put("CustomPrefs", JSONObject().put("ipodplayer.profile", said)).toString()
                }
                path.startsWith("/DisplayPreferences") -> if (!down) profiles[u] = JSONObject(text).getJSONObject("CustomPrefs").getString("ipodplayer.profile")
                path.startsWith("/UserFavoriteItems/") -> { val id = path.substringAfter("/UserFavoriteItems/").substringBefore('?'); if (method == "DELETE") hearts[u]!! -= id else hearts[u]!! += id }
                "Filters=IsFavorite" in path || "Ids=" in path -> {
                    val ids = if ("Ids=" in path) path.substringAfter("Ids=").substringBefore('&').split(',') else hearts[u]!!.sorted()
                    reply = JSONObject().put("Items", JSONArray().also { a -> ids.forEach { a.put(item(it, u)) } }).put("TotalRecordCount", ids.size).toString()
                }
            }
            val out = reply.toByteArray()
            s.getOutputStream().apply { write("HTTP/1.1 ${if (down) "403 Forbidden" else "200 OK"}\r\nContent-Type: application/json\r\nContent-Length: ${out.size}\r\nConnection: close\r\n\r\n".toByteArray()); write(out); flush() }
        }
        override fun close() = socket.close()
    }
}
