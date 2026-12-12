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
        val key = { t: T -> primaryArtist(artist(t)).lowercase() }
        val left = items.toMutableList()
        val out = ArrayList<T>(items.size)
        while (left.isNotEmpty()) {
            val last = out.lastOrNull()?.let(key)
            // the artist with the most songs still to place goes first among the others, so no run is left over at the end
            val pool = left.filter { key(it) != last }.groupBy(key).maxByOrNull { it.value.size }?.value
            val pick = pool?.first() ?: left.first()
            left.remove(pick); out.add(pick)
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
