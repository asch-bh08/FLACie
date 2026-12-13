package com.ipodemu.library

/**
 * Search's one list (owner, 10 Dec: "nah merge them but still make it obvious which is local"): the library's songs and the outside sources'
 * songs in one list by how well each matches what was typed, not grouped by where they come from. Each side keeps its own order (the
 * library's carries its play-count boost, a catalog's its own relevance): the two are merged head to head by [SearchRank.score], a tie going
 * to the library's song. An outside song the library has already is left out. Rows that were on screen before more results came ([keep], by
 * [Row.key]) stay first in their order, so nothing jumps. Outside songs whose names miss the words come after every match, in their order.
 * The web's FLACie.Core/MixedResults.cs, line for line.
 */
object MixedResults {
    data class Row<T>(val item: T, val local: Boolean, val score: Int, val key: String)

    /** Which recording: the song ([songKey]) and its version ([recording]: "" for the song itself, a remaster or a radio edit). The web's RecordingKey. */
    fun recordingKey(title: String, artist: String) = songKey(title, artist) + "#" + recording(title)

    fun <T> merge(query: String, local: List<T>, outside: List<T>, names: (T) -> Triple<String, String, String>, keep: Collection<String> = emptyList(),
                  durationMs: ((T) -> Long)? = null): List<Row<T>> {
        val q = SearchRank.Query(query)
        fun make(t: T, isLocal: Boolean): Row<T> {
            val (title, artist, album) = names(t)
            val d = SearchRank.Doc(title, artist, album)
            var s = SearchRank.score(q, d, false); if (s == 0) s = SearchRank.score(q, d, true)
            return Row(t, isLocal, s, (if (isLocal) "l|" else "o|") + recordingKey(title, artist) + "|" + (durationMs?.invoke(t) ?: 0L) / 1000)
        }
        val mine = local.map { make(it, true) }.toMutableList()
        // one row per recording (owner, 11 Dec: "make sure they don't overlap"): same song and version by the same lead artist, within 3 s of the same
        // length when both are known; the first copy met stays (the library's, then the outside sources in the order given)
        val kept = HashMap<String, MutableList<Long>>()
        fun fresh(t: T): Boolean {
            val (title, artist, _) = names(t)
            val k = recordingKey(title, artist); val ms = durationMs?.invoke(t) ?: 0L
            val lens = kept[k] ?: run { kept[k] = mutableListOf(ms); return true }
            if (ms > 0 && lens.all { it > 0 && kotlin.math.abs(it - ms) > 3000 }) { lens += ms; return true }
            return false
        }
        for (r in mine) fresh(r.item)
        val all = outside.filter { fresh(it) }.map { make(it, false) }
        val misses = all.filter { it.score == 0 }.toMutableList()
        val theirs = all.filter { it.score > 0 }.toMutableList()

        val out = ArrayList<Row<T>>(mine.size + theirs.size + misses.size)
        if (keep.isNotEmpty()) {
            val byKey = LinkedHashMap<String, Row<T>>(); for (r in mine + theirs + misses) byKey.putIfAbsent(r.key, r)
            for (k in keep) byKey[k]?.let { out.add(it) }
            val pinnedKeys = out.map { it.key }.toHashSet()
            mine.removeAll { it.key in pinnedKeys }; theirs.removeAll { it.key in pinnedKeys }; misses.removeAll { it.key in pinnedKeys }
        }
        var i = 0; var j = 0; var mineNext = false
        while (i < mine.size || j < theirs.size) {
            // a tie is taken in turns, the outside's first (owner, 12 Dec: being in your library never influences a search)
            val takeMine = j >= theirs.size || (i < mine.size && (mine[i].score > theirs[j].score || (mine[i].score == theirs[j].score && mineNext)))
            if (i < mine.size && j < theirs.size && mine[i].score == theirs[j].score) mineNext = !takeMine
            if (takeMine) out.add(mine[i++]) else out.add(theirs[j++])
        }
        out.addAll(misses)
        return out
    }
}
