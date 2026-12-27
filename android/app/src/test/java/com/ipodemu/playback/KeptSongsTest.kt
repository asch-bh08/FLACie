package com.ipodemu.playback

import android.net.Uri
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * Which streams are kept on the phone (4q1, 27 Dec). A server reached through Tailscale is called box.example.ts.net, and ".ts" anywhere in an address meant "a piece
 * of a converted stream": since October no song of such a server was kept, fetched ahead or played again from the phone. No test saw it: their servers are numbers.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class KeptSongsTest {
    private fun kept(u: String) = StreamSupport.cacheable(Uri.parse(u))

    @Test fun aSongIsKeptWhateverItsServerIsCalled() {
        for (host in listOf("https://jellyfin.example.ts.net", "https://box.example.ts.net:8096/jellyfin", "http://192.0.2.20:8096", "https://hls.example.org", "https://universal.example.org", "https://my.m3u8.example.org"))
            assertEquals(host, true, kept("$host/Audio/0123456789abcdef0123456789abcdef/stream?static=true&api_key=x.ts"))
    }

    @Test fun piecesOfAConvertedStreamAreNot() {
        for (path in listOf("Audio/1/universal?Container=ts", "Audio/1/main.m3u8?x=1", "Audio/1/hls1/main/0.ts?x=1", "videos/1/hls/2/3.mp4", "Audio/1/hls1/main/0.mp4"))
            for (host in listOf("https://jellyfin.example.ts.net", "http://192.0.2.20:8096")) assertEquals("$host/$path", false, kept("$host/$path"))
        assertEquals("nothing but http and shares", false, kept("content://media/1"))
    }
}
