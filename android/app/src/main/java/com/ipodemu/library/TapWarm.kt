package com.ipodemu.library

/**
 * Getting the player ready ahead for a song tapped by hand in Search (HANDOFF-2026-12-08-week step 5): once a row's stream link is known, the first
 * [HEAD_BYTES] of its stream go into the player's cache, so a tap starts from the phone instead of a round trip. FLACie Web already holds those bytes
 * in memory for the link (TapToEar.Warm, the web's own 256 KB ahead), so this is quick. Kept cheap: only the top [TOP_ROWS] rows on screen, or a row a
 * finger went down on; a row scrolled away has its warm-up cancelled with its link ask ([AheadQueue]). Pure.
 */
object TapWarm {
    const val HEAD_BYTES = 256L * 1024
    const val TOP_ROWS = 3

    /** [seen]: the ask-ahead rows on screen now, top to bottom. */
    fun wanted(key: String, seen: List<String>, pressed: Boolean): Boolean = pressed || seen.indexOf(key) in 0 until TOP_ROWS
}
