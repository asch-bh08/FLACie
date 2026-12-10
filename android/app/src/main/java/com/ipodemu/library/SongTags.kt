package com.ipodemu.library

import org.json.JSONArray
import org.json.JSONObject

/**
 * What a song's own tags say beyond the file, for Song info (owner, 10 Dec: "the info page needs real info like year etc"): when it came out, who
 * wrote, sang and produced it, the label. Read from Jellyfin's record of the one song (a library page leaves these out). The server's twin is
 * JellyfinClient.ParseTags (FLACie.Core/MediaInfo.cs).
 */
data class SongTags(
    val released: String, val composers: List<String>, val lyricists: List<String>, val producers: List<String>, val labels: List<String>, val artists: List<String>,
) {
    companion object {
        /** The tags in one Jellyfin item, or null when it has none of them. */
        fun parse(o: JSONObject): SongTags? {
            fun people(type: String): List<String> {
                val arr = o.optJSONArray("People") ?: return emptyList()
                return (0 until arr.length()).mapNotNull { arr.optJSONObject(it) }.filter { it.optString("Type") == type }
                    .map { it.optString("Name") }.filter { it.isNotEmpty() }.distinct()
            }
            fun names(key: String): List<String> {
                val arr: JSONArray = o.optJSONArray(key) ?: return emptyList()
                return (0 until arr.length()).mapNotNull { i -> arr.optJSONObject(i)?.optString("Name") ?: arr.optString(i) }.filter { it.isNotEmpty() }.distinct()
            }
            val t = SongTags(released(if (o.isNull("PremiereDate")) "" else o.optString("PremiereDate")), people("Composer"), people("Lyricist"), people("Producer"), names("Studios"), names("Artists"))
            return t.takeUnless { it.released.isEmpty() && it.composers.isEmpty() && it.lyricists.isEmpty() && it.producers.isEmpty() && it.labels.isEmpty() && it.artists.size < 2 }
        }

        private val MONTHS = listOf("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")

        /** "2011-08-26T00:00:00Z" → "26 Aug 2011"; 1 January is a tag with the year only → "1997". */
        internal fun released(iso: String): String {
            val m = Regex("^(\\d{4})-(\\d{2})-(\\d{2})").find(iso) ?: return ""
            val (y, mo, d) = m.destructured
            if (mo == "01" && d == "01") return y
            return "${d.toInt()} ${MONTHS.getOrElse(mo.toInt() - 1) { "" }} $y"
        }
    }
}

/** One song's tags, asked of Jellyfin once per song while Song info shows it (the song on screen: Visible priority), kept for the session. */
object SongTagsStore {
    private val jfId = Regex("/Audio/([0-9a-fA-F]{32})/stream")
    private val mem = java.util.concurrent.ConcurrentHashMap<String, java.util.Optional<SongTags>>()

    fun cached(t: Track): SongTags? = mem[t.path]?.orElse(null)

    suspend fun get(app: com.ipodemu.App, t: Track): SongTags? {
        mem[t.path]?.let { return it.orElse(null) }
        val p = app.prefs
        if (p.jellyfinUrl.isBlank() || p.jellyfinApiKey.isBlank()) return null
        val id = jfId.find(t.path)?.groupValues?.get(1)
            ?: app.library.jellyfinByKey()[t.matchKey]?.let { jfId.find(it.path)?.groupValues?.get(1) } ?: return null
        val tags = try {
            val r = JellyfinNet.get("${p.jellyfinUrl.trimEnd('/')}/Items?Ids=$id&Fields=People,Studios,PremiereDate", p.jellyfinApiKey, Priority.VISIBLE, "tags")
            if (!r.ok) return null
            org.json.JSONObject(r.text).optJSONArray("Items")?.optJSONObject(0)?.let { SongTags.parse(it) }
        } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) { return null }
        mem[t.path] = java.util.Optional.ofNullable(tags)
        return tags
    }
}
