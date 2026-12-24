package com.ipodemu.playback

import com.ipodemu.library.primaryArtist

/**
 * The shuffle rules a person told the DJ (queue item 14; the server keeps them, GET /api/dj/shuffle-rules): favourites first and no artist twice in a row.
 * The Kotlin twin of ShuffleRules.Order (FLACie.Core/Dj/ShuffleRules.cs), applied after the player's own shuffle so its button follows them too.
 */
data class ShuffleRules(val spreadArtists: Boolean = false, val favouritesFirst: Boolean = false) {
    val orders: Boolean get() = spreadArtists || favouritesFirst

    /** [items] (already shuffled) in the rules' order: favourites first when asked (each part keeps its shuffled order), then no artist back to back
     * whenever another artist is left to put between. */
    fun <T> order(items: List<T>, artist: (T) -> String, favourite: (T) -> Boolean): List<T> {
        if (!orders) return items
        val parts = if (favouritesFirst) listOf(items.filter(favourite), items.filterNot(favourite)) else listOf(items)
        return parts.flatMap { if (spreadArtists) spread(it, artist) else it }
    }

    private fun <T> spread(items: List<T>, artist: (T) -> String): List<T> {
        // each artist's songs in their order, each name read once: going through every song left for every pick took minutes on thousands (24 Dec, 3s4)
        val left = LinkedHashMap<String, ArrayDeque<Int>>()
        items.forEachIndexed { i, t -> left.getOrPut(primaryArtist(artist(t)).lowercase()) { ArrayDeque() }.add(i) }
        val out = ArrayList<T>(items.size)
        var last: String? = null
        while (out.size < items.size) {
            // the artist with the most songs still to place goes first among the others, so no run is left over at the end; of equals, the one next in the shuffle
            var best: String? = null; var most: ArrayDeque<Int>? = null
            for ((k, q) in left) if (k != last && (most == null || q.size > most.size || q.size == most.size && q.first() < most.first())) { best = k; most = q }
            val key = best ?: last!!
            val q = most ?: left.getValue(key)
            out.add(items[q.removeFirst()])
            if (q.isEmpty()) left.remove(key)
            last = key
        }
        return out
    }

    companion object {
        /** The server's answer ({spreadArtists, favouritesFirst}); none on anything else. */
        fun parse(json: String?): ShuffleRules = try {
            val o = org.json.JSONObject(json ?: "")
            ShuffleRules(o.optBoolean("spreadArtists"), o.optBoolean("favouritesFirst"))
        } catch (_: Exception) { ShuffleRules() }
    }
}
