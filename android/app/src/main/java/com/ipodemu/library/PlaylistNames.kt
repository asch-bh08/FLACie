package com.ipodemu.library

/** What a box for a playlist's name takes (4s8): one line, and 80 letters as on the website, never half an emoji. A longer name it already had stays until it is made shorter. */
object PlaylistNames {
    const val MAX = 80
    fun typed(was: String, now: String): String {
        val line = now.replace(Regex("[\\r\\n\\t]+"), " "); val room = maxOf(MAX, was.length)
        if (line.length <= room) return line
        return line.take(if (line[room - 1].isHighSurrogate()) room - 1 else room)
    }
}
