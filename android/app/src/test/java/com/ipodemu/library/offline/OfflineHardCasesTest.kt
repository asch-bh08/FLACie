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
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowNetworkCapabilities

/** 3s4 and 1h7 (25 Dec), the phone's downloads against a server that is slow, breaks off, says no, or a phone that is full. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = Application::class)
class OfflineHardCasesTest {
    private val ctx: Context = RuntimeEnvironment.getApplication()
    private val dir = File(ctx.getExternalFilesDir(null), "offline").also { it.mkdirs() }
    private val whole = "fLaC".toByteArray() + ByteArray(60_000) { (it % 251).toByte() }
    private val half = whole.copyOf(30_000)

    private enum class Says { SONG, HALF_THEN_GONE, ERROR, NOT_FOUND, PART, NOTHING }
    /** What the server answers, by the request line. */
    @Volatile private var says: (String) -> Says = { Says.SONG }
    private val asked = java.util.Collections.synchronizedList(ArrayList<String>())
    private val atOnce = java.util.concurrent.atomic.AtomicInteger()
    @Volatile private var mostAtOnce = 0
    private val server = ServerSocket(0, 20, InetAddress.getByName("127.0.0.1"))
    private val base = "http://127.0.0.1:${server.localPort}"

    init {
        thread(isDaemon = true) {
            while (true) try {
                val s = server.accept()
                thread(isDaemon = true) { try { s.use { answer(it) } } catch (_: Exception) { } }
            } catch (_: Exception) { if (server.isClosed) return@thread }
        }
        com.ipodemu.library.tags.UserActivity.last = -60_000   // (the test phone's clock stands still: see SpoiltCopyTest)
    }

    private fun answer(s: java.net.Socket) {
        val r = s.getInputStream().bufferedReader()
        val line = r.readLine() ?: return
        while (r.readLine()?.isNotEmpty() == true) { }
        asked.add(line)
        mostAtOnce = maxOf(mostAtOnce, atOnce.incrementAndGet())
        val what = says(line)
        Thread.sleep(100)   // a slow server: two downloads at once would be seen here
        atOnce.decrementAndGet()
        val out = s.getOutputStream()
        fun head(status: String, length: Int, more: String = "") = out.write("HTTP/1.1 $status\r\nContent-Type: audio/flac\r\nContent-Length: $length\r\n${more}Connection: close\r\n\r\n".toByteArray())
        when (what) {
            Says.SONG -> { head("200 OK", whole.size); out.write(whole) }
            Says.HALF_THEN_GONE -> { head("200 OK", whole.size); out.write(half) }
            Says.PART -> { head("206 Partial Content", whole.size, "Content-Range: bytes 0-${whole.size - 1}/${whole.size}\r\n"); out.write(whole) }
            Says.ERROR -> head("500 Server Error", 0)
            Says.NOT_FOUND -> head("404 Not Found", 0)
            Says.NOTHING -> head("200 OK", 0)
        }
        out.flush()
    }

    private var manager: OfflineManager? = null
    private val prefs = Prefs(ctx).also { it.offlinePaused = true; it.offlineWifiOnly = false; it.offlineAutoFavorites = true; it.jellyfinUrl = base; it.accountUserId = ""; it.offlineKbps = 0 }
    @After fun close() { prefs.offlinePaused = true; manager?.removeAll(); server.close(); com.ipodemu.library.tags.UserActivity.last = 0 }

    private fun song(id: String, title: String = "Good One", size: Long = 0, file: String = "") = Track("$base/Audio/${id.repeat(32)}/stream?static=true", title, "Untagged Lab", "Quiet Album", "Untagged Lab", "", 1, 0, 180_000, 2011, true, null, 0, size, TrackSource.JELLYFIN, filePath = file)

    /** Songs already in the list, their files as given. */
    private fun saved(vararg songs: Pair<Track, ByteArray?>, state: OfflineState = OfflineState.DONE) {
        val ix = OfflineIndex()
        for ((t, bytes) in songs) {
            val e = ix.add(t, OfflineReason.FAVORITE, 1L); e.state = state
            if (bytes != null) { e.ext = "flac"; e.bytes = whole.size.toLong(); e.total = whole.size.toLong(); File(dir, OfflineMath.fileName(e.key, "flac")).writeBytes(bytes) }
        }
        File(ctx.filesDir, "offline.json").writeText(ix.encode())
    }

    // its own gate (28 Dec): the program has one, and what tests before this still asked for closed it (nothing was fetched here for 90 s) or counted in it (13 failures for 3)
    private val gate = ownGate()
    private fun start(): OfflineManager {
        val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        shadowOf(cm).setNetworkCapabilities(cm.activeNetwork, ShadowNetworkCapabilities.newInstance().also { shadowOf(it).addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) })
        return OfflineManager(ctx, prefs).also { it.door = gate; manager = it }
    }

    private fun until(what: String, ok: () -> Boolean) {
        val t0 = System.nanoTime()
        while (!ok()) { check(System.nanoTime() - t0 < 90_000_000_000L) { "never: $what; asked ${asked.size}: ${asked.takeLast(3)}; ${manager?.entries?.joinToString { "${it.title.take(20)}: ${it.state} ${it.error ?: ""}" }}" }; Thread.sleep(20) }
    }
    private fun files() = dir.list()!!.sorted()
    private fun name(id: String) = "${id.repeat(32)}.flac"

    // ---- once, one at a time, nothing left behind --------------------------------------------------------------------------------

    @Test fun songsAskedForTwiceComeOnceOneAtATimeAndLeaveNothingBehind() {
        val m = start()
        val songs = listOf(song("a", "One"), song("b", "Two"), song("c", "Three"))
        assertEquals(3, m.enqueue(songs, OfflineReason.MANUAL)); assertEquals(0, m.enqueue(songs, OfflineReason.MANUAL))
        prefs.offlinePaused = false; m.kick(); m.kick()
        until("three saved") { m.doneCount == 3 }
        assertEquals(3, asked.size); assertEquals("one at a time", 1, mostAtOnce)
        assertEquals(listOf(name("a"), name("b"), name("c")), files())
        m.enqueue(songs, OfflineReason.MANUAL); Thread.sleep(500)
        assertEquals("what is here is not fetched again", 3, asked.size)
        songs.forEach { m.remove(it.path) }
        assertEquals(emptyList<String>(), files())
    }

    // a bigger copy found by the favourites' look comes down by itself, once, and the old file goes
    @Test fun theBiggerCopyComesOnceAndReplacesTheOld() {
        saved(song("a") to whole)
        prefs.offlinePaused = false
        val m = start(); until("the look") { m.checkedLine.isNotEmpty() }
        val bigger = song("d", size = 900_000)
        m.syncFavorites(listOf(bigger))
        until("the new copy") { m.isDownloaded(bigger.path) && files() == listOf(name("d")) }
        m.syncFavorites(listOf(bigger)); Thread.sleep(500)
        assertEquals(1, asked.size); assertEquals(1, m.doneCount); assertEquals(0, m.pendingCount)
    }

    @Test fun takingASongOffTakesTheBiggerCopyOnItsWayToo() {
        saved(song("a") to whole)
        val m = start(); until("the look") { m.checkedLine.isNotEmpty() }
        val bigger = song("d", size = 900_000)
        m.syncFavorites(listOf(bigger)); assertEquals(1, m.pendingCount)
        m.remove(bigger.path)
        assertEquals(0, m.pendingCount); assertEquals(0, m.doneCount); assertEquals(emptyList<String>(), files())
    }

    // ---- never half a file, never without one ------------------------------------------------------------------------------------

    @Test fun aDownloadThatBreaksOffNeverBecomesASong() {
        says = { Says.HALF_THEN_GONE }
        val m = start(); val t = song("a")
        m.enqueue(listOf(t), OfflineReason.MANUAL); prefs.offlinePaused = false; m.kick()
        until("given up") { m.entry(t.path)?.state == OfflineState.FAILED }
        assertNull(m.localFile(t)); assertFalse(files().contains(name("a")))
        m.remove(t.path); assertEquals(emptyList<String>(), files())
    }

    // a conversion that fails on the server answers 200 and sends nothing: an empty file stood in the list as a saved song (26 Dec)
    @Test fun anEmptyAnswerNeverBecomesASong() {
        says = { Says.NOTHING }
        val m = start(); val t = song("a")
        m.enqueue(listOf(t), OfflineReason.MANUAL); prefs.offlinePaused = false; m.kick()
        until("given up") { m.entry(t.path)?.state == OfflineState.FAILED }
        assertNull(m.localFile(t)); assertFalse(files().contains(name("a")))
        m.remove(t.path); assertEquals(emptyList<String>(), files())
    }

    @Test fun aServerErrorLeavesTheKeptCopyAsItWas() {
        says = { Says.ERROR }
        val t = song("a", "A very long name ".repeat(40)); saved(t to half)
        val m = start(); until("the look") { m.checkedLine.isNotEmpty() }
        prefs.offlinePaused = false; m.kick()
        until("given up") { m.entry(t.path)?.state == OfflineState.FAILED }
        assertArrayEquals(half, m.localFile(t)!!.readBytes()); assertEquals(listOf(name("a")), files())
    }

    // the server lost the song and has it under a new number: the copy that still plays goes over to the new one
    @Test fun aKeptCopyFollowsTheSongToItsNewNumber() {
        val old = song("a"); val now = song("d")
        says = { if (it.contains(old.path.substringAfter("/Audio/").substringBefore('/'))) Says.NOT_FOUND else Says.ERROR }
        saved(old to half)
        val m = start(); until("the look") { m.checkedLine.isNotEmpty() }
        m.relocate = { now }
        prefs.offlinePaused = false; m.kick()
        until("the new one given up too") { m.entry(now.path)?.state == OfflineState.FAILED }
        assertEquals("only the server's own errors count against it, not the songs it no longer has", 3L, gate.stats().failures)
        assertArrayEquals(half, m.localFile(now)!!.readBytes()); assertEquals(listOf(name("d")), files())
    }

    // ---- what the phone cannot play ----------------------------------------------------------------------------------------------

    @Test fun aKindThePhoneCannotReadIsAskedForConverted() {
        prefs.accountUserId = "someone"
        val m = start()
        m.enqueue(listOf(song("a", "Old Kind", file = "/music/Old Kind.WMA"), song("b", "Plain", file = "/music/Plain.flac")), OfflineReason.MANUAL, want = 0)
        prefs.offlinePaused = false; m.kick()
        until("both") { m.doneCount == 2 }
        assertTrue(asked[0], asked[0].contains("AudioCodec=opus") && asked[0].contains("AudioBitRate=320000"))
        assertTrue(asked[1], asked[1].contains("stream?static=true"))
        assertEquals(320, m.entry(song("a").path)!!.kbps); assertEquals(0, m.entry(song("b").path)!!.kbps)
    }

    @Test fun theKindSurvivesTheSavedList() {
        val ix = OfflineIndex(); ix.add(song("a", file = "/m/x.ape"), OfflineReason.MANUAL, 1L)
        assertEquals("ape", OfflineIndex.decode(ix.encode()).entries.single().kind)
        assertEquals(64, OfflineQuality.forPhone(64, 0, 180_000, true)); assertEquals(128, OfflineQuality.forPhone(128, 1_000_000, 180_000, true))
        assertEquals(0, OfflineQuality.forPhone(128, 1_000_000, 180_000, false))
    }

    // ---- a full phone ------------------------------------------------------------------------------------------------------------

    @Test fun aFullPhoneLeavesNoHalfSongAndSaysSo() {
        val full = File("/dev/full"); assumeTrue("needs a disk that is always full (Linux)", full.exists())
        says = { Says.PART }   // carried on from byte 0, so the part file is written into as it stands
        val t = song("a"); saved(t to null, state = OfflineState.QUEUED)
        val m = start()
        java.nio.file.Files.createSymbolicLink(File(dir, "${"a".repeat(32)}.part").toPath(), full.toPath())
        prefs.offlinePaused = false; m.kick()
        until("told") { m.waitReason() == OfflineMath.PHONE_FULL && files().isEmpty() }
        assertEquals(OfflineState.QUEUED, m.entry(t.path)!!.state); assertNull(m.entry(t.path)!!.error)
        assertEquals("asked once", 1, asked.size)
    }
}

/** A gate to the server for one test alone. */
internal fun ownGate() = com.ipodemu.library.JellyfinGate(transport = { throw java.io.IOException("downloads connect themselves") },
    scope = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.SupervisorJob() + kotlinx.coroutines.Dispatchers.IO))
