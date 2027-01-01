package com.ipodemu.library

import com.ipodemu.App
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException

/**
 * The account's liked songs and its hearts in Jellyfin, kept the same (4u8): the rules are [HeartSync]'s, this asks and writes, as FLACie Web does
 * (HeartsMirror.cs). [AccountSync] calls it with its lock held and the account just read.
 */
class HeartsMirror(private val app: App, private val http: suspend (method: String, url: String, token: String) -> Pair<Int, String>) {
    private val prefs get() = app.prefs
    /** What was on both sides, as last read from the account or worked out here. */
    @Volatile private var met: JSONObject? = null
    @Volatile private var clean = false
    @Volatile private var asked = true
    @Volatile private var stamp = 0
    @Volatile private var last = 0L

    fun forget() { met = null; clean = false; asked = true; stamp = 0; last = 0L }
    /** The account's copy: the one written last counts. */
    fun take(profile: JSONObject?) {
        profile?.optJSONObject(HeartSync.FIELD)?.let { if (it.optLong("at") > (met?.optLong("at") ?: 0L)) met = it }
        if (profile?.has(HeartSync.CLEAN) == true) clean = true
    }
    /** Into the profile that is saved. */
    fun put(profile: JSONObject) { met?.let { profile.put(HeartSync.FIELD, it) } }

    private fun ready() = prefs.hasJellyfinAccount && (prefs.dataOwner.isBlank() || prefs.dataOwner == prefs.accountUserId) && app.library.jellyfinTracks.isNotEmpty()
    private fun stampNow(): Int = app.userData.let { it.favorites.toList().sumOf { p -> 31 * p.hashCode() + (it.favAt[p] ?: 0L).hashCode() } * 2 + if (clean) 1 else 0 }
    fun due() = ready() && (asked || stamp != stampNow() || System.currentTimeMillis() - last > EVERY_MS)
    fun waitsForSongs() = prefs.hasJellyfinAccount && app.library.jellyfinTracks.isEmpty()

    /** Jellyfin's socket: true when a heart is not as it was when the two were last the same (a play is not), or it was out of hearing for a while. */
    fun heard(type: String, data: JSONObject?): Boolean {
        if (type == "SocketOpen") { asked = true; return true }
        if (type != "UserDataChanged") return false
        val list = data?.optJSONArray("UserDataList") ?: return false
        val on = HeartSync.read(met)?.on?.values?.mapTo(HashSet()) { it.id } ?: emptySet<String>()
        val news = (0 until list.length()).any { i -> list.optJSONObject(i)?.let { it.has("IsFavorite") && (norm(it.optString("ItemId")) in on) != it.optBoolean("IsFavorite") } == true }
        if (news) asked = true
        return news
    }

    private fun norm(id: String) = id.replace("-", "").lowercase()
    private fun idIn(path: String) = TasteData.jfIdRe.find(path)?.groupValues?.get(1)?.lowercase()
    private var copies: Pair<List<Track>, Map<String, List<String>>>? = null
    private fun copiesNow(): Map<String, List<String>> { val t = app.library.jellyfinTracks; copies?.let { if (it.first === t) return it.second }
        val d = HashMap<String, MutableList<String>>(); for (x in t) idIn(x.path)?.let { d.getOrPut(x.matchKey) { ArrayList(1) } += it }; copies = t to d; return d }

