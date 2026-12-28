package com.ipodemu.playback

import android.net.Uri
import androidx.media3.common.C
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.HttpDataSource
import androidx.media3.exoplayer.source.LoadEventInfo
import androidx.media3.exoplayer.source.MediaLoadData
import androidx.media3.exoplayer.upstream.LoadErrorHandlingPolicy
import com.ipodemu.library.JellyfinNet
import okhttp3.Request
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.IOException
import java.net.SocketTimeoutException

/** The line dies and Android says nothing (4q2): the connections kept open for songs are dead too, and each took a time limit of 12 s before a song came. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = android.app.Application::class)
class DeadLinesTest {
    private fun idleAfter(error: (DataSpec) -> IOException): Int {
        val s = MockWebServer().apply { repeat(3) { enqueue(MockResponse().setBody("x")) }; start() }
        val songs = JellyfinNet.streams; songs.connectionPool.evictAll()
        try {
            // three songs' connections at once, all given back: three stand open
            List(3) { songs.newCall(Request.Builder().url(s.url("/$it")).build()).execute() }.forEach { it.use { r -> r.body!!.string() } }
            val until = System.nanoTime() + 5_000_000_000; while (songs.connectionPool.idleConnectionCount() < 3 && System.nanoTime() < until) Thread.sleep(10)
            assertEquals("three stand open", 3, songs.connectionPool.idleConnectionCount())
            val spec = DataSpec(Uri.parse(s.url("/song").toString())); val load = LoadEventInfo(1L, spec, spec.uri, emptyMap(), 0L, 0L, 0L)
            PatientLoadErrorPolicy().getRetryDelayMsFor(LoadErrorHandlingPolicy.LoadErrorInfo(load, MediaLoadData(C.DATA_TYPE_MEDIA), error(spec), 1))
            return songs.connectionPool.idleConnectionCount()
        } finally { songs.connectionPool.evictAll(); s.shutdown() }
    }

    @Test fun `a line that failed takes the other open connections with it`() = assertEquals(0, idleAfter { HttpDataSource.HttpDataSourceException(SocketTimeoutException("timeout"), it, androidx.media3.common.PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT, HttpDataSource.HttpDataSourceException.TYPE_OPEN) })

    @Test fun `a server that answers with an error keeps them`() = assertEquals(3, idleAfter { HttpDataSource.InvalidResponseCodeException(500, null, null, emptyMap(), it, ByteArray(0)) })
}
