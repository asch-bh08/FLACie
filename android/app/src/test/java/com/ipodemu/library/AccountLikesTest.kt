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

/** 4u4 and 4u8 on the phone: no like ever goes from one account into another on the same phone, and without a FLACie Web the phone itself keeps the account's
 *  Jellyfin hearts and its likes the same. */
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
    private fun signIn(u: String) { app.account.signInWithPassword(server.url, u, "p"); until { app.account.status == "Synced" || app.account.status.orEmpty().startsWith("Synced,") } }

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
        assertEquals(setOf(id(2)), server.hearts["two"]!!.toSet()); assertTrue(server.hearts["one"]!!.isEmpty())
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

    @Test fun withoutFlacieWebThePhoneKeepsHeartsAndLikesTheSame() {
        server.profiles["one"] = profile(1); server.hearts["one"]!! += id(3)
        signIn("one")
        assertEquals(setOf("Song 1", "Song 3"), likes()); assertEquals(setOf(id(1), id(3)), server.hearts["one"]!!.toSet())
        assertEquals(setOf("Song 1", "Song 3"), saved("one"))
        // un-liked here: the heart goes; hearted in Jellyfin: liked; un-hearted there: un-liked
        app.userData.toggleFavorite(song(1))
        until { server.hearts["one"]!!.toSet() == setOf(id(3)) && saved("one") == setOf("Song 3") }
        until { !app.account.busy }
        server.hearts["one"]!! += id(4); server.hearts["one"]!! -= id(3)
        app.account.sync(); until { likes() == setOf("Song 4") && saved("one") == setOf("Song 4") }
        // a Jellyfin that shows no heart at all takes nothing
        server.hearts["one"]!!.clear()
        app.account.sync(); val before = server.asked.size; until { server.asked.size > before && !app.account.busy }
        assertEquals(setOf("Song 4"), likes()); assertEquals(setOf("Song 4"), saved("one"))
        assertTrue(server.asked.none { "/Users/two" in it || "userId=two" in it })
    }

    @Test fun withFlacieWebThePhoneLeavesTheHeartsToIt() {
        app.prefs.flacieWebUrl = server.url
        server.profiles["one"] = profile(1); signIn("one")
        assertTrue(server.asked.none { "IsFavorite" in it || "FavoriteItems" in it })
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
                path.startsWith("/DisplayPreferences") -> profiles[u] = JSONObject(text).getJSONObject("CustomPrefs").getString("ipodplayer.profile")
                path.startsWith("/UserFavoriteItems/") -> { val id = path.substringAfter("/UserFavoriteItems/").substringBefore('?'); if (method == "DELETE") hearts[u]!! -= id else hearts[u]!! += id }
                "Filters=IsFavorite" in path || "Ids=" in path -> {
                    val ids = if ("Ids=" in path) path.substringAfter("Ids=").substringBefore('&').split(',') else hearts[u]!!.sorted()
                    reply = JSONObject().put("Items", JSONArray().also { a -> ids.forEach { a.put(item(it, u)) } }).put("TotalRecordCount", ids.size).toString()
                }
            }
            val out = reply.toByteArray()
            s.getOutputStream().apply { write("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: ${out.size}\r\nConnection: close\r\n\r\n".toByteArray()); write(out); flush() }
        }
        override fun close() = socket.close()
    }
}
