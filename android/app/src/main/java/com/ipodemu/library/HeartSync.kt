package com.ipodemu.library

import org.json.JSONArray
import org.json.JSONObject

/**
 * An account's hearts in Jellyfin and its liked songs in FLACie are one thing (4u8), by the same rules as FLACie Web (HeartSync.cs), which does this by itself
 * when the phone knows one. What both sides agreed on last is kept in the profile ("hearts": whose, when, the Jellyfin ids), so a heart missing on one side is
 * known to be taken away there or new on the other. The first time the two are only joined; a like goes only for a song Jellyfin itself says is no longer
 * hearted, a heart only for a known un-like; a Jellyfin without any heart, or one that lost most of them at once, takes no like away.
 */
object HeartSync {
    const val KEY = "hearts"
    /** How many hearts are given or taken before the account is saved. */
    const val AT_ONCE = 40

    data class Heart(val id: String, val path: String, val title: String, val artist: String)
    /** [put]: those of [ids] FLACie hearted itself, for a like. */
    data class Agreed(val at: Long, val ids: Set<String>, val put: Set<String>)
    /** [added], [gone]: what becomes of the likes; [put], [take]: of the hearts; [waiting]: agreed hearts Jellyfin did not show although nobody took them away. */
    class Plan(val added: List<FavoriteSync.Fav>, val gone: List<FavoriteSync.Fav>, val put: List<String>, val take: List<String>, val waiting: Set<String>, val latest: Long)

    fun norm(id: String?) = id.orEmpty().replace("-", "").lowercase()

    /** What was agreed last for this account; null when that was never, or was another account's. */
    fun agreedOf(o: JSONObject?, userId: String): Agreed? {
        if (o == null || userId.isBlank() || norm(o.optString("u")) != norm(userId)) return null
        fun set(a: JSONArray?) = if (a == null) emptySet() else List(a.length()) { norm(a.optString(it)) }.filter { it.isNotEmpty() }.toSet()
        return Agreed(o.optLong("at"), set(o.optJSONArray("ids") ?: return null), set(o.optJSONArray("put")))
    }

    fun toJson(userId: String, a: Agreed): JSONObject =
        JSONObject().put("u", norm(userId)).put("at", a.at).put("ids", JSONArray(a.ids.sorted())).put("put", JSONArray(a.put.sorted()))

    /** Of two devices' copies of what was agreed, the later one that is this account's. */
    fun later(here: JSONObject?, there: JSONObject?, userId: String): JSONObject? {
        val h = agreedOf(here, userId); val t = agreedOf(there, userId)
        return if (t == null) here.takeIf { h != null } else if (h == null || t.at > h.at) there else here
    }

    private val idRe = Regex("/Audio/([0-9a-fA-F-]{32,36})/")
    private fun idIn(f: FavoriteSync.Fav) = idRe.find(f.p)?.let { norm(it.groupValues[1]) }
    private fun keyOf(h: Heart) = if (h.title.isBlank()) null else matchKey(h.title, h.artist)

    private class Songs {
        private val ids = HashSet<String>(); private val keys = HashSet<String>()
        fun add(h: Heart) { ids += h.id; keyOf(h)?.let { keys += it } }
        fun add(f: FavoriteSync.Fav) { idIn(f)?.let { ids += it }; keys += FavoriteSync.key(f) }
        fun has(h: Heart) = h.id in ids || keyOf(h)?.let { it in keys } == true
        fun has(f: FavoriteSync.Fav) = idIn(f)?.let { it in ids } == true || FavoriteSync.key(f) in keys
    }

    /** [hearts]: every song hearted in Jellyfin now; [unhearted]: the agreed ones that Jellyfin, asked about each, has and says are not hearted; [idOf]: the
     *  Jellyfin song a like stands for, null when Jellyfin has none. */
    fun plan(likes: List<FavoriteSync.Fav>, gone: List<FavoriteSync.Fav>, agreed: Agreed?, hearts: List<Heart>, unhearted: List<Heart>, now: Long, idOf: (FavoriteSync.Fav) -> String?): Plan {
        val there = Songs().also { s -> hearts.forEach { s.add(it) } }
        // no heart at all, or most of them gone at once, is a Jellyfin that lost its records sooner than somebody's choice
        val empty = agreed != null && agreed.ids.isNotEmpty() && hearts.isEmpty()
        val lost = agreed != null && unhearted.size > 2 && unhearted.size * 2 > agreed.ids.size
        val taken = Songs().also { s -> if (agreed != null && !empty && !lost) unhearted.forEach { s.add(it) } }
        val waiting = if (empty) agreed!!.ids else emptySet()

        val put = LinkedHashSet<String>(); val newlyGone = ArrayList<FavoriteSync.Fav>(); val here = Songs(); var latest = 0L
        for (l in likes) {
            here.add(l)
            if (!there.has(l)) {
                // (liked again since the two agreed: that is the later word)
                if (agreed != null && taken.has(l) && l.w <= agreed.at) { newlyGone += l.copy(w = maxOf(now, l.w + 1)); continue }
                idOf(l)?.let { norm(it) }?.takeIf { it.isNotEmpty() && it !in waiting }?.let { put += it }
            }
            latest = maxOf(latest, l.w)
        }
        val added = ArrayList<FavoriteSync.Fav>(); val seen = Songs(); val take = ArrayList<Heart>()
        for (h in hearts) {
            if (here.has(h) || seen.has(h)) continue
            val known = agreed != null && h.id in agreed.ids
            val unliked = gone.filter { idIn(it) == h.id || keyOf(h)?.let { k -> k == FavoriteSync.key(it) } == true }.maxOfOrNull { it.w }
            if (agreed != null && unliked != null && (known || unliked > agreed.at)) { take += h; continue }
            val w = maxOf(if (agreed == null || known) 0L else now, unliked?.plus(1) ?: 0L)
            added += FavoriteSync.Fav(h.path, h.title, h.artist, w); seen.add(h); latest = maxOf(latest, w)
        }
        return Plan(added, newlyGone, put.toList(), take.filter { !seen.has(it) }.map { it.id }, waiting, latest)
    }

    /** What the two agree on after [plan], of which [put] and [took] got through. */
    fun after(plan: Plan, was: Agreed?, hearts: List<Heart>, put: Collection<String>, took: Collection<String>, now: Long): Agreed {
        val ids = hearts.mapTo(HashSet()) { it.id }.apply { addAll(put); addAll(plan.waiting); removeAll(took.toSet()) }
        // (never earlier than a like it covers: another device's clock may run ahead)
        return Agreed(maxOf(now, plan.latest), ids, (was?.put.orEmpty() + put).filterTo(HashSet()) { it in ids })
    }
}
