package com.ipodemu.playback

import android.net.Uri
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.TransferListener
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** A live station arrives at the speed it is played: that is not the speed of the line (a 320 kbps station said "weak signal" on good Wi-Fi, 1 Jan). */
@UnstableApi
@RunWith(RobolectricTestRunner::class)
@Config(manifest = Config.NONE, sdk = [34], application = android.app.Application::class)
class LineMeterTest {
    private var heard = 0; private var open = 0
    private val inner = object : TransferListener {
        override fun onTransferInitializing(source: DataSource, dataSpec: DataSpec, isNetwork: Boolean) {}
        override fun onTransferStart(source: DataSource, dataSpec: DataSpec, isNetwork: Boolean) { open++ }
        override fun onBytesTransferred(source: DataSource, dataSpec: DataSpec, isNetwork: Boolean, bytesTransferred: Int) { heard += bytesTransferred }
        override fun onTransferEnd(source: DataSource, dataSpec: DataSpec, isNetwork: Boolean) { open-- }
    }
    private class Src : DataSource {
        override fun addTransferListener(l: TransferListener) {}
        override fun open(dataSpec: DataSpec) = 0L
        override fun read(buffer: ByteArray, offset: Int, length: Int) = 0
        override fun getUri(): Uri? = null
        override fun close() {}
    }
    private val meter = LineMeter(inner) { it.contains("/live/") }
    private fun spec(path: String) = DataSpec(Uri.parse("http://music.test$path"))

    @Test fun aStationSaysNothingOfTheLineAndASongDoes() {
        val station = Src(); val song = Src(); val a = spec("/live/one"); val b = spec("/song/1")
        meter.onTransferStart(station, a, true); meter.onTransferStart(song, b, true)
        assertFalse(meter.measures(station)); assertTrue(meter.measures(song))
        meter.onBytesTransferred(station, a, true, 4_000); meter.onBytesTransferred(song, b, true, 70_000)
        assertEquals(70_000, heard); assertEquals(1, open)
        meter.onTransferEnd(station, a, true); meter.onTransferEnd(song, b, true)
        assertEquals("every start has its end", 0, open)
    }

    @Test fun theSameReaderCountsAgainForTheNextSong() {
        val s = Src()
        meter.onTransferStart(s, spec("/live/one"), true); meter.onTransferEnd(s, spec("/live/one"), true)
        meter.onTransferStart(s, spec("/song/1"), true); meter.onBytesTransferred(s, spec("/song/1"), true, 9)
        assertEquals(9, heard); assertEquals(1, open)
    }
}
