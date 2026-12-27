package com.ipodemu.library

/**
 * Getting the player ready ahead for a song tapped by hand in Search (HANDOFF-2026-12-08-week step 5): once a row's stream link is known, the first
 * [HEAD_BYTES] of its stream go into the player's cache, so a tap starts from the phone instead of a round trip. FLACie Web already holds those bytes
 * in memory for the link (TapToEar.Warm, the web's own 256 KB ahead), so this is quick. Kept cheap: only the [TOP_ROWS] rows on screen, or a row a
 * finger went down on, and nothing on a line that is paid for; a row scrolled away has its warm-up cancelled with its link ask ([AheadQueue]). Pure.
 */
object TapWarm {
    const val HEAD_BYTES = 256L * 1024
    /** As many rows as a screen shows (4r7: it was three, and a tap on the fourth went for its first byte). */
    const val TOP_ROWS = 10

    /** Set by the player: a line that is paid for, or Data saver. There only the link is found ahead, never the song (4r7). */
    @Volatile var paid: () -> Boolean = { false }

    /** [seen]: the ask-ahead rows on screen now, top to bottom. */
    fun wanted(key: String, seen: List<String>, pressed: Boolean, paid: Boolean = this.paid()): Boolean = !paid && (pressed || seen.indexOf(key) in 0 until TOP_ROWS)
}
