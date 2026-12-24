package com.ipodemu.library

import com.ipodemu.App
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.net.ServerSocket
import kotlin.concurrent.thread

/** 3s4 (24 Dec): the file mover answers 507 when the music disk is full. The phone's own download said the song was not found. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class FullMusicDiskTest {
    private val server = ServerSocket(0)
    private val url = "http://127.0.0.1:${server.localPort}"

    init {
        thread(isDaemon = true) {
            while (!server.isClosed) try {
                server.accept().use { s ->
                    val input = s.getInputStream()
                    val head = StringBuilder()
                    while (!head.endsWith("\r\n\r\n")) { val c = input.read(); if (c < 0) break; head.append(c.toChar()) }
                    var left = Regex("(?i)content-length: (\\d+)").find(head)?.groupValues?.get(1)?.toInt() ?: 0
                    while (left > 0 && input.read() >= 0) left--
                    val body = """{"error":"no space left on the music disk"}"""
                    s.getOutputStream().write("HTTP/1.1 507 Insufficient Storage\r\nContent-Type: application/json\r\nContent-Length: ${body.length}\r\nConnection: close\r\n\r\n$body".toByteArray())
                }
            } catch (_: Exception) { }
        }
    }

    @After fun close() = server.close()

    @Test fun filingAndFetchingSayTheDiskIsFull() {
        assertThrows(FileMoverClient.DiskFull::class.java) { runBlocking { FileMoverClient().move(url, "k", "a", "b") } }
        assertThrows(FileMoverClient.DiskFull::class.java) { runBlocking { FileMoverClient().fetch(url, "k", "https://example.org/a", "b") } }
        assertThrows(FileMoverClient.DiskFull::class.java) { runBlocking { FileMoverClient().ytdl(url, "k", "A", "B", 200, "c") } }
    }

    @Test fun aDownloadEndsSayingSoNotThatTheSongWasNotFound() {
        val prefs = (RuntimeEnvironment.getApplication() as App).prefs
        prefs.fileMoverUrl = url; prefs.fileMoverApiKey = "k"
        prefs.openArchive = false; prefs.openAudius = false; prefs.openJamendo = false; prefs.openYtdl = true
        val told = mutableListOf<DownloadStatus>()
        runBlocking { DownloadCoordinator(prefs).download("Artist", "Song", "Album", 200_000) { told += it } }
        assertEquals(DownloadStage.FAILED, told.last().stage)
        assertEquals("The music disk is full: no new songs until there is room", told.last().message)
    }
}
