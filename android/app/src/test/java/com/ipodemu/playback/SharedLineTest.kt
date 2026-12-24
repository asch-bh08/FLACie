package com.ipodemu.playback

import android.net.Uri
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.HttpDataSource
import okhttp3.OkHttpClient
import okhttp3.Request
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.net.InetAddress
import java.net.ServerSocket
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread

/** A song read over the app's own connections (4i2): the same ranges, errors and ends as Media3's reader, and no new connection for a tap. */
@UnstableApi
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], manifest = Config.NONE)
class SharedLineTest {
    private val song = ByteArray(300_000) { (it * 7).toByte() }
    private val lines = AtomicInteger()
    private val asked = CopyOnWriteArrayList<String>()
    private val server = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))
    private val client = OkHttpClient()
    private fun at(p: String) = "http://127.0.0.1:${server.localPort}$p"

    init {
        thread(isDaemon = true) {
            while (!server.isClosed) {
                val s = try { server.accept() } catch (_: Exception) { break }
                lines.incrementAndGet()
                thread(isDaemon = true) { try { s.use { serve(it) } } catch (_: Exception) { } }
            }
        }
    }

    private fun serve(s: java.net.Socket) {
        val inp = s.getInputStream().bufferedReader(Charsets.ISO_8859_1); val out = s.getOutputStream()
        while (true) {
            val head = generateSequence { inp.readLine() }.takeWhile { it.isNotEmpty() }.toList(); if (head.isEmpty()) return
            asked += head.joinToString("\n")
            val path = head[0].split(' ')[1]
            val from = head.firstOrNull { it.startsWith("Range:", true) }?.let { Regex("bytes=(\\d+)-(\\d*)").find(it) }
            fun send(status: String, body: ByteArray, more: String = "", sized: Boolean = true) {
                out.write("HTTP/1.1 $status\r\n${if (sized) "Content-Length: ${body.size}\r\n" else "Connection: close\r\n"}$more\r\n".toByteArray()); out.write(body); out.flush()
            }
            when {
                path == "/gone" -> send("404 Not Found", "no".toByteArray())
                path == "/unsized" -> { send("200 OK", song, sized = false); return }
                path == "/noranges" || from == null -> send("200 OK", song)
                from.groupValues[1].toInt() >= song.size -> send("416 Range Not Satisfiable", ByteArray(0), "Content-Range: bytes */${song.size}\r\n")
                else -> {
                    val a = from.groupValues[1].toInt(); val b = from.groupValues[2].toIntOrNull() ?: (song.size - 1)
                    send("206 Partial Content", song.copyOfRange(a, b + 1), "Content-Range: bytes $a-$b/${song.size}\r\n")
                }
            }
        }
    }

    @After fun shut() { server.close() }

    private fun all(d: SharedLine): ByteArray {
        val out = java.io.ByteArrayOutputStream(); val b = ByteArray(10_000)
        while (true) { val n = d.read(b, 0, b.size); if (n == C.RESULT_END_OF_INPUT) return out.toByteArray(); out.write(b, 0, n) }
    }

    @Test fun `the whole song, a part of it, and the rest from a place`() {
        val d = SharedLine(client); d.setRequestProperty("Authorization", "key")
        assertEquals(song.size.toLong(), d.open(DataSpec(Uri.parse(at("/song"))))); assertArrayEquals(song, all(d)); d.close()
        assertTrue(asked[0], asked[0].contains("Authorization: key") && asked[0].contains("Accept-Encoding: identity"))
        assertEquals(500L, d.open(DataSpec(Uri.parse(at("/song")), 1_000, 500))); assertArrayEquals(song.copyOfRange(1_000, 1_500), all(d)); d.close()
        assertEquals(song.size - 200_000L, d.open(DataSpec(Uri.parse(at("/song")), 200_000, C.LENGTH_UNSET.toLong()))); assertArrayEquals(song.copyOfRange(200_000, song.size), all(d)); d.close()
    }

    @Test fun `a song uses the connection the app has already`() {
        client.newCall(Request.Builder().url(at("/song")).build()).execute().use { it.body!!.bytes() }
        val d = SharedLine(client.newBuilder().build())
        repeat(3) { d.open(DataSpec(Uri.parse(at("/song")))); all(d); d.close() }
        assertEquals(1, lines.get())
    }

    @Test fun `a server without ranges is read up to the place`() {
        val d = SharedLine(client)
        assertEquals(song.size - 1_234L, d.open(DataSpec(Uri.parse(at("/noranges")), 1_234, C.LENGTH_UNSET.toLong()))); assertArrayEquals(song.copyOfRange(1_234, song.size), all(d)); d.close()
    }

    @Test fun `a conversion without a size is read to its end`() {
        val d = SharedLine(client)
        assertEquals(C.LENGTH_UNSET.toLong(), d.open(DataSpec(Uri.parse(at("/unsized"))))); assertArrayEquals(song, all(d)); d.close()
    }

    @Test fun `asked from its very end there is nothing more, past it is an error`() {
        val d = SharedLine(client)
        assertEquals(0L, d.open(DataSpec(Uri.parse(at("/song")), song.size.toLong(), C.LENGTH_UNSET.toLong()))); assertEquals(C.RESULT_END_OF_INPUT, d.read(ByteArray(9), 0, 9)); d.close()
        try { d.open(DataSpec(Uri.parse(at("/song")), song.size + 5L, C.LENGTH_UNSET.toLong())); fail() } catch (e: HttpDataSource.InvalidResponseCodeException) { assertEquals(416, e.responseCode) }
    }

    @Test fun `a song that is gone says so with its number, and a dead line is the line's fault`() {
        val d = SharedLine(client)
        try { d.open(DataSpec(Uri.parse(at("/gone")))); fail() } catch (e: HttpDataSource.InvalidResponseCodeException) { assertEquals(404, e.responseCode); assertEquals(false, SignalMeter.lineError(e)) }
        d.close(); val was = at("/song"); server.close()
        try { SharedLine(OkHttpClient()).open(DataSpec(Uri.parse(was))); fail() } catch (e: HttpDataSource.HttpDataSourceException) { assertEquals(true, SignalMeter.lineError(e)); assertTrue(e.errorCode in 2000..2999) }
    }

    @Test fun `a skip lets go of a song that has not answered`() {
        val quiet = ServerSocket(0, 5, InetAddress.getByName("127.0.0.1")); val seen = arrayOfNulls<Throwable>(1)
        val t = thread { try { SharedLine(client).open(DataSpec(Uri.parse("http://127.0.0.1:${quiet.localPort}/x"))) } catch (e: Throwable) { seen[0] = e } }
        Thread.sleep(300); t.interrupt(); t.join(3_000)
        assertTrue("${seen[0]}", !t.isAlive && seen[0] is HttpDataSource.HttpDataSourceException); quiet.close()
    }

    @Test fun `what is left to read`() {
        assertEquals(10L, SharedLineMath.toRead(10, 500, 0)); assertEquals(400L, SharedLineMath.toRead(-1, 500, 100)); assertEquals(-1L, SharedLineMath.toRead(-1, -1, 100)); assertEquals(0L, SharedLineMath.toRead(-1, 50, 100))
    }
}
