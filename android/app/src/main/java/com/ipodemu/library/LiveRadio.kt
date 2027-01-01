package com.ipodemu.library

import org.json.JSONArray
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

/**
 * Real live radio (owner, 12 Dec: "…"), the web's LiveRadio.cs:
 * the free radio-browser.info directory, the device's own country first (its language setting: no GPS, no IP look-up), then the most liked;
 * filters for genre, language and name. The phone plays a station's own address.
 */
object LiveRadio {
    data class Station(val id: String, val name: String, val url: String, val favicon: String, val tags: List<String>, val country: String,
                       val countryCode: String, val language: String, val codec: String, val bitrate: Int, val votes: Int) {
        val quality: String get() = (if (codec.isNotEmpty()) codec.uppercase() else "") + (if (bitrate > 0) (if (codec.isNotEmpty()) " " else "") + "$bitrate kbps" else "")
    }

    const val ALBUM = "DAB radio"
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
            // a stream on a country's own address beats a wrong label (the UK's KISS Dance is filed under Mexico, owner 13 Dec)
            var cc = s("countrycode").uppercase(); var country = plainCountry(s("country"))
            val ac = addressCountry(url)
            if (ac.isNotEmpty() && ac != cc) { cc = ac; country = countryName(ac) }
            res += Station(id, name, url, s("favicon"), tags, country, cc, s("language"), s("codec"), e.optInt("bitrate", 0), e.optInt("votes", 0))
        }
        return res
    }

    fun order(s: List<Station>, country: String?): List<Station> =
        s.sortedWith(compareByDescending<Station> { !country.isNullOrEmpty() && (it.countryCode.equals(country, true) || addressCountry(it.url).equals(country, true)) }.thenByDescending { it.votes })

    // two-letter endings sold worldwide as words (.fm for radio, .tv, .io ...), not a country's (the web's LiveRadio.NotCountries)
    private val notCountries = setOf("fm", "am", "tv", "io", "me", "co", "ly", "to", "cc", "ws", "la", "nu", "gg", "ai", "dj", "gs", "mu", "sh", "st", "vc", "eu")

    /** The country of a stream's web address ("uk" is GB), "" when its ending is not a country's (owner, 13 Dec: KISS Dance UK on .co.uk). */
    fun addressCountry(url: String): String {
        val host = try { java.net.URI(url.trim()).host } catch (_: Exception) { null } ?: return ""
        val tld = host.substringAfterLast('.').lowercase()
        if (tld.length != 2 || !tld.all { it in 'a'..'z' } || tld in notCountries) return ""
        return if (tld == "uk") "GB" else tld.uppercase()
    }

    private fun countryName(code: String): String =
        if (code == "GB") "United Kingdom" else java.util.Locale("", code).getDisplayCountry(java.util.Locale.ENGLISH).ifEmpty { code }

    /** The song on air, as the server's /now says it (owner, 13 Dec: "…"). */
    data class OnAir(val artist: String, val title: String, val artUrl: String = "",
                     /** "song", "ad", "jingle", "talk", or "" (nothing named, not known why). */
                     val on: String = "",
                     /** Seconds of this phone's own stream: where the song began (null: not known), where the naming stopped, where what is heard changes next. */
                     val songAt: Double? = null, val quietAt: Double? = null, val nextAt: Double? = null,
                     /** An advert is on, or about to be heard. */
                     val adNext: Boolean = false,
                     /** Seconds with no song named before it is an ad break, on a station that doesn't mark them (the server learns each station's habit). */
                     val wait: Double = 25.0) {
        /** Said in place of a song's name (owner, 16 Dec: "…"); null while a song is on, or with nothing sure to say. */
        val says: String? get() = if (title.isNotBlank()) null else when (on) { "ad" -> "Ad break"; "jingle" -> "Jingle"; "talk" -> "Presenter talking"; else -> null }
    }

    /** "Artist - Song" as a station sends it, split at the first " - "; no artist when it has none (a slogan or the station's name). */
    fun splitOnAir(on: String): OnAir? {
        val s = on.trim(); if (s.isEmpty()) return null
        val i = s.indexOf(" - ")
        return if (i <= 0) OnAir("", s) else OnAir(s.substring(0, i).trim(), s.substring(i + 3).trim())
    }

    /** GET /api/radio/live/{id}/now: {"artist","title"}, or nothing (204) when the station hasn't said. */
    fun parseNow(json: String): OnAir? = try {
        val o = org.json.JSONObject(json)
        val a = o.optString("artist").trim(); val t = o.optString("title").trim()
        fun secs(k: String) = if (o.isNull(k)) null else o.optDouble(k).takeIf { !it.isNaN() }
        val on = o.optString("on"); val quiet = secs("quietAt")
        if (t.isEmpty() && on.isEmpty() && quiet == null) null
        else OnAir(a, t, o.optString("artUrl").trim().takeIf { it.startsWith("https://") } ?: "", on, secs("songAt"), quiet, secs("nextAt"), o.optBoolean("adNext"), secs("wait")?.coerceIn(5.0, 60.0) ?: 25.0)
    } catch (_: Exception) { null }

    /** "AAC 127 kbps" back into codec and bitrate (the server's listing says quality in words). */
    fun splitQuality(q: String): Pair<String, Int> {
        val w = q.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }
        val k = w.indexOfFirst { it.equals("kbps", true) }
        val rate = if (k > 0) w[k - 1].toIntOrNull() ?: 0 else 0
        val codec = w.filterIndexed { i, x -> !(k >= 0 && (i == k || i == k - 1)) && x.toIntOrNull() == null }.joinToString(" ")
        return codec to rate
    }

    /** The most stations one ask of what plays now may name. */
    const val PLAYING_MAX = 80
    private fun song(o: org.json.JSONObject?): StationSong? {
        fun s(k: String) = if (o == null || o.isNull(k)) "" else o.optString(k).trim()
        return if (s("title").isEmpty() || s("artist").isEmpty()) null else StationSong(s("artist"), s("title"), s("artUrl").takeIf { it.startsWith("https://") } ?: "", o!!.optInt("ago", 0))
    }
    /** GET /api/radio/playing: what stations play now, by id; one that can't be told is not in it (4l9). */
    fun parsePlaying(json: String): Map<String, StationSong> {
        val o = try { org.json.JSONObject(json) } catch (_: Exception) { return emptyMap() }
        return o.keys().asSequence().mapNotNull { k -> song(o.optJSONObject(k))?.let { k to it } }.toMap()
    }
    /** GET /api/radio/live/{id}/was: the songs a station had on before, the latest first. */
    fun parseWas(json: String): List<StationSong> {
        val a = try { JSONArray(json) } catch (_: Exception) { return emptyList() }
        return (0 until a.length()).mapNotNull { song(a.optJSONObject(it)) }
    }
    /** How long ago, in words (the web's StationHistory.AgoWords). */
    fun agoWords(minutes: Int): String = when { minutes <= 0 -> "just now"; minutes == 1 -> "1 minute ago"; minutes < 60 -> "$minutes minutes ago"; minutes < 120 -> "1 hour ago"; else -> "${minutes / 60} hours ago" }

    /** The server's station lists (GET /api/radio/live and /api/radio/saved, camelCase), and the phone's own copy of saved stations ([toJson]). */
    fun parseStations(json: String): List<Station> {
        val a = try { JSONArray(json) } catch (_: Exception) { return emptyList() }
        return (0 until a.length()).mapNotNull { i ->
            val o = a.optJSONObject(i) ?: return@mapNotNull null
            fun s(k: String) = if (o.isNull(k)) "" else o.optString(k, "").trim()
            val id = s("id"); val url = s("url")
            if (id.isEmpty() || url.isEmpty()) return@mapNotNull null
            val tags = o.optJSONArray("tags")?.let { t -> (0 until t.length()).map { t.optString(it).trim().lowercase() }.filter { it.isNotEmpty() } }
                ?: s("tags").split(',').map { it.trim().lowercase() }.filter { it.isNotEmpty() }
            var codec = s("codec"); var rate = o.optInt("bitrate", 0)
            if (codec.isEmpty() && rate == 0) splitQuality(s("quality")).let { codec = it.first; rate = it.second }
            Station(id, s("name").ifEmpty { id }, url, s("favicon"), tags, s("country"), s("countryCode").uppercase(), s("language"), codec, rate, o.optInt("votes", 0))
        }
    }

    fun toJson(stations: List<Station>): String = JSONArray().also { a ->
        for (x in stations) a.put(org.json.JSONObject().put("id", x.id).put("name", x.name).put("url", x.url).put("favicon", x.favicon).put("tags", JSONArray(x.tags))
            .put("country", x.country).put("countryCode", x.countryCode).put("language", x.language).put("codec", x.codec).put("bitrate", x.bitrate).put("votes", x.votes))
    }.toString()

    const val SERVER_PREFIX = "/api/radio/live/"

    /** The station's id from its address through the server ("…/api/radio/live/{id}"), null for anything else. */
    fun idOf(path: String): String? {
        val i = path.indexOf(SERVER_PREFIX); if (i < 0) return null
        return java.net.URLDecoder.decode(path.substring(i + SERVER_PREFIX.length).substringBefore('/').substringBefore('?'), "UTF-8").ifEmpty { null }
    }

    /** The address played: this player's own name ([key]) goes with it, so the server can say what this phone hears, not what another device of the account does. */
    fun streamUrl(path: String, key: String): String = if (idOf(path) == null || '?' in path) path else "$path?p=$key"

    /** The same address, telling the server how many seconds of the last connection were heard: it goes on from there (2c9). Only through the server. */
    fun streamFrom(url: String, atMs: Long, line: String, of: String, /** seconds kept behind the live moment; null: the server's own ([com.ipodemu.playback.LiveCushion]) */ keep: Double? = null): String = if (idOf(url) == null) url else url + (if ('?' in url) "&" else "?") + "r=" + line +
        (if (atMs <= 0) "" else "&at=" + java.lang.String.format(java.util.Locale.ROOT, "%.2f", atMs / 1000.0) + "&of=" + of) +
        (if (keep == null) "" else "&keep=" + java.lang.String.format(java.util.Locale.ROOT, "%.1f", keep))

    /** Stations the phone has listed this run, by id: the Info tab's Station section, and a station's own address when the server has forgotten it. */
    val known = java.util.concurrent.ConcurrentHashMap<String, Station>()
    fun remember(list: List<Station>) { for (x in list) known[x.id] = x }
    /** The station a live track plays (through the server or straight from its own address). */
    fun stationOf(t: Track): Station? = idOf(t.path)?.let { known[it] } ?: known.values.firstOrNull { it.url == t.path }

    /** What Now Playing shows for a live track: the song on air as the title and artist, its catalog cover; the station's name and logo when none. */
    fun display(t: Track, on: OnAir?, mine: ((String, String) -> Track?)? = null): Track {
        val station = stationName(t)
        on?.says?.let { return t.copy(title = it, origTitle = station) }
        if (on == null || on.title.isBlank()) return t
        if (on.artist.isBlank()) return t.copy(title = on.title, origTitle = station)
        // your own copy's cover first, when the library has the song: the cover lookup can find none (queue 1g2, as the web)
        val own = mine?.invoke(on.title, on.artist)?.artKey
        return t.copy(title = on.title, artist = on.artist, artKey = own ?: CoverLookup.key(on.artist, "", on.title) ?: t.artKey, origTitle = station)
    }

    /** The cover of the song on air for the station's own row: the one Now Playing shows; null with no song named, and the row keeps the station's picture. */
    fun songArt(t: Track, on: OnAir?, mine: ((String, String) -> Track?)? = null): String? =
        if (on == null || on.title.isBlank() || on.artist.isBlank()) null else display(t, on, mine).artKey?.takeIf { it != t.artKey }

    /** What is drawn where a live track's cover can't be found: the station's letter on its colour, with its [logo] over it (owner, 17 Dec, 2a2; as the web's Cover). */
    data class StandIn(val name: String, val logo: String)
    private val standIns = object : LinkedHashMap<String, StandIn>(32, .75f, true) { override fun removeEldestEntry(e: MutableMap.MutableEntry<String, StandIn>?) = size > 200 }
    fun standIn(artKey: String?): StandIn? = if (artKey == null) null else synchronized(standIns) { standIns[artKey] }
    /** [t] with a cover key that leads to its stand-in, also for a station with no logo of its own. Any other song as it is. [station]: the station's own track, whose cover is its logo. */
    fun withStandIn(t: Track, station: Track = t): Track {
        if (!isLive(t)) return t
        val name = stationName(t); val key = t.artKey ?: "live:$name"
        val logo = stationOf(t)?.favicon ?: station.artKey?.takeIf { it.startsWith("http") } ?: ""
        synchronized(standIns) { standIns[key] = StandIn(name, logo) }
        return if (t.artKey == null) t.copy(artKey = key) else t
    }

    /** The station's own name, also while [display] shows the song on air. */
    fun stationName(t: Track): String = t.origTitle.ifEmpty { t.title }
    /** The bar's second line on a station whose bar [title] is the song on air: its artist and the station, as on the web; "" when the title is not that song. (It named the song twice, and its artist had no room.) */
    fun underSong(title: String, on: OnAir?, station: String): String =
        if (on == null || on.title.isBlank() || !on.title.equals(title, true)) "" else listOf(on.artist, station).filter { it.isNotBlank() }.joinToString(" · ")
    /** As it is said: "KISS" of "KISS | The Beat Of The UK" ([com.ipodemu.playback.CarText.station]). */
    fun shortName(t: Track): String = com.ipodemu.playback.CarText.station(stationName(t))

    private fun words(x: String) = x.lowercase().split(nonAlnum).filter { it.isNotEmpty() }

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

    /**
     * A station as a song for the player: no length (it never ends), "Live radio" as the album. Through the server when there is one (owner, 13 Dec:
     * the server reads the song on air out of the stream for /now, and old Shoutcast servers the phone's player refuses play), else its own address.
     */
    fun asTrack(s: Station, webUrl: String = ""): Track = Track(path = if (webUrl.isBlank()) s.url else webUrl.trimEnd('/') + SERVER_PREFIX + URLEncoder.encode(s.id, "UTF-8"), title = s.name, artist = "DAB radio" + (if (s.country.isNotEmpty()) " · ${s.country}" else ""), album = ALBUM,
        albumArtist = ALBUM, genre = s.tags.firstOrNull() ?: "", trackNo = 0, discNo = 0, durationMs = 0, year = 0, isMusic = true,
        artKey = if (s.favicon.isNotEmpty()) s.favicon else null, mtime = System.currentTimeMillis(), size = 0, source = TrackSource.CLOUD)

    fun isLive(t: Track) = t.album == ALBUM && t.albumArtist == ALBUM && t.durationMs == 0L
    /** A queue item's address is a live stream (also before its Track is known): through the server, or a station the phone listed. */
    fun isLivePath(path: String) = path.contains(SERVER_PREFIX) || known.values.any { it.url == path }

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

    private fun words(x: String) = x.replace('-', ' ').replace('&', ' ').lowercase().split(nonAlnum).filter { it.isNotEmpty() }
    private fun cap(w: String) = w.replaceFirstChar { it.uppercase() }

    fun fromLibrary(query: String, songs: List<Track>, take: Int = 300): Station? {
        val q = words(query); if (q.isEmpty()) return null
        // a library has few artists, genres and albums beside its songs: each name is read once
        val seen = HashMap<String, Boolean>()
        fun has(f: String) = seen.getOrPut(f) { words(f).let { fw -> q.all { it in fw } } }
        val hits = songs.filter { !com.ipodemu.playback.SpeedPolicy.isLong(it.durationMs) }.filter { has(it.artist) || has(it.albumArtist) || has(it.genre) || has(it.album) }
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

    /** The stations as the server sends them ([parse] reads it back), for the phone's own copy (owner, 13 Dec). */
    fun toJson(stations: List<Station>): String = JSONArray().also { a ->
        for (s in stations) a.put(org.json.JSONObject().put("id", s.id).put("name", s.name).put("lists", s.lists).put("songs", JSONArray().also { ss ->
            for (x in s.songs) ss.put(org.json.JSONObject().put("title", x.title).put("artist", x.artist).put("durationMs", x.durationMs))
        }))
    }.toString()
}

/** A song a station plays or had on (4l9; the web's StationSong). [ago]: whole minutes since it was heard. */
data class StationSong(val artist: String, val title: String, val artUrl: String = "", val ago: Int = 0) {
    /** As a station's small line has it. */
    val words: String get() = "$title · $artist"
}
