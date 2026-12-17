package com.ipodemu.player

import com.ipodemu.library.LiveRadio
import com.ipodemu.library.Track

/** What Save on Up next keeps (the web's SaveStations and SaveQueue). */
object QueueSave {
    /** The live stations, then the songs: a station is never a playlist's song. */
    fun split(queue: List<Track>): Pair<List<Track>, List<Track>> = queue.partition(LiveRadio::isLive)
    /** A queue playing from the radio (also while a song covers its adverts) is saved as stations. */
    fun asStations(current: Track, onBreak: Boolean) = LiveRadio.isLive(current) || onBreak
}
