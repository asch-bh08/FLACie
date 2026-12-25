package com.ipodemu.library

import android.os.Looper
import com.ipodemu.App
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
import java.util.concurrent.CopyOnWriteArrayList

/** 3s4 (25 Dec): the account changed on another device while this phone was not looking, and signing out and in again without a restart. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class AccountTwoDevicesTest {
    private val app get() = RuntimeEnvironment.getApplication() as App
    private val server = Fake()
    @After fun close() { app.account.stopWatching(); server.close() }

    @Test fun aHeartHereDoesNotWriteOverWhatTheWebSavedMeanwhile() {
        server.profile = """{"v":2,"updated":1,"settings":{"a":{"json":"1","at":1}},"favorites":[{"p":"/m/web.flac","t":"Web","a":"Artist","w":1000}],
            "playlists":[{"id":"w1","n":"From the web","m":5,"jf":null,"pub":false,"with":[],"tracks":[{"p":"/m/x.flac","t":"X","a":"Artist"}]}]}"""
        app.prefs.accountServer = server.url; app.prefs.accountToken = "t"; app.prefs.accountUserId = "one"
        app.userData.toggleFavorite("/m/phone.flac")
        until { server.saved != null }
        val sent = JSONObject(server.saved!!)
        val favs = sent.getJSONArray("favorites").let { a -> List(a.length()) { a.getJSONObject(it).getString("p") } }
        assertEquals(setOf("/m/web.flac", "/m/phone.flac"), favs.toSet())
        assertEquals("From the web", sent.getJSONArray("playlists").getJSONObject(0).getString("n"))
        assertTrue("what only the web knows goes back as it is now", sent.has("settings"))
    }

    @Test fun signedOutAndInAgainTheWebsChangesAreHeardWithoutARestart() {
        app.prefs.flacieWebUrl = server.url
        app.account.startWatching()   // the app is on the screen, nobody signed in yet
        app.account.signInWithPassword(server.url, "u", "p")
        until { server.lines() > 0 }
        app.account.signOut()
        Thread.sleep(700)   // (a request already on its way arrives)
        val before = server.lines()
        app.account.signInWithPassword(server.url, "u", "p")
        until { server.lines() > before }
        app.account.signOut()
    }

    private fun until(done: () -> Boolean) {
        val end = System.currentTimeMillis() + 30_000
        while (!done() && System.currentTimeMillis() < end) { shadowOf(Looper.getMainLooper()).idle(); Thread.sleep(10) }
        assertTrue("nothing in 30 s; asked: ${server.asked.takeLast(12)}", done())
    }

    /** Jellyfin and FLACie Web in one, as far as the account goes. */
    private class Fake : AutoCloseable {
        private val socket = ServerSocket(0)
        val url = "http://127.0.0.1:${socket.localPort}"
        val asked = CopyOnWriteArrayList<String>()
        @Volatile var profile = ""
        @Volatile var saved: String? = null
        fun lines() = asked.count { "/api/account/wait" in it }
        init { Thread { while (!socket.isClosed) try { val s = socket.accept(); Thread { try { answer(s) } catch (_: Exception) { } }.start() } catch (_: Exception) { } }.start() }

        private fun answer(s: Socket) = s.use {
            val input = s.getInputStream()
            fun line(): String { val b = StringBuilder(); while (true) { val c = input.read(); if (c < 0 || c == '\n'.code) return b.toString().trimEnd('\r'); b.append(c.toChar()) } }
            val first = line(); var length = 0
            while (true) { val h = line(); if (h.isEmpty()) break; if (h.startsWith("content-length:", true)) length = h.substringAfter(':').trim().toInt() }
            val body = ByteArray(length); var got = 0
            while (got < length) { val n = input.read(body, got, length - got); if (n < 0) break; got += n }
            asked += first
            val method = first.substringBefore(' '); val path = first.substringAfter(' ').substringBefore(' ')
            var reply = "{}"
            when {
                "AuthenticateByName" in path -> reply = """{"AccessToken":"t","User":{"Id":"one","Name":"u"}}"""
                path.startsWith("/DisplayPreferences") && method == "GET" -> if (profile.isNotEmpty()) reply = JSONObject().put("CustomPrefs", JSONObject().put("ipodplayer.profile", profile)).toString()
                path.startsWith("/DisplayPreferences") -> { profile = JSONObject(String(body, Charsets.UTF_8)).getJSONObject("CustomPrefs").getString("ipodplayer.profile"); saved = profile }
                "/api/account/wait" in path -> { Thread.sleep(300); reply = """{"rev":"1"}""" }
                "/api/invites" in path -> Thread.sleep(500)
            }
            val out = reply.toByteArray()
            s.getOutputStream().apply { write("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: ${out.size}\r\nConnection: close\r\n\r\n".toByteArray()); write(out); flush() }
        }
        override fun close() = socket.close()
    }
}
