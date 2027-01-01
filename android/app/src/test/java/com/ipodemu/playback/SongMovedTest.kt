package com.ipodemu.playback

import android.os.Looper
import com.ipodemu.App
import com.ipodemu.library.FlacieWebClient
import com.ipodemu.library.LibraryFixes
import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.io.File
import java.time.Duration
import java.util.concurrent.CopyOnWriteArrayList

/** The phone's part of 4x1, 4w7 and 4w9, against a stand-in for Jellyfin and FLACie Web. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class SongMovedTest {
    private val app get() = RuntimeEnvironment.getApplication() as App
    private val old = "a".repeat(32)
    private val new = "b".repeat(32)
    private val asked = CopyOnWriteArrayList<String>()
    private val downloads = CopyOnWriteArrayList<String>()   // what FLACie Web was asked to fetch
    private val server = MockWebServer().apply {
        dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val p = request.path.orEmpty(); asked += p
                return when {
                    p == "/api/download" -> { downloads += request.body.readUtf8(); MockResponse().setBody("""{"id":"j1"}""") }
                    p.startsWith("/api/download/") -> MockResponse().setBody("""{"stage":"requested","message":"Waiting its turn"}""")
                    "SearchTerm=" in p -> MockResponse().setBody("""{"Items":[{"Id":"$new","Name":"Paper Boats","Artists":["Mira Vale"],"Album":"Harbour","RunTimeTicks":2000000000}]}""")
                    p.startsWith("/api/library/fixes") -> MockResponse().setBody("""{"fixes":[{"id":"$old","album":"Lanterns","albumArtist":"Mira Vale"}],"hidden":[]}""")
                    // the new file is there and still coming: refused too, the player goes back to the old one, and the look every 100 ms could miss the moment between
                    p.startsWith("/Audio/$new/stream") -> MockResponse().setSocketPolicy(okhttp3.mockwebserver.SocketPolicy.NO_RESPONSE)
                    else -> MockResponse().setResponseCode(404)   // the old address too: the file was swapped
                }
            }
        }
        start()
    }
    private val base get() = server.url("/").toString().trimEnd('/')
    private fun song() = Track("$base/Audio/$old/stream?static=true", "Paper Boats", "Mira Vale", "Harbour", "Mira Vale", "Pop", 1, 1, 200_000, 2020, true, null, 0, 0, TrackSource.JELLYFIN)
    private fun signIn() {
        app.prefs.accountServer = base; app.prefs.accountToken = "t"; app.prefs.accountUserId = "u"
        app.prefs.jellyfinUrl = base; app.prefs.jellyfinApiKey = "t"; app.prefs.flacieWebUrl = base
    }
    private fun waitFor(what: () -> String, ok: () -> Boolean) {
        val until = System.nanoTime() + 30_000_000_000
        while (!ok()) { check(System.nanoTime() < until) { what() }; shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(100)); Thread.sleep(10) }
    }

    @After fun close() { app.player.clearQueue(); LibraryFixes.parse("""{"fixes":[],"hidden":[]}"""); server.shutdown() }

    @Test fun aPressedSongThatWasSwappedPlaysByItsNewId() {
        signIn(); val l = listOf(song()); app.library.fitShow(l)
        app.player.play(l, 0, null, "Pop", "pl")
        waitFor({ "still on the old address; asked: $asked" }) { app.player.current?.path == "$base/Audio/$new/stream?static=true" }
        assertTrue("the old address was tried first", asked.any { old in it })
    }

    @Test fun theAlbumTheServerMovedASongToIsShownHere() {
        signIn(); app.library.fitShow(listOf(song()))
        val file = File(app.filesDir, "library-fixes-test.json")
        LibraryFixes.refresh(FlacieWebClient(app.prefs), file); app.library.fixesCame()
        waitFor({ "still ${app.library.songs().map { it.album }}" }) { app.library.songs().map { it.album } == listOf("Lanterns") }
    }

    @Test fun aPressedSongOfAnAlbumBeingFetchedIsToldToFlacieWebToGoFirst() {
        signIn()
        for (title in listOf("One", "Two", "Three")) app.library.requestDownload("Mira Vale", title, "Harbour", list = true)
        waitFor({ "album's songs asked: $downloads" }) { downloads.size == 3 }
        assertTrue("they wait their turn: $downloads", downloads.all { "\"list\":true" in it })
        app.library.requestDownload("Mira Vale", "Three", "")   // pressed
        waitFor({ "the press was not told: $downloads" }) { downloads.size == 4 }
        assertTrue(downloads[3], "\"title\":\"Three\"" in downloads[3] && "\"list\"" !in downloads[3])
        app.library.requestDownload("Mira Vale", "Three", "")   // pressed again: the server knows already
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(500)); Thread.sleep(500)
        assertEquals(4, downloads.size)
    }

    @Test fun aPressIsKeptForFlacieWebWithItsSteps() {
        Diag.clear()
        app.player.tapClock.touched(1_000); app.player.tapClock.asked("tap", 1_050); app.player.tapClock.step(TapClock.Step.SOUND, 1_300)
        val kept = Diag.take()!!.second.filter { it.getString("kind") == "tap" }.map { it.getString("text") }
        assertEquals(listOf("tap: app asks 50, speaker 300 ms, from the phone"), kept)
    }
}
