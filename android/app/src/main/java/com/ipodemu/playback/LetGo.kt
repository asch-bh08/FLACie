package com.ipodemu.playback

/**
 * Files of songs kept offline that are about to go (removed by hand, or a bigger copy took over: 3j7) while the queue still points at them. A queued song
 * whose file was gone would not play when its turn came: those are set to what they play from now, and the one playing keeps its file until it is done. Pure.
 */
object LetGo {
    class Plan(/** The queue's places to set again. */ val refresh: List<Int>, /** The files the playing song still reads. */ val held: Set<String>)

    /** [files]: each queued item's file (null: it streams), in order. [playing]: the current item's place. */
    fun plan(files: List<String?>, playing: Int, going: Set<String>): Plan =
        Plan(files.indices.filter { it != playing && files[it] in going }, setOfNotNull(files.getOrNull(playing)?.takeIf { it in going }))
}