    /** True when something has to be saved in the account. An error when Jellyfin did not answer as it should: then nothing was taken away. */
    suspend fun sync(): Boolean {
        if (!ready()) return false
        val uid = prefs.accountUserId; val base = Server(prefs.accountServer, prefs.accountToken); val ud = app.userData
        val before = stampNow(); asked = false
        try {
            val byPath = app.library.byPath(); val inLib = copiesNow(); val library = { k: String -> inLib[k] ?: emptyList() }
            fun name(p: String) = byPath[p]?.let { it.title to it.artist } ?: ud.meta[p] ?: ("" to "")
            fun key(p: String, t: String, a: String) = FavoriteSync.key(FavoriteSync.Fav(p, t, a, 0))
            // (each worked out once and off the main thread: cleaning thousands of titles there would be seen)
            val keys = java.util.concurrent.ConcurrentHashMap<String, String>()
            fun keyOf(p: String) = keys.getOrPut(p) { name(p).let { (t, a) -> key(p, t, a) } }
            fun goneOf(l: List<FavoriteSync.Fav>): Map<String, Long> { val g = HashMap<String, Long>(); for (x in l) { val k = if (x.t.isBlank()) keyOf(x.p) else keys.getOrPut("$" + x.t + "\n" + x.a) { FavoriteSync.key(x) }; g[k] = maxOf(g[k] ?: 0L, x.w) }; return g }
            val (liked, removed, kept) = withContext(Dispatchers.Main) { Triple(ud.favorites.map { it to (ud.favAt[it] ?: 0L) }, ud.favGone.toList(), ud.likesAsText()) }
            val likes = liked.map { (p, w) -> HeartSync.Like(keyOf(p), w, idIn(p)) }; val gone = goneOf(removed)
            val was = HeartSync.read(met)
            val hearts = hearts(base, uid)
            val said = states(base, uid, HeartSync.ask(likes, was, hearts, library))
            if (was == null) backUp(uid, kept, hearts)
            val plan = HeartSync.decide(likes, gone, was, hearts, library, { said[it] }, !clean, System.currentTimeMillis())
            val on = LinkedHashMap(plan.on)

            // Jellyfin's side; one that could not be written is not noted as being on both, so it goes with the next try
            var failed: IOException? = null
            fun still() = prefs.signedIn && prefs.accountUserId == uid
            for ((l, id) in plan.heartOn.take(AT_ONCE)) { if (!still()) return false; try { if (set(base, uid, id, true)) on[l.key] = HeartSync.Both(id, l.w) } catch (e: IOException) { failed = e; break } }
            for (o in plan.heartOff) {
                if (!still()) return false
                if (failed == null) try { o.ids.forEach { set(base, uid, it, false) }; continue } catch (e: IOException) { failed = e }
                on[o.key] = o.was
            }
            if (plan.heartOn.size > AT_ONCE) asked = true

            // this side: somebody may have pressed a heart meanwhile, and that press wins; and nothing of one account goes to the next
            var noted = false
            val changed = withContext(Dispatchers.Main) {
                if (!still()) return@withContext null
                val add = ArrayList<FavoriteSync.Fav>()
                val have = ud.favorites.mapTo(HashSet()) { keyOf(it) }; val goneNow = goneOf(ud.favGone)
                for ((h, w) in plan.like) {
                    // (a song the phone has not got in its list yet comes once it has)
                    val t = app.library.jellyfinTrack(h.id) ?: run { on.remove(h.key); null } ?: continue
                    if (h.key !in have && (goneNow[h.key] ?: -1L) < w) add += FavoriteSync.Fav(t.path, t.title, t.artist, w)
                }
                val drop = plan.unlike.associate { it.key to it.w }
                val remove = ud.favorites.filter { p -> drop[keyOf(p)]?.let { (ud.favAt[p] ?: 0L) <= it } == true }.map { p -> name(p).let { (t, a) -> FavoriteSync.Fav(p, t, a, ud.favAt[p] ?: 0L) } }
                if (was == null || was.on != on) { met = HeartSync.write(HeartSync.Met(maxOf(System.currentTimeMillis(), (was?.at ?: 0L) + 1), on)); noted = true }
                ud.takeHearts(add, remove)
            } ?: return false
            failed?.let { throw it }
            stamp = if (changed) stampNow() else before; last = System.currentTimeMillis()
            return changed || noted
        } catch (e: Exception) { asked = true; throw e }
    }

    /** (the token with it: nobody who signs in meanwhile is asked or written in this one's place) */
    private class Server(val url: String, val token: String)

