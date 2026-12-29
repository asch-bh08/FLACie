package com.ipodemu.library

import android.os.Looper
import com.ipodemu.App
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.util.concurrent.CopyOnWriteArrayList

/** 4x1: an opened album's missing songs are asked as a list; one of them pressed is asked again on its own, so the server takes it first. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class ListedDownloadTest {
    private val app = RuntimeEnvironment.getApplication() as App
    private val asked = CopyOnWriteArrayList<JSONObject>()
    @Volatile private var over = false
    private val web = MockWebServer().apply {
        dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val p = request.path.orEmpty()
                return when {
                    p == "/api/settings" -> MockResponse().setBody("""{"downloads":true,"charts":{"lists":[]},"available":[],"storage":{}}""")
                    p == "/api/download" && request.method == "POST" -> { asked += JSONObject(request.body.readUtf8()); MockResponse().setBody("""{"id":"j1"}""") }
                    p.startsWith("/api/download/") -> MockResponse().setBody("""{"stage":"Searching","message":"","done":$over,"failed":$over}""")
                    else -> MockResponse().setResponseCode(404)
                }
            }
        }
        start()
    }
    private fun waitFor(what: String, ok: () -> Boolean) { val until = System.nanoTime() + 10_000_000_000; while (!ok()) { check(System.nanoTime() < until) { what }; shadowOf(Looper.getMainLooper()).idle(); Thread.sleep(10) } }

    @After fun close() { over = true; web.shutdown() }

    @Test fun aListedSongThatIsPressedIsAskedAgainOnItsOwn() {
        app.prefs.accountServer = web.url("/jf").toString(); app.prefs.accountToken = "t"; app.prefs.accountUserId = "u"
        app.prefs.flacieWebUrl = web.url("/").toString().trimEnd('/')
        app.library.requestDownload("Artist", "Song", "Album", 200_000, list = true)
        waitFor("the list's song was never asked for") { asked.size == 1 }
        assertTrue("asked as one of a list", asked[0].optBoolean("list"))
        app.library.requestDownload("Artist", "Song", "Album", 200_000)
        waitFor("the press never reached the server") { asked.size == 2 }
        assertFalse("asked on its own", asked[1].optBoolean("list"))
    }
}
