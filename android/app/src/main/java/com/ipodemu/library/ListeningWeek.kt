package com.ipodemu.library

/** The last seven days of listening in one line, for the top right of a wide Home (4h5), as FLACie.Core's ListeningWeek. */
object ListeningWeek {
    private const val WEEK = 7 * 86_400_000L

    /** [artistOf] names a play's artist by its song's match key; null where the song is gone. */
    fun line(plays: List<PlayRecord>, nowMs: Long, artistOf: (String) -> String?): String {
        val week = plays.filter { it.heard > 0 && it.at > nowMs - WEEK && it.at <= nowMs + 60_000 }
        val by = HashMap<String, Pair<Double, String>>()
        for (p in week) { val a = artistOf(p.key)?.ifBlank { null } ?: continue; val k = a.lowercase(); by[k] = ((by[k]?.first ?: 0.0) + p.heard) to a }
        val top = by.values.sortedWith(compareByDescending<Pair<Double, String>> { it.first }.thenBy { it.second }).firstOrNull()?.second
        return words((week.sumOf { it.heard } / 60).toInt(), top, by.size)
    }

    fun words(minutes: Int, artist: String?, artists: Int): String = if (minutes < 1) "Nothing played this week yet" else
        (if (minutes < 60) "$minutes min" else if (minutes % 60 == 0) "${minutes / 60} h" else "${minutes / 60} h ${minutes % 60} min") + " of music this week" +
            (if (artists > 1 && !artist.isNullOrEmpty()) ", $artist the most" else "")

    /** The same [line] for one short line (4j5), longest first: with the artist, then only the time. None when nothing was played. */
    fun short(line: String): List<String> {
        if (line.isEmpty() || line.startsWith("Nothing")) return emptyList()
        val p = line.replace(" of music this week", " this week").split(", ", limit = 2)
        return if (p.size < 2) listOf(p[0]) else listOf(p[0] + ", mostly " + p[1].removeSuffix(" the most"), p[0])
    }
}
