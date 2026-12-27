package com.ipodemu.library

import org.json.JSONObject
import java.io.File
import java.util.concurrent.ConcurrentHashMap

/** A station's cover is a 2x2 of its songs' real covers, never a flat colour (owner, 13 Dec). Cover keys are what ArtImage loads. */
object RadioArt {
    /** The first [n] distinct covers, in the station's order; blanks skipped. */
    fun collage(covers: List<String?>, n: Int = 4): List<String> =
        covers.asSequence().filterNotNull().filter { it.isNotBlank() }.distinct().take(n).toList()

    /** Each song's cover key: the library's own cover when the song is there, else the catalog lookup (as the streamed rows use). */
    fun songCovers(songs: List<RadioStations.Song>, limit: Int = 24, owned: (RadioStations.Song) -> Track?): List<String?> =
        songs.take(limit).map { s -> owned(s)?.let { it.artKey ?: CoverLookup.key(it.artist, it.album, it.title) } ?: CoverLookup.key(s.artist, "", s.title) }
}

/**
 * The last answer for each station search, in memory and in a small file each, so a station opens at once and is refreshed behind it
 * (owner, 13 Dec: opening a station should feel instant). An answer younger than [maxAgeMs] is not asked for again.
 */
class RadioStationCache(private val dir: File, private val maxAgeMs: Long = 10 * 60_000L) {
    data class Entry(val savedAtMs: Long, val stations: List<RadioStations.Station>)

    private val mem = ConcurrentHashMap<String, Entry>()

    /** Memory only: safe on the main thread. */
    fun peek(query: String): Entry? = mem[key(query)]

    /** Memory, else the file (blocking). */
    fun get(query: String): Entry? {
        val k = key(query)
        mem[k]?.let { return it }
        val f = file(k)
        if (!f.isFile) return null
        return try {
            val o = JSONObject(f.readText())
            val st = RadioStations.parse(o.optJSONArray("stations")?.toString() ?: "[]")
            if (st.isEmpty()) null else Entry(o.optLong("savedAt"), st).also { mem[k] = it }
        } catch (_: Exception) { null }
    }

    /** Keeps a non-empty answer (blocking: writes the file). */
    fun put(query: String, stations: List<RadioStations.Station>, now: Long = System.currentTimeMillis()) {
        if (stations.isEmpty()) return
        val k = key(query)
        mem[k] = Entry(now, stations)
        try {
            dir.mkdirs()
            val tmp = File(dir, file(k).name + ".tmp")
            tmp.writeText(JSONObject().put("savedAt", now).put("stations", org.json.JSONArray(RadioStations.toJson(stations))).toString())
            if (!tmp.renameTo(file(k))) { file(k).delete(); tmp.renameTo(file(k)) }
        } catch (_: Exception) { }
    }

    fun fresh(e: Entry, now: Long = System.currentTimeMillis()): Boolean = now >= e.savedAtMs && now - e.savedAtMs < maxAgeMs

    private fun file(k: String) = File(dir, java.security.MessageDigest.getInstance("SHA-1").digest(k.toByteArray()).joinToString("") { "%02x".format(it) } + ".json")

    companion object {
        // made once, not per query: a pattern held outside Java's own memory costs 64 KB each time it is built (Track.kt: nonAlnum)
        private val spaces = Regex("\\s+")
        fun key(query: String) = query.trim().lowercase().split(spaces).filter { it.isNotEmpty() }.joinToString(" ")
    }
}
