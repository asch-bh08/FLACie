package com.ipodemu.library

import org.json.JSONObject

/**
 * Songs on an audio CD (4e6, 23 Dec): FLACie Web chooses the songs and makes the files (CdMaker.cs), so the phone shows the very discs the web does. The files are
 * for the computer with the burner in it: about 800 MB of WAV a disc.
 */
object CdDiscs {
    class Song(val pick: RecPick, val year: Int)
    /** [link]: this disc's files, for as long as two hours. */
    class Disc(val ms: Long, val link: String, val songs: List<Song>)
    /** [left]: songs that did not fit any more. [fitsMs]: what one disc holds. */
    class Plan(val name: String, val discs: List<Disc>, val left: Int, val fitsMs: Long)

    /** The question for `GET /api/cd/plan`: some years' favourites on [discs] discs, or a playlist ("liked" for Liked songs); [without]: paths left out by hand. */
    fun path(from: Int, to: Int, discs: Int, playlist: String? = null, without: Collection<String> = emptyList()): String {
        fun e(s: String) = java.net.URLEncoder.encode(s, "UTF-8")
        return "/api/cd/plan?" + (listOf("from=$from", "to=$to", "discs=$discs") + listOfNotNull(playlist?.let { "playlist=" + e(it) }) + without.map { "without=" + e(it) }).joinToString("&")
    }

    fun parse(json: String): Plan = JSONObject(json).let { o ->
        val ds = o.optJSONArray("discs")
        Plan(o.optString("name"), if (ds == null) emptyList() else List(ds.length()) { i ->
            val d = ds.getJSONObject(i); val ss = d.optJSONArray("songs")
            Disc(d.optLong("ms"), d.optString("link"), if (ss == null) emptyList() else List(ss.length()) { k ->
                val s = ss.getJSONObject(k)
                Song(RecPick(if (s.isNull("path")) null else s.optString("path"), s.optString("title"), s.optString("artist"), s.optString("album"), s.optLong("durationMs"), false, null), s.optInt("year"))
            })
        }, o.optInt("left"), o.optLong("fitsMs"))
    }

    /** "79:29", as a burning program counts a disc. */
    fun clock(ms: Long): String = "%d:%02d".format(ms / 60_000, ms / 1000 % 60)
}
