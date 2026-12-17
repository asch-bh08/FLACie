package com.ipodemu.library

import org.json.JSONArray
import org.json.JSONObject

/**
 * FLACie's own live stations (owner, 16 Dec, queue 1v1 and 1w2), as the server tells them: made from the library, always on, everyone at the same second.
 * The same stations, people and votes as the web (server: StationsApi.cs). Nothing here touches the player, so it is unit-tested ([Follow]).
 */
object Stations {
    /** One tile. [look] picks its colours and shape, the same as the web's. */
    class Tile(val id: String, val name: String, val shelf: String, val look: Int, val title: String, val artist: String, val listening: Int)
    class Song(val id: String, val title: String, val artist: String, val durationMs: Long)
    /** Someone's request. [overrideIn]: seconds until its asker may go ahead, -1 while the others' phones have not had it (or someone said no). */
    class Ask(val id: Long, val kind: String, val what: String, val mine: Boolean, val by: String, val yes: Int, val needed: Int, val waiting: List<String>, val overrideIn: Int)
    /** The presenter's words over the song with [id], one clip shared by everyone who hears it. */
    class Line(val id: String, val text: String, val clip: String)
    class View(val id: String, val name: String, val look: Int, val alone: Boolean, val turn: Int, val positionMs: Long, val song: Song, val next: List<Song>, val people: List<String>,
               val ask: Ask?, val say: String?, val line: Line?, val understood: Boolean)

    private fun <T> JSONArray?.list(f: (JSONArray, Int) -> T): List<T> = if (this == null) emptyList() else List(length()) { f(this, it) }
    private fun JSONObject.text(k: String): String? = if (isNull(k)) null else optString(k).ifEmpty { null }
    private fun song(o: JSONObject) = Song(o.optString("id"), o.optString("title"), o.optString("artist"), o.optLong("durationMs"))

    fun parseTiles(json: String): List<Tile> = JSONArray(json).list { a, i -> a.getJSONObject(i).let {
        Tile(it.optString("id"), it.optString("name"), it.optString("shelf"), it.optInt("look"), it.optString("title"), it.optString("artist"), it.optInt("listening")) } }

    fun parseView(json: String): View = JSONObject(json).let { o ->
        View(o.optString("id"), o.optString("name"), o.optInt("look"), o.optBoolean("alone"), o.optInt("turn"), o.optLong("positionMs"), song(o.getJSONObject("song")),
            o.optJSONArray("next").list { a, i -> song(a.getJSONObject(i)) }, o.optJSONArray("people").list { a, i -> a.getString(i) },
            o.optJSONObject("ask")?.let { Ask(it.optLong("id"), it.optString("kind"), it.optString("what"), it.optBoolean("mine"), it.optString("by"), it.optInt("yes"), it.optInt("needed"),
                it.optJSONArray("waiting").list { a, i -> a.getString(i) }, it.optInt("overrideIn", -1)) },
            o.text("say"), o.optJSONObject("line")?.let { l -> l.text("clip")?.let { Line(l.optString("id"), l.optString("text"), it) } }, o.optBoolean("understood", true))
    }

    fun names(p: List<String>): String = if (p.size <= 1) p.firstOrNull() ?: "" else p.dropLast(1).joinToString(", ") + " and " + p.last()
    /** Who is listening, in the web's words. */
    fun who(v: View, paused: Boolean, lost: Boolean): String = when {
        lost -> "No signal. You rejoin by yourself when it's back"
        v.alone -> "Private, just you"
        paused -> "Paused. The station plays on"
        v.people.size <= 1 -> "Just you listening"
        else -> names(v.people) + " listening"
    }

    /** What the player must do to be where the station is. */
    sealed interface Step {
        /** In step already: only the songs after it may need lining up. */
        data object Keep : Step
        /** Within a breath of it (the old song's last second, or the next one a little early): left alone and looked at again. */
        data object Wait : Step
        /** Put the station's song on, [atMs] into it. */
        data class Load(val atMs: Long) : Step
        data class Nudge(val toMs: Long) : Step
    }

    /**
     * [playing]: the id of the song the player is on, [pos] into it with [left] to go; [upNext]: the id queued after it. The station is [stationPos] into [song]
     * ([next] follows). [lead]: how long this phone takes to make a sound after a jump, allowed for; [settled]: long enough since the last jump to judge it.
     */
    fun follow(playing: String?, pos: Long, left: Long, upNext: String?, song: Song, next: Song?, stationPos: Long, lead: Long, settled: Boolean): Step {
        if (playing == song.id) {
            val off = stationPos - pos
            return if (settled && kotlin.math.abs(off) > 1_000 && stationPos < song.durationMs - 4_000) Step.Nudge((pos + off + minOf(lead, 400)).coerceAtLeast(0)) else Step.Keep
        }
        // the player turns the song over by itself, gapless: neither cut short nor started again when it is a moment before or after the station
        if (upNext == song.id && left in 0..1_500) return Step.Wait
        if (next != null && playing == next.id && song.durationMs - stationPos < 2_500) return Step.Wait
        return Step.Load(if (stationPos < 1_500) 0 else minOf(stationPos + lead, maxOf(0, song.durationMs - 1_000)))
    }
}
