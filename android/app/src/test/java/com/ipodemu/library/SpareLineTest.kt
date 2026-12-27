package com.ipodemu.library

import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okio.Buffer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.util.concurrent.TimeUnit

/** A connection stands open for the next song (4q1): a tap makes none of its own, and one is enough. */
class SpareLineTest {
    private val app = OkHttpClient.Builder().callTimeout(90, TimeUnit.SECONDS).build()
    private fun waitFor(what: String, ok: () -> Boolean) { val until = System.nanoTime() + 5_000_000_000; while (!ok()) { check(System.nanoTime() < until) { what }; Thread.sleep(10) } }

    @Test fun `the next song finds a connection open`() {
        val s = MockWebServer().apply { repeat(6) { enqueue(MockResponse().setBody(Buffer().write(ByteArray(if (it % 2 == 0) 20 else 4_000_000)))) }; start() }
        val songs = JellyfinNet.streamsOver(app); var now = 1_000_000L
        try {
            fun spare() { now += 1000; JellyfinNet.spare(s.url("/jf").toString(), songs, now, want = 1); waitFor("no spare connection came") { songs.connectionPool.idleConnectionCount() == 1 }; assertEquals("/jf/System/Ping", s.takeRequest(5, TimeUnit.SECONDS)!!.path) }
            repeat(2) { n ->
                spare(); now += 1000; JellyfinNet.spare(s.url("/jf").toString(), songs, now, want = 1)
                assertNull("one stands open: no other is made", s.takeRequest(200, TimeUnit.MILLISECONDS))
                songs.newCall(Request.Builder().url(s.url("/song$n")).build()).also { c -> val song = c.execute(); song.body!!.source().readByte(); val r = s.takeRequest(5, TimeUnit.SECONDS)!!
                    assertEquals("/song$n", r.path); assertEquals("the song's ask is the second on a connection that was open", 1, r.sequenceNumber); c.cancel(); song.close() }
                waitFor("the cut off song's connection stayed") { songs.connectionPool.connectionCount() == 0 }
            }
        } finally { s.shutdown() }
    }

    @Test fun `no address and an odd one do nothing`() { val songs = JellyfinNet.streamsOver(app); JellyfinNet.spare("", songs, 5_000_000); JellyfinNet.spare("not an address", songs, 6_000_000); assertEquals(0, songs.connectionPool.connectionCount()) }

    @Test fun `a song has its own connection and no time limit`() { val songs = JellyfinNet.streamsOver(app); assertEquals(listOf(Protocol.HTTP_1_1), songs.protocols); assertEquals(0, songs.callTimeoutMillis); assertEquals(90_000, app.callTimeoutMillis) }
}
