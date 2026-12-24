package com.ipodemu.library

import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * One playlist changed on two devices before either saw the other's change, by the same rule as FLACie Web (PlaylistSync.cs, 3s4). The newer copy used to win
 * whole, so a song just added on the web went when one was added here. What the account held when it was last read or saved ([Was]) says what each side did
 * since: both sides' additions and removals count. Pure, unit-tested.
 */
object PlaylistSync {
    data class Song(val p: String, val t: String, val a: String)
    data class Copy(val name: String, val m: Long, val pub: Boolean, val with: List<String>, val songs: List<Song>)
    /** A playlist as the account held it: its songs only as numbers, by file and by song (the phone and the web may name the same song's file differently). */
    class Was(val m: Long, val name: String, val pub: Boolean, val with: List<String>, val songs: Set<Int>)

    private fun byFile(s: Song) = ("p:" + s.p).hashCode()
    private fun bySong(s: Song) = if (s.t.isBlank()) byFile(s) else matchKey(s.t, s.a).hashCode()
    private fun marks(songs: List<Song>): HashSet<Int> { val out = HashSet<Int>(songs.size * 3); for (s in songs) { out.add(byFile(s)); out.add(bySong(s)) }; return out }
    private fun Set<Int>.has(s: Song) = byFile(s) in this || bySong(s) in this

    fun was(c: Copy) = Was(c.m, c.name, c.pub, c.with, marks(c.songs))

    /** This device's copy ([mine]) with the account's ([theirs]) folded in; null when nothing changes here. */
    fun merge(mine: Copy, theirs: Copy, was: Was?): Copy? {
        if (mine.m == theirs.m) return null
        // only one side changed it since (or there is nothing to tell by): the newer one
        if (was == null || was.m == mine.m || was.m == theirs.m) return if (theirs.m > mine.m) theirs else null
        val (newer, older) = if (theirs.m > mine.m) theirs to mine else mine to theirs
        // the newer copy's songs in its order, without what the other took out, then what the other added
        val kept = marks(older.songs); val songs = newer.songs.filterTo(ArrayList()) { !was.songs.has(it) || kept.has(it) }
        val have = marks(newer.songs)
        for (s in older.songs) if (!was.songs.has(s) && !have.has(s)) { songs.add(s); have.add(byFile(s)); have.add(bySong(s)) }
        // the name and who may see it: the side that changed it, the newer when both did
        return Copy(if (newer.name == was.name) older.name else newer.name, maxOf(mine.m, theirs.m) + 1,   // (newer than either, so every device takes it)
            if (newer.pub == was.pub) older.pub else newer.pub, if (newer.with == was.with) older.with else newer.with, songs)
    }

    /** What the account held, kept in a file: a change made without a signal is still told apart after the app was closed. */
    class Held(private val file: File) {
        private var map: HashMap<String, Was>? = null

        @Synchronized private fun all(): HashMap<String, Was> = map ?: HashMap<String, Was>().also { m ->
            try {
                if (file.exists()) JSONObject(file.readText()).let { o -> for (id in o.keys()) { val w = o.getJSONObject(id); val s = w.getJSONArray("s"); val to = w.getJSONArray("w")
                    m[id] = Was(w.getLong("m"), w.getString("n"), w.getBoolean("pub"), List(to.length()) { to.getString(it) }, HashSet<Int>(s.length() * 2).also { h -> for (i in 0 until s.length()) h.add(s.getInt(i)) }) } }
            } catch (_: Exception) { m.clear() }   // (a broken file: the newer copy wins once, as before)
            map = m
        }
        @Synchronized fun get(id: String): Was? = all()[id]
        /** The account now holds exactly these (it was read, or saved). Off the main thread. */
        @Synchronized fun set(lists: List<Pair<String, Copy>>) {
            val had = all(); val now = HashMap<String, Was>(); var same = had.size == lists.size
            for ((id, c) in lists) { val h = had[id]?.takeIf { it.m == c.m }; if (h == null) same = false; now[id] = h ?: was(c) }
            if (same) return
            map = now
            try {
                val o = JSONObject(); for ((id, w) in now) o.put(id, JSONObject().put("m", w.m).put("n", w.name).put("pub", w.pub).put("w", JSONArray(w.with)).put("s", JSONArray(w.songs)))
                val part = File(file.path + ".part"); part.writeText(o.toString()); if (!part.renameTo(file)) { file.delete(); part.renameTo(file) }
            } catch (_: Exception) { }
        }
        @Synchronized fun clear() { map = HashMap(); file.delete() }
    }
}
