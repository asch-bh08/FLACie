package com.ipodemu.library

import org.json.JSONArray
import org.json.JSONObject

/**
 * What a song's own tags say beyond the file, for Song info (owner, 10 Dec: "…"): when it came out, who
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
        // made once, not per song: a pattern held outside Java's own memory costs 64 KB each time it is built (Track.kt: nonAlnum)
        private val isoDate = Regex("^(\\d{4})-(\\d{2})-(\\d{2})")

        /** "2011-08-26T00:00:00Z" → "26 Aug 2011"; 1 January is a tag with the year only → "1997". */
        internal fun released(iso: String): String {
            val m = isoDate.find(iso) ?: return ""
            val (y, mo, d) = m.destructured
            if (mo == "01" && d == "01") return y
            return "${d.toInt()} ${MONTHS.getOrElse(mo.toInt() - 1) { "" }} $y"
        }
    }
}

/** Song info's lines, in the web's words (TrackInfoPanel). */
object InfoLines {
    fun loudness(gainDb: Float?): String? = gainDb?.takeIf { !it.isNaN() && !it.isInfinite() }?.let { com.ipodemu.playback.Loudness.db(it) }?.let { (if (it >= 0) "+" else "") + "%.1f".format(java.util.Locale.ROOT, it) + " dB to match your other songs" }
    fun added(ms: Long, zone: java.time.ZoneId = java.time.ZoneId.systemDefault()): String? =
        if (ms <= 0) null else java.time.format.DateTimeFormatter.ofPattern("d MMM yyyy", java.util.Locale.ENGLISH).format(java.time.Instant.ofEpochMilli(ms).atZone(zone))
    /** [bestTagged], and what it has no album or year for from the MusicBrainz match the person chose ([album], [year]), as the web does (3b6, 24 Dec). */
    fun known(t: Track, copies: List<Track>, album: String, year: Int): Track {
        val k = bestTagged(t, copies)
        return if (k.album.isNotEmpty() && k.year > 0) k else k.copy(album = k.album.ifEmpty { album }, year = if (k.year > 0) k.year else year)
    }
    /** Of a song's [copies] in the library, the one whose tags say the most (album, year, genre, track number) when it says more than [t]'s own, else [t]:
     *  Song info of a file with no tags fills those rows from it (3b6, owner 19 Dec: "…"; the web's Library.BestTagged). */
    fun bestTagged(t: Track, copies: List<Track>): Track {
        fun said(x: Track) = (if (x.album.isNotEmpty()) 1 else 0) + (if (x.year > 0) 1 else 0) + (if (x.genre.isNotEmpty()) 1 else 0) + (if (x.trackNo > 0) 1 else 0)
        return copies.filter { it.path != t.path }.maxByOrNull(::said)?.takeIf { said(it) > said(t) } ?: t
    }
}

/**
 * What Song info had to ask for, kept on the phone by song, so it reads the same with no signal (owner, 16 Dec, 1p3). A row with no tags means the song
 * was asked about and has none. The [max] songs looked at last are kept.
 */
class KeptInfo(private val file: java.io.File, private val max: Int = 4000) {
    data class Row(val tags: SongTags?, val from: String? = null, val album: String? = null)
    private val rows = LinkedHashMap<String, Row>(64, .75f, true)

    init {
        try {
            val o = JSONObject(file.readText())
            for (k in o.keys()) { val r = o.getJSONObject(k); rows[k] = Row(r.optJSONArray("t")?.let(::tagsOf), r.optString("f").ifEmpty { null }, r.optString("a").ifEmpty { null }) }
        } catch (_: Exception) { rows.clear() }
    }
    private fun list(a: JSONArray?): List<String> = if (a == null) emptyList() else List(a.length()) { a.optString(it) }
    private fun tagsOf(a: JSONArray) = SongTags(a.optString(0), list(a.optJSONArray(1)), list(a.optJSONArray(2)), list(a.optJSONArray(3)), list(a.optJSONArray(4)), list(a.optJSONArray(5)))

