package com.ipodemu.library

/**
 * Autoplay's order (owner, 5 Dec: "…"): every song the engine chose is kept, in its order, which already weighs what the person likes and what fits. Only a song new to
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

    /** The songs Autoplay goes by, oldest first (owner, 12 Nov: "…"): up to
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

    /** What plays after one song pressed at [index] in a list: the rest of it, without that song's own other versions (4j7, 25 Dec: a single that holds only its
     *  remixes played them all). Play on a page plays everything. A mixed list is left as it was made, unless FLACie put it together itself ([found]: all songs
     *  A to Z, an artist's, a genre's, a shelf on Home): there the versions stand side by side. The web's Pressed. */
    fun pressed(list: List<Track>, index: Int, found: Boolean = false): Pair<List<Track>, Int> {
        val on = list.getOrNull(index) ?: return list to index
        val piece = pieceKey(on.title)
        if (list.size < 2 || noNameOfItsOwn(piece)) return list to index
        if (!found) { val album = on.albumNormC; if (album.isEmpty() || list.any { it.albumNormC != album }) return list to index }
        // (only a title that starts the same can be the same piece: a list can be the whole library)
        val left = ArrayList<Track>(list.size); var at = 0
        for ((i, t) in list.withIndex()) { if (i == index) at = left.size else if (startsTheSame(on.title, t.title) && pieceKey(t.title) == piece) continue; left.add(t) }
        return if (left.size == list.size) list to index else left to at
    }

    /** Whether [b] has the first word of [a], or its first sign when that is no letter. A title that began with a sign ("Heroes" in quotes, '39) had no first word, so all 14,372
     *  titles of the library were taken apart at each press of it: 0.43 s before the song was even asked for, on a real phone (27 Dec, 4q1). The web's StartsTheSame. */
    internal fun startsTheSame(a: String, b: String): Boolean {
        if (a.isEmpty() || b.isEmpty()) return a.isEmpty() && b.isEmpty()
        if (!a[0].isLetterOrDigit() && a[0] == b[0]) return true
        var i = 0; while (i < a.length && !a[i].isLetterOrDigit()) i++
        var end = i; while (end < a.length && a[end].isLetterOrDigit()) end++
        var j = 0; while (j < b.length && !b[j].isLetterOrDigit()) j++
        return end > i && b.regionMatches(j, a, i, end - i, true) && (j + end - i == b.length || !b[j + end - i].isLetterOrDigit())
    }

    /** Search: a song's mixes and versions found by one search show as one row, the plain version where the best ranked of them was (owner, 13 Nov:
     *  "…"); the web's Library.OneVersion. */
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
    /** How many at once, as the web's Album page: any album whole; only a box set has its rest asked for the next time (1o0). */
    const val MAX = 60
    private val asked = HashSet<String>()
    @Synchronized fun first(albumKey: String): Boolean = asked.add(albumKey)
}
