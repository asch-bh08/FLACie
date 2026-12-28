package com.ipodemu.library.offline

import android.app.Application
import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import com.ipodemu.Prefs
import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import java.io.File
import java.net.InetAddress
import java.net.ServerSocket
import kotlin.concurrent.thread
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowNetworkCapabilities

/** 1h7 (24 Dec): the look at every saved song leaves a good one alone, and a spoilt one keeps playing what it has until its better copy is here. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = Application::class)
class SpoiltCopyTest {
    private val ctx: Context = RuntimeEnvironment.getApplication()
    private val dir = File(ctx.getExternalFilesDir(null), "offline").also { it.mkdirs() }
    private val whole = "fLaC".toByteArray() + ByteArray(60_000) { (it % 251).toByte() }
    private val server = ServerSocket(0, 20, InetAddress.getByName("127.0.0.1"))
    private val base = "http://127.0.0.1:${server.localPort}"
    init {
        thread(isDaemon = true) {
            while (true) try {
                server.accept().use { s ->
                    val r = s.getInputStream().bufferedReader(); while (r.readLine()?.isNotEmpty() == true) { }
                    s.getOutputStream().run { write("HTTP/1.1 200 OK\r\nContent-Type: audio/flac\r\nContent-Length: ${whole.size}\r\nConnection: close\r\n\r\n".toByteArray()); write(whole); flush() }
                }
            } catch (_: Exception) { if (server.isClosed) return@thread }
        }
    }
    // the clock of a test phone stands still just after its start, so "nobody touched the screen for 3 s" never came: each download waited its longest, 20 s, and only
    // passed when a test before it had moved the clock (25 Dec)
    init { com.ipodemu.library.tags.UserActivity.last = -60_000 }
    @After fun close() { server.close(); com.ipodemu.library.tags.UserActivity.last = 0 }

    private fun song(id: String, title: String) = Track("$base/Audio/${id.repeat(32)}/stream?static=true", title, "Untagged Lab", "Quiet Album", "Untagged Lab", "", 1, 0, 180_000, 2011, true, null, 0, 0, TrackSource.JELLYFIN)
    private val said = java.util.Collections.synchronizedSet(LinkedHashSet<String>())
    /** [state]: what is seen on the way, told when it never comes. */
    private fun until(what: String, state: () -> String = { "" }, ok: () -> Boolean) { val t0 = System.nanoTime(); while (!ok()) { state().let { if (said.add(it)) said.add("@${(System.nanoTime() - t0) / 1_000_000} ms") }; check(System.nanoTime() - t0 < 20_000_000_000L) { "never: $what; seen: ${said.joinToString(" | ")}" }; Thread.sleep(20) } }
    private fun prefs() = Prefs(ctx).also { it.offlinePaused = true; it.offlineWifiOnly = false; it.offlineAutoFavorites = true; it.jellyfinUrl = base }
    private fun saved(vararg songs: Pair<Track, ByteArray>) {
        val ix = OfflineIndex()
        for ((t, bytes) in songs) {
            val e = ix.add(t, OfflineReason.FAVORITE, 1L); e.state = OfflineState.DONE; e.ext = "flac"; e.bytes = whole.size.toLong(); e.total = whole.size.toLong()
            File(dir, OfflineMath.fileName(e.key, "flac")).writeBytes(bytes)
        }
        File(ctx.filesDir, "offline.json").writeText(ix.encode())
    }

    @Test fun aSpoiltSongStaysUntilItsSuccessorIsHere() {
        val good = song("a", "Good One"); val short = song("b", "Short One"); val page = song("c", "Error Page")
        val half = whole.copyOf(30_000)
        saved(good to whole, short to half, page to ("<html>" + "x".repeat(9000)).toByteArray())
        val p = prefs(); val m = OfflineManager(ctx, p).also { it.door = ownGate() }
        until("the look") { m.checkedLine.isNotEmpty() }
        assertEquals("Checked 3 songs on this phone: 1 fine, 2 fetched again", m.checkedLine)
        val goodFile = m.localFile(good)!!; val stamp = goodFile.lastModified()
        assertArrayEquals(half, m.localFile(short)!!.readBytes()); assertFalse("it still waits for its copy", m.isDownloaded(short.path))
        assertNull("a saved error page is no song", m.localFile(page))
        // the server is back
        val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        shadowOf(cm).setNetworkCapabilities(cm.activeNetwork, ShadowNetworkCapabilities.newInstance().also { shadowOf(it).addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) })
        p.offlinePaused = false; m.kick()
        until("both fetched", { m.statusLine + " " + m.entries.joinToString { "${it.title}: ${it.state} ${it.bytes}/${it.total} ${it.error ?: ""}" } + " waits: ${m.waitReason()}" }) { m.isDownloaded(short.path) && m.isDownloaded(page.path) }
        assertArrayEquals(whole, m.localFile(short)!!.readBytes()); assertArrayEquals(whole, m.localFile(page)!!.readBytes())
        assertArrayEquals(whole, goodFile.readBytes()); assertEquals("the good one was never written again", stamp, goodFile.lastModified())
        assertTrue(dir.list()!!.none { it.endsWith(".part") }); assertEquals(3, dir.list()!!.size)
    }

    /** The cause of the endless downloading: a liked song the server gave a new number is still the copy kept here. */
    @Test fun aLikedSongWithANewNumberIsNotFetchedAgain() {
        val old = song("a", "Good One"); saved(old to whole)
        val m = OfflineManager(ctx, prefs()).also { it.door = ownGate() }; until("the look") { m.checkedLine.isNotEmpty() }
        val now = song("d", "Good One")
        repeat(2) { m.syncFavorites(listOf(now)); assertEquals(0, m.pendingCount); assertEquals(1, m.doneCount); assertNotNull(m.localFile(now)) }
    }

    /** 25 Dec: the look could be over before the app had set its own fields, and what it found was gone: now and then, so asked many times. */
    @Test fun whatTheLookFoundIsAlwaysThere() {
        saved(song("a", "Good One") to whole); val p = prefs()
        repeat(60) { val m = OfflineManager(ctx, p).also { it.door = ownGate() }; until("the look, start $it") { m.checkedLine.isNotEmpty() } }
    }
}