    /** The likes and hearts as they were before the two met for the first time, one file for each account. When it can't be kept, nothing is joined. */
    private fun backUp(uid: String, likes: JSONObject, hearts: List<HeartSync.Heart>) {
        val f = File(app.filesDir, "likes-before-${uid.filter { it.isLetterOrDigit() }}.json"); if (f.exists()) return
        val t = File(f.path + ".new"); t.writeText(likes.put("hearts", JSONArray(hearts.map { it.id })).toString())
        if (!t.renameTo(f)) throw IOException("the likes could not be kept aside")
    }

    private suspend fun items(base: Server, url: String): JSONObject {
        val (code, text) = http("GET", url, base.token); if (code !in 200..299) throw IOException("HTTP $code")
        return try { JSONObject(text) } catch (e: org.json.JSONException) { throw IOException("Jellyfin's answer about hearts is none") }
    }
    /** All the songs the account hearted, or an error: an answer that is short, or names a song without a heart, is none. */
    private suspend fun hearts(base: Server, uid: String): List<HeartSync.Heart> {
        val res = LinkedHashMap<String, HeartSync.Heart>(); var got = 0
        while (true) {
            val o = items(base, "${base.url}/Users/$uid/Items?IncludeItemTypes=Audio&Recursive=true&Filters=IsFavorite&SortBy=SortName&EnableUserData=true&EnableImages=false&EnableTotalRecordCount=true&StartIndex=$got&Limit=500")
            val a = o.optJSONArray("Items"); val total = o.optInt("TotalRecordCount", -1)
            if (a == null || total < 0) throw IOException("Jellyfin's list of hearts is no list")
            for (i in 0 until a.length()) {
                val s = a.optJSONObject(i); val id = norm(s?.optString("Id").orEmpty())
                if (s == null || id.isEmpty() || s.optJSONObject("UserData")?.optBoolean("IsFavorite") != true) throw IOException("Jellyfin's list of hearts has a song without one")
                res[id] = HeartSync.Heart(id, app.library.jellyfinTrack(id)?.matchKey ?: matchKey(s.optString("Name"), s.optJSONArray("Artists")?.optString(0)?.ifBlank { null } ?: s.optString("AlbumArtist")))
            }
            got += a.length()
            if (got == total) return res.values.toList()
            if (a.length() == 0 || got > total) throw IOException("Jellyfin's list of hearts is not whole: $got of $total")
        }
    }
    private suspend fun states(base: Server, uid: String, ids: List<String>): Map<String, HeartSync.State> {
        val res = HashMap<String, HeartSync.State>()
        for (some in ids.chunked(50)) {
            val a = items(base, "${base.url}/Users/$uid/Items?Ids=${some.joinToString(",")}&IncludeItemTypes=Audio&Recursive=true&EnableUserData=true&EnableImages=false").optJSONArray("Items") ?: throw IOException("Jellyfin did not say which songs have a heart")
            for (i in 0 until a.length()) { val s = a.optJSONObject(i) ?: continue; val d = s.optJSONObject("UserData") ?: continue
                if (d.opt("IsFavorite") is Boolean) res[norm(s.optString("Id"))] = HeartSync.State(d.getBoolean("IsFavorite"), d.optBoolean("Played") || d.optInt("PlayCount") > 0) }
        }
        return res
    }
    /** False when Jellyfin has no such song. The newer address first (10.9), then the older one. */
    private suspend fun set(base: Server, uid: String, id: String, on: Boolean): Boolean {
        for (u in listOf("${base.url}/UserFavoriteItems/$id?userId=$uid", "${base.url}/Users/$uid/FavoriteItems/$id")) {
            val (code, _) = http(if (on) "POST" else "DELETE", u, base.token)
            if (code in 200..299) return true
            if (code != 404 && code != 405) throw IOException("HTTP $code")
        }
        return false
    }

    companion object { const val AT_ONCE = 50; const val EVERY_MS = 300_000L }
}
