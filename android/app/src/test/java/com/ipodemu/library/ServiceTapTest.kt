package com.ipodemu.library

import android.net.Uri
import android.os.Looper
import androidx.media3.common.C
import androidx.media3.datasource.DataSpec
import com.ipodemu.App
import com.ipodemu.playback.MultiServerDataSource
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import okio.Buffer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.util.concurrent.CopyOnWriteArrayList

/** 4r7, 27 Dec: what a tap on a song that comes from a service waits for, in the real app against a FLACie Web that writes down what it is asked. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class ServiceTapTest {
    private val app = RuntimeEnvironment.getApplication() as App
    private val asked = CopyOnWriteArrayList<RecordedRequest>()
    private val web = MockWebServer().apply {
        dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                asked += request; val p = request.path.orEmpty()
                return when {
                    p.startsWith("/api/stream/link?") -> MockResponse().setBody("""{"source":"youtube","format":"AAC","bitrate":131,"durationSec":216}""")
                    p.startsWith("/api/stream?") -> MockResponse().setBody(Buffer().write(ByteArray(4_000_000)))
                    p == "/healthz" -> MockResponse().setBody("ok")
                    else -> MockResponse().setResponseCode(404)
                }
            }
        }
        start()
    }
    private fun links() = asked.count { it.path!!.startsWith("/api/stream/link?") }
    private fun waitFor(what: String, ok: () -> Boolean) { val until = System.nanoTime() + 10_000_000_000; while (!ok()) { check(System.nanoTime() < until) { what }; shadowOf(Looper.getMainLooper()).idle(); Thread.sleep(10) } }

    @Before fun signedIn() {
        app.prefs.accountServer = web.url("/jf").toString(); app.prefs.accountToken = "t"; app.prefs.accountUserId = "u"
        app.prefs.flacieWebUrl = web.url("/").toString().trimEnd('/')
    }
    @After fun close() { app.library.streamStop(); web.shutdown() }

    @Test fun aSongFoundWhileItsRowWasOnTheScreenPlaysWithoutAskingAgain() {
        val row = Library.StreamRow("Sia", "Chandelier Ready", 216_000)
        app.library.streamRows("catalog", listOf(row)); app.library.streamSeen(listOf(row.key))
        waitFor("its link was not asked for") { links() == 1 }; Thread.sleep(300)
        var plays: Track? = null
        app.library.downloadAndStream(row.artist, row.title, "Album", row.durationMs, null) { plays = it }
        assertTrue("the tap itself starts the song, before any answer", plays != null)
        assertEquals(TapToEar.Info("youtube", "AAC", 131), TapToEar.known(plays!!))
        assertEquals("the link was asked for once", 1, links())
    }

    @Test fun aSongNobodyLookedUpIsStillAskedForFirst() {
        var plays: Track? = null
        app.library.downloadAndStream("Sia", "Chandelier Cold", "Album", 216_000, null) { plays = it }
        assertEquals(null, plays); waitFor("it never played") { plays != null }; assertEquals(1, links())
    }

    @Test fun theNextSongFindsAConnectionOpenAfterOneThatWasCutOff() {
        fun play(n: Int): RecordedRequest {
            val s = MultiServerDataSource(app.prefs, Priority.PLAYING); s.open(DataSpec(Uri.parse("${app.prefs.flacieWebUrl}/api/stream?artist=a&title=t$n&dur=1"), 0, C.LENGTH_UNSET.toLong()))
            s.read(ByteArray(1000), 0, 1000); s.close()   // the next tap comes while this one is still on its way
            return asked.first { "title=t$n&" in it.path!! }
        }
        assertEquals("t", play(1).getHeader("X-Emby-Token")); Thread.sleep(700)
        assertTrue("the second song had to make a connection of its own", play(2).sequenceNumber > 0)
    }
}
