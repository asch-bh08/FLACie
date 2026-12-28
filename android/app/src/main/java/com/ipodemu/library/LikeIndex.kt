package com.ipodemu.library

import java.util.concurrent.ConcurrentHashMap

/**
 * [FavoriteMatch.storedFor] for many songs (4l1): the same answer, from a table of the likes by title and artist. Without it every row whose song is not
 * liked worked out the title and artist key of every like, and every heart did that again for every row seen since the start.
 */
class LikeIndex(private val keyOf: (String, String) -> String = ::matchKey) {
    private class Table(val likes: Int, val names: Int, val byKey: Map<String, String>)
    private val keys = ConcurrentHashMap<String, String>()   // a like's path to its key: a name once kept never changes
    @Volatile private var table: Table? = null

    /** The likes changed: the table is made again when it is next asked for (from the keys already worked out). */
    fun changed() { table = null }
    /** Everything is somebody else's now. */
    fun forget() { keys.clear(); table = null }

    private fun key(path: String, name: Pair<String, String>?): String? =
        if (name == null || name.first.isEmpty()) null else keys[path] ?: keyOf(name.first, name.second).also { keys[path] = it }

    /** The slow part ahead of the first row, off the main thread: [names] is a copy of the likes' titles and artists. */
    fun warm(names: List<Pair<String, Pair<String, String>>>) { for ((p, n) in names) key(p, n) }

    fun storedFor(path: String, key: String, favorites: Set<String>, meta: Map<String, Pair<String, String>>): String? {
        if (path in favorites) return path
        if (favorites.isEmpty()) return null
        val t = table?.takeIf { it.likes == favorites.size && it.names == meta.size } ?: run {
            val by = HashMap<String, String>(favorites.size * 2)
            for (p in favorites) key(p, meta[p])?.let { k -> if (k !in by) by[k] = p }
            Table(favorites.size, meta.size, by).also { table = it }
        }
        return t.byKey[key]
    }
}
