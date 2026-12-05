package com.ipodemu.library

/**
 * Autoplay's order (owner, 5 Dec: "remove the hard cap on artists in a row ... what if I like all the songs from that artist, just make the algorithm that
 * good ... no hard caps"): every song the engine chose is kept, in its order, which already weighs what the person likes and what fits. Only a song new to
 * them (not loved) that would follow its own artist straight away swaps with the next song by someone else, so variety comes where it costs nothing; songs
 * they love may run together. Once it had caps (2 by the seed's artist, 3 in a row, 4 in 10): gone. The web's AutoplaySpread does the same.
 */
object AutoplaySpread {
    fun <T> spread(songs: List<T>, artistOf: (T) -> String, seedArtist: String, loved: (T) -> Boolean = { false }): List<T> {
        fun a(t: T) = primaryArtist(artistOf(t))
        val out = ArrayList<T>(); val left = songs.toMutableList()
        while (left.isNotEmpty()) {
            val before = if (out.isEmpty()) primaryArtist(seedArtist) else a(out.last())
            val first = left.first()
            val i = if (!loved(first) && a(first) == before) left.indexOfFirst { a(it) != before }.takeIf { it > 0 } ?: 0 else 0
            out.add(left.removeAt(i))
        }
        return out
    }

    const val SEED_COUNT = 8

    /** The songs Autoplay goes by, oldest first (owner, 12 Nov: "the songs at the end of a playlist, or the song I asked for or clicked play on"): up to
     *  the song playing, the last [SEED_COUNT] the person chose themselves; Autoplay's own picks ([isAuto]) never count, so it does not drift away. */
    fun <T> seeds(queue: List<T>, index: Int, isAuto: (T) -> Boolean): List<T> =
        queue.take((index + 1).coerceIn(0, queue.size)).filterNot(isAuto).takeLast(SEED_COUNT)

    /** The chosen song the lookup starts from: the one playing when the person chose it; under Autoplay, each Autoplay song takes the next chosen song
     *  from the end back (one song asked for stays that song). */
    fun <T> lead(queue: List<T>, index: Int, isAuto: (T) -> Boolean): T? {
        val s = seeds(queue, index, isAuto)
        if (s.isEmpty()) return null
        val cur = queue.getOrNull(index)
        if (cur == null || !isAuto(cur)) return s.last()
        val autoSoFar = queue.take(index + 1).count(isAuto)
        return s[s.size - 1 - (autoSoFar - 1) % s.size]
    }

    /** Search: a song's mixes and versions found by one search show as one row, the plain version where the best ranked of them was (owner, 13 Nov:
     *  "show one main one then hide the different versions"); the web's Library.OneVersion. */
    fun oneVersion(ranked: List<Track>): List<Track> {
        val groups = ranked.groupBy { it.songKey }
        val shown = HashSet<String>(); val out = ArrayList<Track>()
        for (t in ranked) {
            val g = groups[t.songKey]!!
            if (g.size == 1) { out.add(t); continue }
            if (!shown.add(t.songKey)) continue
            out.add(g.firstOrNull { normTitle(it.title) == it.songKey.substringBefore('|') } ?: t)
        }
        return out
    }
}

/** Opening an album asks for its missing songs once per album while the app runs (not on every visit). */
object AlbumAutoFetch {
    private val asked = HashSet<String>()
    @Synchronized fun first(albumKey: String): Boolean = asked.add(albumKey)
}
