package com.ipodemu.library

import org.json.JSONArray
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

/**
 * Real live radio (owner, 12 Dec: "real radio stations through radio-browser.info ... based on location ... but can filter"), the web's LiveRadio.cs:
 * the free radio-browser.info directory, the device's own country first (its language setting: no GPS, no IP look-up), then the most liked;
 * filters for genre, language and name. The phone plays a station's own address.
 */
object LiveRadio {
    data class Station(val id: String, val name: String, val url: String, val favicon: String, val tags: List<String>, val country: String,
                       val countryCode: String, val language: String, val codec: String, val bitrate: Int, val votes: Int) {
        val quality: String get() = (if (codec.isNotEmpty()) codec.uppercase() else "") + (if (bitrate > 0) (if (codec.isNotEmpty()) " " else "") + "$bitrate kbps" else "")
    }

    const val ALBUM = "Live radio"
    val genres = listOf("pop", "rock", "dance", "hip hop", "jazz", "classical", "indie", "electronic", "chill", "country", "news", "talk")

    fun parse(json: String): List<Station> {
        val res = ArrayList<Station>(); val names = HashSet<String>()
        val a = try { JSONArray(json) } catch (_: Exception) { return res }
        for (i in 0 until a.length()) {
            val e = a.optJSONObject(i) ?: continue
            fun s(k: String) = e.optString(k, "").trim()
            val id = s("stationuuid"); val name = s("name")
            val url = s("url_resolved").ifEmpty { s("url") }
            if (id.isEmpty() || name.isEmpty() || url.isEmpty() || e.optInt("lastcheckok", 0) != 1) continue
            if (!url.startsWith("http://", true) && !url.startsWith("https://", true)) continue
            if (e.optInt("hls", 0) == 1 || url.contains(".m3u", true) || url.endsWith(".pls", true)) continue
            if (!names.add(name.lowercase())) continue
            val tags = s("tags").split(',').map { it.trim().lowercase() }.filter { it.isNotEmpty() }.distinct()
            res += Station(id, name, url, s("favicon"), tags, plainCountry(s("country")), s("countrycode").uppercase(), s("language"), s("codec"), e.optInt("bitrate", 0), e.optInt("votes", 0))
        }
        return res
    }

    fun order(s: List<Station>, country: String?): List<Station> =
        s.sortedWith(compareByDescending<Station> { !country.isNullOrEmpty() && it.countryCode.equals(country, true) }.thenByDescending { it.votes })

    private fun words(x: String) = x.lowercase().split(Regex("[^\\p{L}\\p{N}]+")).filter { it.isNotEmpty() }

    fun filter(s: List<Station>, tag: String? = null, language: String? = null, query: String? = null): List<Station> = s.filter { x ->
        (tag.isNullOrBlank() || x.tags.any { it.equals(tag.trim(), true) }) &&
            (language.isNullOrBlank() || x.language.split(',').any { it.trim().equals(language.trim(), true) }) &&
            (query.isNullOrBlank() || words(query).all { w -> words(x.name).any { it.startsWith(w) } || x.name.contains(w, true) })
    }

    fun countryFromLocale(locale: String?): String =
        locale?.replace('_', '-')?.split('-')?.drop(1)?.firstOrNull { it.length == 2 && it.all(Char::isLetter) }?.uppercase() ?: ""

    private fun enc(s: String) = URLEncoder.encode(s, "UTF-8").replace("+", "%20")

    fun searchPath(country: String?, tag: String? = null, name: String? = null, limit: Int = 120): String {
        val q = mutableListOf("hidebroken=true", "order=votes", "reverse=true", "limit=$limit")
        if (!country.isNullOrEmpty()) q += "countrycode=" + enc(country.uppercase())
        if (!tag.isNullOrBlank()) q += "tag=" + enc(tag.trim().lowercase())
        if (!name.isNullOrBlank()) q += "name=" + enc(name.trim())
        return "/json/stations/search?" + q.joinToString("&")
    }

