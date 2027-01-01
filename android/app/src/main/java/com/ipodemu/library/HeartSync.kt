package com.ipodemu.library

import org.json.JSONArray
import org.json.JSONObject

/**
 * Likes are one thing (4u8): an account's liked songs here and its hearts in Jellyfin, by the same rules as FLACie Web (HeartSync.cs, where they are told in full).
 * The first time the two lists are joined. After that only a song that was on both sides ([Met], kept in the account) can go: a like when Jellyfin says of that very
 * song that it has no heart, a heart when the account keeps the removal. An empty list, or one that misses a great part at once, takes nothing away.
 */
object HeartSync {
    /** [id]: the like's own Jellyfin song, when its path names one. */
    data class Like(val key: String, val w: Long, val id: String? = null)
    data class Heart(val id: String, val key: String)
    data class Both(val id: String, val w: Long)
    data class Met(val at: Long, val on: Map<String, Both>)
    data class State(val heart: Boolean, val played: Boolean)
    data class Off(val key: String, val was: Both, val ids: List<String>)

    class Plan {
        val like = ArrayList<Pair<Heart, Long>>()
        val unlike = ArrayList<Like>()
        val heartOn = ArrayList<Pair<Like, String>>()
        val heartOff = ArrayList<Off>()
        /** What is on both sides once [like] and [unlike] are done; the hearts are added as each is written. */
        val on = LinkedHashMap<String, Both>()
        /** Likes left out for now: they may have been copied from another account (4u4). */
        var held = 0
        var doubt = false
    }

    const val MANY_AT_ONCE = 10
    /** Until when hearts were copied between accounts: 29 November 2026, UTC (FavouriteCopies.cs). */
    const val MIXED_UNTIL = 1_795_910_400_000L

    private fun idsOf(l: Like, inLibrary: (String) -> List<String>, met: Both?) = (listOfNotNull(l.id) + inLibrary(l.key) + listOfNotNull(met?.id)).filter { it.isNotEmpty() }.distinct()
    private fun byId(was: Met?): Map<String, String> { val d = HashMap<String, String>(); was?.on?.forEach { (k, b) -> if (b.id !in d) d[b.id] = k }; return d }
    private fun metOf(key: String, ids: List<String>, was: Met?, byId: Map<String, String>): Pair<String, Both>? {
        if (was == null) return null
        was.on[key]?.let { return key to it }
        for (id in ids) byId[id]?.let { k -> return k to was.on.getValue(k) }   // (its title was changed since)
        return null
    }

    /** The songs Jellyfin has to be asked about one by one before [decide]: every copy of a like that is not among the hearts. */
    fun ask(likes: List<Like>, was: Met?, hearts: List<Heart>, inLibrary: (String) -> List<String>): List<String> {
        val by = byId(was); val keys = hearts.mapTo(HashSet()) { it.key }; val ids = hearts.mapTo(HashSet()) { it.id }; val ask = LinkedHashSet<String>()
        for (l in likes) {
            val mine = idsOf(l, inLibrary, metOf(l.key, listOfNotNull(l.id) + inLibrary(l.key), was, by)?.second)
            if (l.key !in keys && mine.none { it in ids }) ask += mine
        }
        return ask.toList()
    }

    fun decide(likes: List<Like>, gone: Map<String, Long>, was: Met?, hearts: List<Heart>, inLibrary: (String) -> List<String>, state: (String) -> State?, copiesPending: Boolean, now: Long): Plan {
        val plan = Plan(); val by = byId(was); val claimed = HashSet<String>(); val off = ArrayList<Pair<Like, Both>>()
        val byKey = hearts.groupBy { it.key }; val heartIds = hearts.mapTo(HashSet()) { it.id }
        for (same in likes.groupBy { it.key }.values) {
            val l = same.maxByOrNull { it.w }!!
            val library = inLibrary(l.key); val met = metOf(l.key, listOfNotNull(l.id) + library, was, by)?.second; val ids = idsOf(l, inLibrary, met)
            val on = (byKey[l.key].orEmpty().map { it.id } + ids.filter { it in heartIds }).distinct()
            if (on.isNotEmpty()) { claimed += on; plan.on[l.key] = Both(met?.id?.takeIf { it in on } ?: on[0], l.w); continue }
            val there = ids.filter { state(it) != null }
            val still = there.firstOrNull { state(it)!!.heart }
            if (still != null) { plan.on[l.key] = Both(still, l.w); continue }   // (the list missed it)
            if (met != null && l.w <= met.w) {
                if (met.id in there) off += l to met
                // the song it was is not there: swapped for another file (the heart goes to that one), or only missing now, and then the like stays
                else if (there.isNotEmpty()) plan.heartOn += l to there[0]
                else if (met.id in library) plan.on[l.key] = met
                continue
            }
            if (there.isEmpty()) continue   // not in Jellyfin: a like here only, until it is
            if (copiesPending && met == null && l.w < MIXED_UNTIL && there.none { state(it)!!.played }) { plan.held++; continue }
            plan.heartOn += l to there[0]
        }
        plan.doubt = off.isNotEmpty() && (hearts.isEmpty() || off.size > maxOf(MANY_AT_ONCE, was!!.on.size / 2))
        for ((l, b) in off) if (plan.doubt) plan.on[l.key] = b else plan.unlike += l

        for ((key, g) in hearts.filter { it.id !in claimed }.groupBy { it.key }) {
            val met = metOf(key, g.map { it.id }, was, by)
            val goneAt = maxOf(gone[key] ?: -1L, met?.let { gone[it.first] } ?: -1L)
            if (met != null && goneAt > met.second.w) { plan.heartOff += Off(met.first, met.second, g.map { it.id }.distinct()); continue }
            // Jellyfin keeps no time for a heart: one from before the two met goes below the likes that have one, a new one is of now. Later than its last removal, or a merge takes it away
            val w = if (was == null) goneAt + 1 else maxOf(now, goneAt + 1)
            plan.like += g[0] to w; plan.on[key] = Both(g[0].id, w)
        }
        return plan
    }

    // ---- kept in the account's profile under "hearts": { at, on: { song: [id, w] } } ----

    const val FIELD = "hearts"
    /** In the profile once the copied likes were taken out of this account (4u4): nothing is held back any more. */
    const val CLEAN = "likesClean"

    fun read(o: JSONObject?): Met? {
        val on = o?.optJSONObject("on") ?: return null; val d = LinkedHashMap<String, Both>()
        for (k in on.keys()) on.optJSONArray(k)?.takeIf { it.length() == 2 && it.opt(0) is String && it.opt(1) is Number }?.let { d[k] = Both(it.getString(0), it.getLong(1)) }
        return Met(o.optLong("at"), d)
    }
    fun write(m: Met): JSONObject = JSONObject().put("at", m.at).put("on", JSONObject().also { on -> m.on.toSortedMap().forEach { (k, b) -> on.put(k, JSONArray().put(b.id).put(b.w)) } })
}
