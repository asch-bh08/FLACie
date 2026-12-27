package com.ipodemu.library

import org.json.JSONObject

/**
 * Any music link pasted into search (owner, 11 Dec): FLACie Web reads it (`GET /api/link?url=`, LinkSongs.cs) and answers with the song it names or the
 * songs of a playlist or album. The phone shows the song as a normal row (a tap plays it) or the list with Play and Import.
 */
object LinkAnswers {
    sealed class Answer
    data class Song(val artist: String, val title: String, val durationMs: Long, val artUrl: String?, val service: String, val exact: Boolean, val url: String) : Answer()
    data class ListOf(val name: String, val count: Int, val tracks: List<Triple<String, String, String>>,
        /** What its name is searched as under it (4l2): empty for a name that says nothing ("My playlist"), or from a server that doesn't say yet. */
        val search: String = "",
        /** A FLACie share link (4l7): who shared it, and what ("song" or "playlist"); empty for a music service's list. */
        val by: String = "", val of: String = "") : Answer()
    /** An artist page (owner, 11 Dec): search shows that artist, from the library and the catalog. */
    data class Artist(val name: String) : Answer()
    /** A person's profile: their public playlists, each read like a playlist link. */
    data class Profile(val lists: List<Triple<String, String, Int>>) : Answer()

    private val hosts = listOf("open.spotify.com", "deezer.com", "music.apple.com", "tidal.com", "music.amazon.", "youtube.com", "youtu.be", "soundcloud.com",
        "bandcamp.com", "spotify.link", "spotify.app.link", "deezer.page.link", "link.deezer.com", "on.soundcloud.com", "apple.co", "tidal.link", "amzn.to")

    /** A web address pasted into search: always a link, never words to search for (queue item 3: a URL searched as text showed junk rows).
     *  FLACie Web reads it; one it does not know is answered "couldn't read". */
    fun looksLikeLink(text: String): Boolean {
        val t = text.trim()
        if (!(t.startsWith("https://", ignoreCase = true) || t.startsWith("http://", ignoreCase = true)) || t.contains(' ')) return false
        return try { !java.net.URI(t).host.isNullOrBlank() } catch (_: Exception) { false }
    }

    // made once: Search made both again each time it opened and at every letter, 5 % of its opening (4l1)
    private val WHOLE = Regex("""https?://\S+""", RegexOption.IGNORE_CASE)
    private val HALF = Regex("""(?<![\w.])((open|play)\.spotify\.com|music\.apple\.com|(www\.|m\.|music\.)?youtube\.com|youtu\.be|(on\.)?soundcloud\.com|(listen\.)?tidal\.com|(www\.)?deezer\.com|deezer\.page\.link|spotify\.link)/\S+""", RegexOption.IGNORE_CASE)
    // made once, not per link: a pattern held outside Java's own memory costs 64 KB each time it is built (Track.kt: nonAlnum)
    private val creditSplit = Regex("""\s+(feat\.?|ft\.?|featuring|with|x|&)\s+|,|;""", RegexOption.IGNORE_CASE)
    private val sharePath = Regex("^/s/([A-Za-z0-9]{8,16})/?$")
    /** The web address in what was pasted, even with words round it (a share sheet's "Cheap Thrills by Sia https://...") or without its https://
     *  ("open.spotify.com/track/..."): the address alone is read, the words never searched for (owner, 13 Dec, 1d2; as the web's LinkIn). */
    fun linkIn(text: String): String? {
        if ('.' !in text && "://" !in text) return null   // (no address without either: this runs at every letter typed in Search)
        WHOLE.find(text)?.let { return it.value.takeIf(::looksLikeLink) }
        val m = HALF.find(text) ?: return null
        return ("https://" + m.value).takeIf(::looksLikeLink)
    }

    /** The link in what another app shared, when Search can read it (a music service's, or a list shared from [server]); any other text or address is null. */
    fun sharedLink(text: String?, server: String): String? = text?.let(::linkIn)?.takeIf { knownService(it) || shareId(it, server) != null }

    /** How long an address stands still before it is read: it can still be coming in (4l2: the name took its place and the late letters landed behind it). */
    const val STILL_MS = 400L

    /** The field still holds [url]: only then may what the link says take its place. */
    fun stillHolds(field: String, url: String): Boolean = linkIn(field) == url

    /** Waits until [url] has stood still in the field, and says whether it is to be read. */
    suspend fun stoodStill(url: String, field: () -> String, wait: suspend (Long) -> Unit = { kotlinx.coroutines.delay(it) }): Boolean { wait(STILL_MS); return stillHolds(field(), url) }

    /** A linked song's name as a person would type it: no "(feat. X)", "- Remastered 2011" (4l2; the web's LinkSongs.TitleOf). */
    fun titleOf(s: Song): String = WebCatalog.baseTitle(s.title)

    /** A song link is searched as the song: its name and its lead artist (owner, 13 Dec: "…"); then its name alone ([titleOf]). */
    fun searchFor(s: Song): String =
        "${titleOf(s)} ${s.artist.split(creditSplit).first().trim()}".trim()

    /** The id of a FLACie share link on [server] ("https://host/s/AbCd1234"), else null. */
    fun shareId(text: String, server: String): String? {
        val u = try { java.net.URI(text.trim()) } catch (_: Exception) { return null }
        val home = try { java.net.URI(server.trim()) } catch (_: Exception) { return null }
        if (u.host.isNullOrBlank() || !u.host.equals(home.host, ignoreCase = true)) return null
        val m = sharePath.find(u.path ?: "") ?: return null
        return m.groupValues[1]
    }

    /** A music service's own address (or a site FLACie's helper plays): what the server can answer. */
    fun knownService(text: String): Boolean {
        val t = text.trim()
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
                ListOf(j.optString("name"), j.optInt("count", rows.size), rows, j.optString("search").trim(), j.optString("by").trim(), j.optString("of"))
            }
            "artist" -> Artist(j.optString("name")).takeIf { it.name.isNotBlank() }
            "profile" -> {
                val a = j.optJSONArray("lists")
                Profile((0 until (a?.length() ?: 0)).map { i -> a!!.getJSONObject(i).let { Triple(it.optString("name"), it.optString("url"), it.optInt("count")) } }.filter { it.first.isNotBlank() })
            }
            else -> null
        }
    } catch (_: Exception) { null }
}
