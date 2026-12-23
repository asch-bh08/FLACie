package com.ipodemu.library.offline

import com.ipodemu.Prefs
import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.io.File
import java.net.InetAddress
import java.net.ServerSocket
import java.util.concurrent.CountDownLatch
import kotlin.concurrent.thread

/** The downloads as the app runs them, against a small server on this computer: the list, the files and the worker together. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = android.app.Application::class)
class OfflineManagerTest {
    private val ctx = RuntimeEnvironment.getApplication()
    private val dir = File(ctx.getExternalFilesDir(null), "offline")
    private lateinit var prefs: Prefs
    private lateinit var server: ServerSocket
    private val body = ByteArray(400_000) { 7 }
    /** The answer stops half way until this opens. */
    @Volatile private var gate = CountDownLatch(0)
    @Volatile private var asked = 0
    /** Songs the server says are not there. */
    @Volatile private var lost = emptySet<Int>()

    @Before fun up() {
        ctx.getSharedPreferences("ipod", 0).edit().clear().commit()
        prefs = Prefs(ctx); prefs.offlineWifiOnly = false; dir.mkdirs()
        // the made-up phone starts with a network that can do nothing, so every download waited for a connection
        val cm = ctx.getSystemService(android.net.ConnectivityManager::class.java); val can = org.robolectric.shadows.ShadowNetworkCapabilities.newInstance()
        shadowOf(can).addCapability(android.net.NetworkCapabilities.NET_CAPABILITY_INTERNET); shadowOf(cm).setNetworkCapabilities(cm.activeNetwork, can)
        server = ServerSocket(0, 20, InetAddress.getByName("127.0.0.1"))
        thread(isDaemon = true) {
            while (true) { val s = try { server.accept() } catch (_: Exception) { break }
                thread(isDaemon = true) { try { s.use {
                    val head = StringBuilder(); val i = s.getInputStream()
                    while (!head.endsWith("\r\n\r\n")) { val c = i.read(); if (c < 0) return@thread; head.append(c.toChar()) }
                    asked++
                    if (lost.any { id(it) in head }) { s.getOutputStream().write("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".toByteArray()); return@thread }
                    val from = Regex("bytes=(\\d+)-").find(head)?.groupValues?.get(1)?.toInt() ?: 0
                    val o = s.getOutputStream()
                    o.write(("HTTP/1.1 " + (if (from > 0) "206 Partial Content\r\nContent-Range: bytes $from-${body.size - 1}/${body.size}" else "200 OK") + "\r\nContent-Type: audio/flac\r\nContent-Length: ${body.size - from}\r\nConnection: close\r\n\r\n").toByteArray())
                    val half = (body.size - from) / 2
                    o.write(body, from, half); o.flush(); gate.await(); o.write(body, from + half, body.size - from - half); o.flush()
                } } catch (_: Exception) { } }
            }
        }
    }
    @After fun down() { gate.countDown(); server.close() }

    private fun id(n: Int) = n.toString().padStart(32, '0')
    private fun song(n: Int, title: String = "Gold Dust", size: Long = body.size.toLong()) = Track(
        path = "http://127.0.0.1:${server.localPort}/Audio/${id(n)}/stream?static=true", title = title, artist = "DJ Fresh", album = "Al", albumArtist = "DJ Fresh", genre = "",
        trackNo = 1, discNo = 1, durationMs = 200_000, year = 2010, isMusic = true, artKey = null, mtime = 0, size = size, source = TrackSource.JELLYFIN)
    private fun file(n: Int, ext: String = "flac") = File(dir, "${id(n)}.$ext")
    /** A manager that starts with these songs finished on the phone. */
    private fun started(vararg songs: Track, reason: OfflineReason = OfflineReason.MANUAL): OfflineManager {
        val ix = OfflineIndex()
        for (t in songs) { ix.add(t, reason, 1L).apply { state = OfflineState.DONE; bytes = 1000; total = 1000; ext = "mp3" }; File(dir, OfflineMath.keyOf(t.path) + ".mp3").writeBytes(ByteArray(1000) { 9 }) }
        File(ctx.filesDir, "offline.json").writeText(ix.encode())
        return OfflineManager(ctx, prefs)
    }
    private fun until(what: String, ok: () -> Boolean) { val end = System.currentTimeMillis() + 40_000; while (!ok()) { if (System.currentTimeMillis() > end) throw AssertionError("waited for: $what"); Thread.sleep(20) } }

    @Test fun a_new_copy_on_the_server_comes_down_by_itself_and_the_old_one_plays_until_it_has() {
        gate = CountDownLatch(1)
        val m = started(song(1, size = 1000))
        m.lookForUpgrades(listOf(song(2)))
        until("the new copy half way") { file(2, "part").length() >= body.size / 2 }
        assertEquals(file(1, "mp3").path, m.localFile(song(2))?.path)
        assertTrue(File(ctx.filesDir, "offline.json").readText().contains(id(2)))
        gate.countDown()
        until("the swap") { m.localFile(song(2))?.path == file(2).path }
        until("the old file gone") { !file(1, "mp3").exists() }
        assertEquals(1, m.doneCount); assertEquals(0, m.pendingCount)
    }

    @Test fun the_old_file_waits_until_the_player_lets_go_of_it() {
        val m = started(song(1, size = 1000)); var free: ((Set<String>) -> Unit)? = null; var going = emptySet<String>()
        m.letGo = { files, done -> going = files; free = done }
        m.lookForUpgrades(listOf(song(2)))
        until("the player asked") { free != null }
        assertEquals(setOf(file(1, "mp3").path), going); assertTrue(file(1, "mp3").exists())
        free!!(going); until("the old file gone") { !file(1, "mp3").exists() }
    }

    @Test fun stopping_the_new_copy_leaves_the_song_on_the_phone() {
        gate = CountDownLatch(1)
        val m = started(song(1, size = 1000))
        m.lookForUpgrades(listOf(song(2)))
        until("the new copy half way") { file(2, "part").length() > 0 }
        m.remove(m.entries.single { it.replaces != null })
        gate.countDown()
        until("the line empty") { m.pendingCount == 0 }
        Thread.sleep(300)
        assertEquals(file(1, "mp3").path, m.localFile(song(1))?.path); assertFalse(file(2).exists())
    }

    @Test fun removing_the_song_while_its_new_copy_comes_down_removes_it() {
        gate = CountDownLatch(1)
        val m = started(song(1, size = 1000))
        m.lookForUpgrades(listOf(song(2)))
        until("the new copy half way") { file(2, "part").length() > 0 }
        m.remove(song(2).path); gate.countDown()
        until("the files gone") { !file(1, "mp3").exists() && !file(2, "part").exists() }
        Thread.sleep(300)
        assertTrue(m.entries.isEmpty()); assertFalse(file(2).exists())
    }

    @Test fun a_new_copy_the_server_lost_again_leaves_the_song_on_the_phone() {
        lost = setOf(2)
        val m = started(song(1, size = 1000)); m.relocate = { song(3) }
        m.lookForUpgrades(listOf(song(2)))
        until("the newest copy in its place") { m.localFile(song(3))?.path == file(3).path }   // three tries, then the library's copy of it
        assertEquals(listOf(id(3)), m.entries.map { it.key })
    }

    @Test fun a_new_copy_that_is_nowhere_leaves_the_song_on_the_phone() {
        lost = setOf(2)
        val m = started(song(1, size = 1000)); m.relocate = { null }
        m.lookForUpgrades(listOf(song(2)))
        until("three tries") { m.failedCount == 1 }
        assertEquals(file(1, "mp3").path, m.localFile(song(1))?.path); assertEquals(file(1, "mp3").path, m.localFile(song(2))?.path)
    }

    /** The kept playlist still names the song's old address: the next look at it took the new copy off the phone. */
    @Test fun a_look_at_the_kept_playlists_keeps_the_swapped_song() {
        val m = started(song(1, size = 1000), reason = OfflineReason.PLAYLIST); m.setKept("one", true)
        m.lookForUpgrades(listOf(song(2)))
        until("the swap") { m.localFile(song(2))?.path == file(2).path }
        m.syncPlaylists(listOf(listOf(song(1, size = 1000))), emptySet())
        assertEquals(listOf(id(2)), m.entries.map { it.key }); assertTrue(file(2).exists())
    }

    @Test fun pause_stops_the_song_on_its_way_and_resume_carries_on() {
        gate = CountDownLatch(1)
        val m = started()
        m.enqueue(listOf(song(5, "Louder")), OfflineReason.MANUAL)
        until("half way") { file(5, "part").length() > 0 }
        prefs.offlinePaused = true; Thread.sleep(500); gate.countDown()
        until("back in line") { m.entries.single().state == OfflineState.QUEUED }
        assertFalse(file(5).exists())
        Thread.sleep(300)
        prefs.offlinePaused = false; m.kick()
        until("finished") { m.doneCount == 1 }
        assertEquals(body.size.toLong(), file(5).length()); assertTrue(asked >= 2)
    }

    /** "Download new songs added to this playlist" off, with another playlist kept: the next look at the kept ones took this one's songs off the phone. */
    @Test fun switching_new_songs_off_keeps_the_songs() {
        val a = song(1, "A"); val b = song(2, "B")
        val m = started(a, b, reason = OfflineReason.PLAYLIST)
        m.setKept("one", true); m.setKept("two", true)
        m.stopFollowing("one", listOf(a))
        m.syncPlaylists(listOf(listOf(b)), emptySet())
        assertFalse(m.isKept("one")); assertTrue(m.isKept("two"))
        assertNotNull(m.localFile(a)); assertEquals(2, m.doneCount)
    }

    @Test fun remove_all_also_stops_keeping_the_playlists() {
        val m = started(song(1, "A"), song(2, "B"), reason = OfflineReason.PLAYLIST)
        m.setKept("one", true)
        m.removeAll()
        assertTrue(m.keptPlaylists.isEmpty()); assertTrue(m.entries.isEmpty())
        until("the files gone") { dir.list().orEmpty().isEmpty() }
    }
}
