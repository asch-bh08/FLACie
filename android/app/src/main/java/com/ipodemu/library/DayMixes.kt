package com.ipodemu.library

import com.ipodemu.App
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Today's For You mixes, one list for every place that shows them: Home's row, its See all and a mix's own page (4j9, 24 Dec: each worked them out again, the
 * page on the main thread, and an open mix could change when the library did). FLACie Web's own (`/api/recommend/mixes`, so web and phone show the same),
 * kept on the phone for the day; without it the phone's by the same rules ([ForYouMixes]), and the server is asked again a little later.
 */
object DayMixes {
    /** A mix as the server sends it: its songs by their address on the server, title and artist. */
    class Sent(val id: String, val title: String, val subtitle: String, val songs: List<Triple<String, String, String>>)
    class Kept(val day: Long, val who: String, val mixes: List<Sent>)
    private class Made(val day: Long, val who: String, val songs: Int, val mixes: List<Mix>, val served: Boolean, val atMs: Long)
    private var made: Made? = null
    private const val ASK_AGAIN_MS = 5 * 60_000L

    fun day(nowMs: Long = System.currentTimeMillis()) = nowMs / 86_400_000L
    /** What is there already, without working anything out (a page's first look, on the main thread). */
    fun have(app: App): List<Mix> = made?.takeIf { it.day == day() && it.who == who(app) }?.mixes ?: emptyList()
    private fun who(app: App) = app.prefs.accountServer.trimEnd('/') + "|" + app.prefs.accountUserId

    /** Today's mixes. Reads a file, may ask the server and go through the whole library: never on the main thread. */
    @Synchronized fun today(app: App, nowMs: Long = System.currentTimeMillis()): List<Mix> {
        val lib = app.library; val today = day(nowMs); val me = who(app); val size = lib.songs().size
        val m = made?.takeIf { it.day == today && it.who == me }
        if (m != null && m.songs == size && (m.served || nowMs - m.atMs < ASK_AGAIN_MS)) return m.mixes
        val file = File(app.filesDir, "day-mixes.json"); val web = FlacieWebClient(app.prefs)
        val sent = try { read(file.readText())?.takeIf { it.day == today && it.who == me }?.mixes } catch (_: Exception) { null }
            ?: if (web.available) try { web.recommendMixes().takeIf { it.isNotEmpty() }?.also { file.writeText(write(Kept(today, me, it))) } } catch (e: Exception) { android.util.Log.w("FLACie", "the server's mixes: ${e.message}"); null } else null
        val served = sent?.let { found(it) { (p, t, a) -> lib.resolve(p, t to a) } }.orEmpty()
        // (the phone's own stay for the day once shown, unless the library has changed since)
        val mixes = served.ifEmpty { m?.takeIf { it.songs == size }?.mixes ?: app.userData.let { ud ->
            val log = synchronized(ud.playLog) { ud.playLog.toList() }
            ForYouMixes.build(lib.songs(), HashMap(ud.plays), ud.favouritesIn(lib.songs()), ud.recents.toList(), today, PlayedTogether(log, nowMs)::artists, NewShare.of(log))
        } }
        made = Made(today, me, size, mixes, served.isNotEmpty(), nowMs)
        return mixes
    }

    /** The server's mixes with the songs this phone has; one it has too little of is left out. */
    fun found(sent: List<Sent>, resolve: (Triple<String, String, String>) -> Track?): List<Mix> = sent.mapNotNull { s ->
        val tracks = s.songs.mapNotNull(resolve).distinctBy { it.path }
        if (tracks.size < minOf(3, s.songs.size) || tracks.size * 2 < s.songs.size) null else Mix(s.id, s.title, s.subtitle, tracks)
    }

    fun parse(json: String): List<Sent> = mixes(JSONObject(json).optJSONArray("mixes"))
    private fun mixes(a: JSONArray?): List<Sent> = if (a == null) emptyList() else List(a.length()) { a.getJSONObject(it) }.map { o ->
        val t = o.optJSONArray("tracks") ?: JSONArray()
        Sent(o.optString("id"), o.optString("title"), o.optString("subtitle"), List(t.length()) { i -> t.getJSONObject(i).let { Triple(it.optString("path"), it.optString("title"), it.optString("artist")) } })
    }
    fun write(k: Kept): String = JSONObject().put("day", k.day).put("who", k.who).put("mixes", JSONArray(k.mixes.map { m ->
        JSONObject().put("id", m.id).put("title", m.title).put("subtitle", m.subtitle).put("tracks", JSONArray(m.songs.map { (p, t, a) -> JSONObject().put("path", p).put("title", t).put("artist", a) })) })).toString()
    fun read(json: String): Kept? = try { JSONObject(json).let { Kept(it.getLong("day"), it.getString("who"), mixes(it.optJSONArray("mixes"))) } } catch (_: Exception) { null }
}
