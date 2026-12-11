package com.ipodemu.library

import org.json.JSONObject

/**
 * Any music link pasted into search (owner, 11 Dec): FLACie Web reads it (`GET /api/link?url=`, LinkSongs.cs) and answers with the song it names or the
 * songs of a playlist or album. The phone shows the song as a normal row (a tap plays it) or the list with Play and Import.
 */
object LinkAnswers {
    sealed class Answer
    data class Song(val artist: String, val title: String, val durationMs: Long, val artUrl: String?, val service: String, val exact: Boolean, val url: String) : Answer()
    data class ListOf(val name: String, val count: Int, val tracks: List<Triple<String, String, String>>) : Answer()

    private val hosts = listOf("open.spotify.com", "deezer.com", "music.apple.com", "tidal.com", "music.amazon.", "youtube.com", "youtu.be", "soundcloud.com")

    /** Worth asking FLACie Web about: one https address on a music service, or a site FLACie's helper plays. */
    fun looksLikeLink(text: String): Boolean {
        val t = text.trim()
        if (!t.startsWith("https://", ignoreCase = true) || t.contains(' ')) return false
        val host = try { java.net.URI(t).host?.lowercase() ?: return false } catch (_: Exception) { return false }
        return hosts.any { h -> if (h.endsWith(".")) host.startsWith(h) else host == h || host.endsWith(".$h") } || SongLinks.moreSite(t) != null
    }

    fun parse(text: String): Answer? = try {
        val j = JSONObject(text)
        when (j.optString("kind")) {
            "song" -> Song(j.optString("artist"), j.optString("title"), j.optLong("durationMs"), j.optString("artUrl").takeIf { it.isNotBlank() && it != "null" },
                j.optString("service"), j.optBoolean("exact"), j.optString("url")).takeIf { it.title.isNotBlank() }
            "list" -> {
                val a = j.optJSONArray("tracks")
                val rows = (0 until (a?.length() ?: 0)).map { i -> a!!.getJSONObject(i).let { Triple(it.optString("artist"), it.optString("title"), it.optString("album")) } }
                ListOf(j.optString("name"), j.optInt("count", rows.size), rows)
            }
            else -> null
        }
    } catch (_: Exception) { null }
}