    /** A station as a song for the player: its own address, no length (it never ends), "Live radio" as the album. */
    fun asTrack(s: Station): Track = Track(path = s.url, title = s.name, artist = "Live radio" + (if (s.country.isNotEmpty()) " · ${s.country}" else ""), album = ALBUM,
        albumArtist = ALBUM, genre = s.tags.firstOrNull() ?: "", trackNo = 0, discNo = 0, durationMs = 0, year = 0, isMusic = true,
        artKey = if (s.favicon.isNotEmpty()) s.favicon else null, mtime = System.currentTimeMillis(), size = 0, source = TrackSource.CLOUD)

    fun isLive(t: Track) = t.album == ALBUM && t.albumArtist == ALBUM && t.durationMs == 0L

    fun plainCountry(c: String) = when (c) {
        "The United Kingdom Of Great Britain And Northern Ireland" -> "United Kingdom"
        "The United States Of America" -> "United States"
        "The Russian Federation" -> "Russia"
        "Korea, Republic Of", "The Republic Of Korea" -> "South Korea"
        else -> if (c.startsWith("The ")) c.substring(4) else c
    }

    private const val DIRECTORY = "https://all.api.radio-browser.info"

    /** The directory's stations (on a background thread): near you first; for a genre or name with too few near you, the world's too. */
    fun fetch(country: String?, tag: String?, name: String?): List<Station> {
        fun get(path: String): List<Station> {
            val c = URL(DIRECTORY + path).openConnection() as HttpURLConnection
            c.connectTimeout = 8_000; c.readTimeout = 12_000; c.setRequestProperty("User-Agent", "FLACie/1.0")
            return try { parse(c.inputStream.bufferedReader().readText()) } finally { c.disconnect() }
        }
        var found = get(searchPath(country, tag, name))
        if (!country.isNullOrEmpty() && found.size < 12 && (!tag.isNullOrBlank() || !name.isNullOrBlank()))
            found = found + get(searchPath(null, tag, name, 80)).filter { x -> found.none { it.id == x.id } }
        return order(found, country)
    }
}

/** Themed stations (the web's RadioStations.cs): from the server's playlists where there is one, else from the library alone. */
object RadioStations {
    data class Song(val title: String, val artist: String, val durationMs: Long)
    data class Station(val id: String, val name: String, val lists: Int, val songs: List<Song>)

    private fun words(x: String) = x.replace('-', ' ').replace('&', ' ').lowercase().split(Regex("[^\\p{L}\\p{N}]+")).filter { it.isNotEmpty() }
    private fun cap(w: String) = w.replaceFirstChar { it.uppercase() }

    fun fromLibrary(query: String, songs: List<Track>, take: Int = 300): Station? {
        val q = words(query); if (q.isEmpty()) return null
        fun has(f: String) = words(f).let { fw -> q.all { it in fw } }
        val hits = songs.filter { has(it.artist) || has(it.albumArtist) || has(it.genre) || has(it.album) }
        if (hits.isEmpty()) return null
        val groups = hits.groupBy { it.artist }.values.map { g -> g.sortedBy { (it.title.lowercase() + "|" + it.artist.lowercase()).hashCode().toUInt() } }.sortedByDescending { it.size }
        val res = ArrayList<Song>()
        var i = 0
        while (res.size < take && groups.any { i < it.size }) { for (g in groups) if (i < g.size && res.size < take) res += Song(g[i].title, g[i].artist, g[i].durationMs); i++ }
        return Station("radio:" + q.joinToString("-"), q.joinToString(" ") { cap(it) } + " Radio", 0, res)
    }

    fun parse(json: String): List<Station> = try {
        val a = JSONArray(json)
        (0 until a.length()).mapNotNull { i ->
            val o = a.optJSONObject(i) ?: return@mapNotNull null
            val ss = o.optJSONArray("songs") ?: JSONArray()
            Station(o.optString("id"), o.optString("name"), o.optInt("lists"), (0 until ss.length()).mapNotNull { j -> ss.optJSONObject(j)?.let { Song(it.optString("title"), it.optString("artist"), it.optLong("durationMs")) } })
        }
    } catch (_: Exception) { emptyList() }
}
