package com.ipodemu.library

/** Where a song's file came from, as the web's Info panel says it ("Came from"), from FLACie Web's /api/origin answer. */
object OriginLine {
    fun text(origin: String, source: String, ago: String?): String = when (origin) {
        "downloaded" -> "Downloaded " + (if (source.isNotEmpty()) "from $source" else "by FLACie") + (ago?.let { ", $it" } ?: "") + "."
        "nas" -> "On your NAS. FLACie has no download record for it."
        else -> "In your library. FLACie has no download record for it."
    }

    /** "just now", "12 min ago", "3 h ago", "yesterday", "5 days ago": the web's Ago. */
    fun ago(atMs: Long, now: Long = System.currentTimeMillis()): String {
        val s = (now - atMs) / 1000
        return when { s < 60 -> "just now"; s < 3600 -> "${s / 60} min ago"; s < 86400 -> "${s / 3600} h ago"; s < 172800 -> "yesterday"; else -> "${s / 86400} days ago" }
    }
}