    @Synchronized operator fun get(key: String): Row? = rows[key]
    @Synchronized fun put(key: String, row: Row) { rows[key] = row; while (rows.size > max) rows.remove(rows.keys.first()) }
    @Synchronized fun save() {
        val o = JSONObject()
        for ((k, r) in rows) o.put(k, JSONObject().apply {
            r.tags?.let { t -> put("t", JSONArray().put(t.released).put(JSONArray(t.composers)).put(JSONArray(t.lyricists)).put(JSONArray(t.producers)).put(JSONArray(t.labels)).put(JSONArray(t.artists))) }
            r.from?.let { put("f", it) }; r.album?.let { put("a", it) }
        })
        try { val part = java.io.File(file.path + ".part"); part.writeText(o.toString()); if (!part.renameTo(file)) { file.delete(); part.renameTo(file) } } catch (_: Exception) { }
    }
}

/** One song's tags, asked of Jellyfin once per song while Song info shows it (the song on screen: Visible priority) or it is saved offline, and kept ([KeptInfo]). */
object SongTagsStore {
    private val jfId = Regex("/Audio/([0-9a-fA-F]{32})/stream")
    @Volatile private var kept: KeptInfo? = null
    private fun kept(app: com.ipodemu.App): KeptInfo = kept ?: synchronized(this) { kept ?: KeptInfo(java.io.File(app.filesDir, "song-info.json")).also { kept = it } }

    fun cached(t: Track): SongTags? = kept?.get(t.path)?.tags
    /** Where it came from, as last heard from FLACie Web. */
    suspend fun from(app: com.ipodemu.App, t: Track): String? = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { kept(app)[t.path]?.from }
    suspend fun keepFrom(app: com.ipodemu.App, t: Track, from: String) = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
        val k = kept(app); val was = k[t.path]
        if (was != null && was.from != from) { k.put(t.path, was.copy(from = from)); k.save() }
    }
    /** The album a song filed on a compilation really belongs to (the web's "Album" over "Filed under"), from the catalogue, once. */
    suspend fun album(app: com.ipodemu.App, t: Track): String? = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
        // a song with no album at all is looked up the same way, unless a copy in the library or the chosen match knows it (3b6)
        if (!isCompilation(t) && (t.album.isNotEmpty() || !t.isMusic || LiveRadio.isLive(t) || InfoLines.known(t, app.library.copiesOf(t.title, t.artist), app.mb.overlay.get(app.mb.keyOf(t))?.album.orEmpty(), 0).album.isNotEmpty())) return@withContext null
        val k = kept(app)
        k[t.path]?.album ?: try {
            SearchLayout.originalAlbum(t, WebCatalog.songs("${t.title} ${t.artist}").map { Triple(it.title, it.artist, it.album) })
                ?.also { a -> k.put(t.path, (k[t.path] ?: return@also).copy(album = a)); k.save() }
        } catch (_: Exception) { null }
    }

    suspend fun get(app: com.ipodemu.App, t: Track): SongTags? = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { ask(app, t) }
    private suspend fun ask(app: com.ipodemu.App, t: Track): SongTags? {
        val k = kept(app)
        k[t.path]?.let { return it.tags }
        val p = app.prefs
        if (p.jellyfinUrl.isBlank() || p.jellyfinApiKey.isBlank()) return null
        val id = jfId.find(t.path)?.groupValues?.get(1)
            ?: app.library.jellyfinByKey()[t.matchKey]?.let { jfId.find(it.path)?.groupValues?.get(1) } ?: return null
        val tags = try {
            val r = JellyfinNet.get("${p.jellyfinUrl.trimEnd('/')}/Items?Ids=$id&Fields=People,Studios,PremiereDate", p.jellyfinApiKey, Priority.VISIBLE, "tags")
            if (!r.ok) return null
            org.json.JSONObject(r.text).optJSONArray("Items")?.optJSONObject(0)?.let { SongTags.parse(it) }
        } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) { return null }
        k.put(t.path, KeptInfo.Row(tags)); k.save()
        return tags
    }
}
