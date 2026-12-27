package com.ipodemu.playback

import android.net.Uri
import androidx.media3.common.C
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.HttpDataSource
import androidx.media3.exoplayer.source.LoadEventInfo
import androidx.media3.exoplayer.source.MediaLoadData
import androidx.media3.exoplayer.upstream.LoadErrorHandlingPolicy
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.IOException
import java.net.SocketTimeoutException

/** A server that cannot make the small copy (27 Dec, the weak walk): the original plays after one more try, not after two minutes of asking for the copy. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = android.app.Application::class)
class CopyWontComeTest {
    private val copy = "http://server/Audio/a1/universal?AudioCodec=opus&AudioBitRate=128000"
    private val original = "http://server/Audio/a1/stream?static=true"

    private fun delay(url: String, error: (DataSpec) -> IOException, count: Int): Long {
        val spec = DataSpec(Uri.parse(url))
        val load = LoadEventInfo(1L, spec, spec.uri, emptyMap(), 0L, 0L, 0L)
        return PatientLoadErrorPolicy().getRetryDelayMsFor(LoadErrorHandlingPolicy.LoadErrorInfo(load, MediaLoadData(C.DATA_TYPE_MEDIA), error(spec), count))
    }
    private fun http(code: Int): (DataSpec) -> IOException = { HttpDataSource.InvalidResponseCodeException(code, null, null, emptyMap(), it, ByteArray(0)) }

    @Test fun `a copy the server cannot make is given up after one more try`() {
        assertEquals(300L, delay(copy, http(500), 1))
        assertEquals(C.TIME_UNSET, delay(copy, http(500), 2))
    }

    @Test fun `a lost line, a server that is away and the original itself are still waited for`() {
        for (n in 2..6) {
            assertNotEquals("timeout $n", C.TIME_UNSET, delay(copy, { SocketTimeoutException("timeout") }, n))
            for (code in listOf(502, 503, 504)) assertNotEquals("$code, $n", C.TIME_UNSET, delay(copy, http(code), n))
            assertNotEquals("original $n", C.TIME_UNSET, delay(original, http(500), n))
        }
    }
}
