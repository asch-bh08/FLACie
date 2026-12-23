package com.ipodemu.playback

import android.os.Looper
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Player
import androidx.media3.common.Timeline
import com.google.common.collect.ImmutableList
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** 3r9: a new lyric line, a word from the DJ or a note is a new line on the car's player, not a new queue: all of it was sent to the car again each time. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class CarQueueRowTest {
    private val md = MediaMetadata.Builder().setTitle("Song").setArtist("Artist · FLAC").build()

    private inner class P : RowPlayer(Looper.getMainLooper()) {
        private val row = MediaItemData.Builder("0|song").setMediaItem(MediaItem.Builder().setMediaId("song").setMediaMetadata(md).build()).setMediaMetadata(md).build()
        var line: String? = null
        fun redraw() { invalidateState(); shadowOf(Looper.getMainLooper()).idle() }
        override fun getState(): State = State.Builder().setAvailableCommands(Player.Commands.Builder().addAllCommands().build())
            .setPlaylist(ImmutableList.of(says(row, line))).build()
    }

    @Test fun aNewLineChangesThePlayersTextAndLeavesTheQueue() {
        val p = P(); var queues = 0; var texts = 0
        assertEquals("Artist · FLAC", p.mediaMetadata.artist)
        p.addListener(object : Player.Listener {
            override fun onTimelineChanged(timeline: Timeline, reason: Int) { queues++ }
            override fun onMediaMetadataChanged(mediaMetadata: MediaMetadata) { texts++ }
        })
        for (l in listOf("first line", "second line", "third line")) { p.line = l; p.redraw(); assertEquals(l, p.mediaMetadata.artist); assertEquals("Song", p.mediaMetadata.title) }
        assertEquals(3, texts); assertEquals("the queue is not sent again", 0, queues)
    }
}
