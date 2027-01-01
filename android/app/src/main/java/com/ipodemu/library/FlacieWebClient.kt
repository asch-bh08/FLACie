package com.ipodemu.library

import com.ipodemu.Prefs
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Hands playlist files to FLACie Web, which does all the searching and downloading on the server (nothing is downloaded to the phone), and asks
 * how far it got. The phone proves who it is with its Jellyfin token and says which Jellyfin it uses; the server's address comes from the shared
 * account profile (FLACie Web writes it there when you open it in a browser).
 */
class FlacieWebClient(private val prefs: Prefs) {
    class Job(val id: String, val file: String, val state: String, val total: Int, val done: Int, val failed: Int, val note: String?, val createdMs: Long = 0L,
        /** The playlists it made (their ids), so a playlist's page knows its import. */
        val playlists: List<String> = emptyList())

    /** One import's songs and how far each got, as its page on the web: [group] is coming, failed or have. */
    class ImportSong(val title: String, val artist: String, val album: String, val group: String, val says: String, val why: String?, val source: String?)
    class ImportSongs(val name: String, val playlist: String?, val songs: List<ImportSong>) { fun of(group: String) = songs.filter { it.group == group } }

    val available: Boolean get() = prefs.flacieWebUrl.isNotBlank() && prefs.hasJellyfinAccount

    private fun open(path: String, method: String): HttpURLConnection {
        val c = URL(prefs.flacieWebUrl.trimEnd('/') + path).openConnection() as HttpURLConnection
        c.requestMethod = method; c.connectTimeout = 10_000; c.readTimeout = 60_000
        c.setRequestProperty("X-Emby-Token", prefs.accountToken)
        c.setRequestProperty("X-Jellyfin-Server", prefs.accountServer.trimEnd('/'))
        return c
    }

    private fun parse(o: JSONObject) = Job(o.optString("id"), o.optString("file"), o.optString("state"), o.optInt("total"), o.optInt("done"), o.optInt("failed"), o.optString("note").takeIf { it.isNotBlank() && it != "null" }, LinkImport.createdMs(o.optString("created")),
        o.optJSONArray("lists")?.let { l -> List(l.length()) { l.getJSONObject(it).let { x -> if (x.isNull("playlist")) "" else x.optString("playlist") } }.filter { it.isNotBlank() } } ?: emptyList())

    /** Sends the file; returns the new job, or throws with the server's message. */
    fun submit(name: String, bytes: ByteArray, replace: Boolean = false): Job {
        val c = open("/api/import?name=" + java.net.URLEncoder.encode(name, "UTF-8") + (if (replace) "&replace=true" else ""), "POST")
        c.doOutput = true; c.setRequestProperty("Content-Type", "application/octet-stream"); c.setFixedLengthStreamingMode(bytes.size)
        try {
            c.outputStream.use { it.write(bytes) }
            val code = c.responseCode
            val text = (if (code in 200..299) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
            if (code == 401) throw java.io.IOException("FLACie Web doesn't know this account. Open FLACie Web in a browser once, signed in to the same Jellyfin.")
            if (code !in 200..299) throw java.io.IOException(try { JSONObject(text).optString("error") } catch (_: Exception) { "" }.ifBlank { "HTTP $code" })
            return parse(JSONObject(text))
        } finally { c.disconnect() }
    }

    /**
     * 1y7: a listening history exported from Spotify, YouTube Music, Last.fm or Apple Music (the file, or the zip it came in). The server reads it,
     * adds the plays of songs it has to this account's history and answers in words, the same as FLACie Web's Settings says them.
     */
    fun tasteImport(name: String, bytes: ByteArray): String {
        val c = open("/api/taste/import?name=" + java.net.URLEncoder.encode(name, "UTF-8"), "POST")
        c.doOutput = true; c.setRequestProperty("Content-Type", "application/octet-stream"); c.setFixedLengthStreamingMode(bytes.size)
        try {
            c.outputStream.use { it.write(bytes) }
            val code = c.responseCode
            val text = (if (code in 200..299) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
            if (code == 401) throw java.io.IOException("FLACie Web doesn't know this account. Open FLACie Web in a browser once, signed in to the same Jellyfin.")
            val says = try { JSONObject(text).let { it.optString("says").ifBlank { it.optString("error") } } } catch (_: Exception) { "" }
            if (code !in 200..299) throw java.io.IOException(says.ifBlank { "HTTP $code" })
            return says
        } finally { c.disconnect() }
    }

    /** The server's own settings and storage, the same numbers as FLACie Web's Settings page. [downloads]: the server downloads at all (its Dashboard's
     *  "Allow downloads"); [bulk]: this person may import playlist files there. A server from before those switches didn't send them, and it downloaded. */
    data class ServerSettings(
        val admin: Boolean, val prefetch: Boolean, val minFreeGb: Int, val chartsOn: Boolean, val lists: List<Int>, val perList: Int, val lastRun: String, val lastNote: String,
        val available: List<Pair<Int, String>>, val musicFree: Long, val musicTotal: Long, val nasSongs: Int, val nasBytes: Long,
        val downloads: Boolean = true, val bulk: Boolean = true,
        // recommended songs fetched on their own (owner, 1 Dec); a server from before says nothing, read as on
        val forYouOn: Boolean = true, val forYouPerDay: Int = 10, val forYouNote: String = "",
        /** What to know before downloads stop for want of room, in the server's words; empty with plenty of room (3s4, 24 Dec). */
        val musicLow: String = "",
    )

    companion object {
        fun parseSettings(t: String): ServerSettings {
            val o = JSONObject(t); val ch = o.getJSONObject("charts"); val st = o.getJSONObject("storage")
            val av = o.getJSONArray("available"); val ls = ch.getJSONArray("lists")
            return ServerSettings(o.optBoolean("admin"), o.optBoolean("prefetch"), o.optInt("minFreeGb"), ch.optBoolean("enabled"), List(ls.length()) { ls.getInt(it) }, ch.optInt("perList", 10),
                ch.optString("lastRun").takeIf { it != "null" } ?: "", ch.optString("lastNote").takeIf { it != "null" } ?: "",
                List(av.length()) { av.getJSONObject(it).let { a -> a.getInt("id") to a.getString("name") } },
                st.optLong("musicFree", -1), st.optLong("musicTotal", -1), st.optInt("nasSongs"), st.optLong("nasBytes"),
                o.optBoolean("downloads", true), o.optBoolean("bulk", true),
                o.optJSONObject("forYou")?.optBoolean("enabled", true) ?: true, o.optJSONObject("forYou")?.optInt("perDay", 10) ?: 10,
                o.optJSONObject("forYou")?.optString("lastNote")?.takeIf { it != "null" } ?: "",
                st.optString("low").takeIf { it != "null" } ?: "")
        }
        fun parseImportSongs(t: String): ImportSongs {
            val o = JSONObject(t); val a = o.optJSONArray("songs") ?: JSONArray()
            return ImportSongs(o.optString("name"), text(o, "playlist"), List(a.length()) { a.getJSONObject(it).let { x ->
                ImportSong(x.optString("title"), x.optString("artist"), text(x, "album") ?: "", x.optString("group"), x.optString("says"), text(x, "why"), text(x, "source")) } })
        }
        private fun text(o: JSONObject, k: String): String? = if (o.isNull(k)) null else o.optString(k).takeIf { it.isNotBlank() }
        fun parseStarted(t: String): String = text(JSONObject(t), "id") ?: throw java.io.IOException("FLACie Web did not start the download")
        fun parseJobStatus(t: String): JobStatus = JSONObject(t).let { JobStatus(it.optString("stage"), it.optString("message"), text(it, "source"), it.optBoolean("done"), it.optBoolean("failed"), text(it, "path"), text(it, "format")) }
    }
    class AccountStats(val songs: Int, val albums: Int, val artists: Int, val playlists: Int, val favourites: Int, val admin: Boolean = false)
    class ChartSong(val rank: Int, val title: String, val artist: String, val art: String?)

    // ---- the remix studio (parity list 1j: "Make a version…", as the web's song menu) ----
    class RemixStyle(val id: String, val name: String, val about: String)
    class RemixStatus(val words: String, val done: Boolean, val failed: Boolean)
    /** The styles, or an empty list when this server cannot make versions. */
    fun remixStyles(): List<RemixStyle> {
        if (!available) return emptyList()
        val o = JSONObject(send("/api/remix/styles", "GET"))
        if (!o.optBoolean("ready")) return emptyList()
        val a = o.optJSONArray("styles") ?: return emptyList()
        return (0 until a.length()).map { a.getJSONObject(it) }.map { RemixStyle(it.optString("id"), it.optString("name"), it.optString("about")) }
    }
    /** Hum to search works on this server (its helper answers). A server from before it said so is taken at its word, as it always was. Blocking. */
    fun humReady(): Boolean = available && try { JSONObject(send("/api/extras", "GET")).optBoolean("hum", true) } catch (_: Exception) { true }
    /** Starts a version of the song (its Jellyfin [item]); [preview]: just the 10 s. Returns the job id. */
    fun remixStart(item: String, style: String, preview: Boolean): String =
        JSONObject(send("/api/remix", "POST", JSONObject().put("item", item).put("style", style).put("preview", preview).toString())).optString("id").ifEmpty { throw java.io.IOException("no id") }
    fun remixStatus(id: String): RemixStatus = JSONObject(send("/api/remix/" + java.net.URLEncoder.encode(id, "UTF-8"), "GET")).let {
        RemixStatus(if (it.isNull("words")) "" else it.optString("words"), it.optBoolean("done"), it.optBoolean("failed"))
    }

    /** One call; a read (GET) that fails on the way is tried again at most twice ([WebRetry]: the server restarting, a weak signal, a busy server). */
    /** Where this song's file came from, in the web Info panel's words ("Came from"), or null when the server can't say. */
    fun origin(path: String): String? = try {
        val o = JSONObject(send("/api/origin?path=" + java.net.URLEncoder.encode(path, "UTF-8"), "GET"))
        val at = o.optString("at").takeIf { it.isNotEmpty() && it != "null" }?.let { try { java.time.Instant.parse(if (it.endsWith("Z") || it.contains('+')) it else it + "Z").toEpochMilli() } catch (_: Exception) { null } }
        OriginLine.text(o.optString("origin"), o.optString("source"), at?.let { OriginLine.ago(it) })
    } catch (_: Exception) { null }

    /** FLACie Web answers at all (its /healthz; a refusal is still an answer): for Home's "Can't reach FLACie. Still trying…". */
    fun reachable(): Boolean = try { once("/healthz", "GET", null); true } catch (_: WebRetry.Refused) { true } catch (_: WebRetry.HttpStatus) { true } catch (_: Exception) { false }

    /** The line to FLACie Web works right now: any answer within [ms]. The connection is one the phone kept open, when there is one: without an answer it is
     *  closed, with one it is kept (read to its end) for whoever asks next (live radio, LiveReconnect.askLine). */
    fun answersWithin(ms: Int): Boolean = try {
        val c = open("/healthz", "GET"); c.connectTimeout = ms; c.readTimeout = ms
        try { (if (c.responseCode < 400) c.inputStream else c.errorStream)?.use { it.readBytes() }; true } finally { c.disconnect() }
    } catch (_: Exception) { false }

    private fun send(path: String, method: String, body: String? = null): String =
        if (method == "GET" && body == null) WebRetry.run { once(path, method, null) } else once(path, method, body)

    private fun once(path: String, method: String, body: String?): String {
        val c = open(path, method)
        try {
            if (body != null) { val b = body.toByteArray(); c.doOutput = true; c.setRequestProperty("Content-Type", "application/json"); c.setFixedLengthStreamingMode(b.size); c.outputStream.use { it.write(b) } }
            return answer(c)
        } finally { c.disconnect() }
    }

    /** What the server said, or why it did not. */
    private fun answer(c: HttpURLConnection): String {
        val code = c.responseCode
        if (code == 401) throw WebRetry.Refused("FLACie Web doesn't know this account. Open FLACie Web in a browser once, signed in to the same Jellyfin.")
        // "HTTP 429" and the like: FriendlyError turns it into words ("The server is busy just now ..."), WebRetry decides whether to ask again
        if (code !in 200..299) throw WebRetry.HttpStatus(code, c.getHeaderField("Retry-After")?.trim()?.toLongOrNull())
        return c.inputStream.bufferedReader().use { it.readText() }
    }

    /** How a download job stands on the server (`GET /api/download/{id}`). [path] and [format] are set once it is done. */
    class JobStatus(val stage: String, val message: String, val source: String?, val done: Boolean, val failed: Boolean, val path: String?, val format: String?)
    /** The server answered and said no (not allowed, too many downloads...): its words are shown, and the phone does not try the same download itself. */
    class Refused(message: String) : java.io.IOException(message)
    /** The server has no such job (it was restarted, or the id is not this person's). */
    class JobGone : java.io.IOException("FLACie Web lost track of this download")


    /**
     * Asks FLACie Web to download one song (`POST /api/download`); returns the job id to follow with [downloadStatus]. [mode] is "quick" (the quickest
     * playable copy, upgraded later) or "hires" (Hi-Res only, quick as the fallback). Throws [Refused] when the server answers no, and any other
     * IOException when it can't be reached or is broken, which tells the caller to download on the phone instead.
     */
    /** [artUrl]: the cover search showed it with, which stays its cover once it is downloaded. */
    /** Tap-to-ear: true when FLACie Web has a stream link for the song (it answers within about 2 s, or no). */
    fun hasStream(artist: String, title: String, durationMs: Long, url: String = ""): TapToEar.Info? {
        if (!available) return null
        return linkOn(streamLink(artist, title, durationMs, url))
    }

    /**
     * [hasStream] for search's ask-ahead (cold tap, 9 Dec): when its coroutine is cancelled (the row scrolled away, new results) the connection is
     * closed at once, so FLACie Web drops the look-up too unless a tap is waiting on it. A blocking read would otherwise run on to its timeout.
     */
    suspend fun hasStreamOrStop(artist: String, title: String, durationMs: Long, url: String = ""): TapToEar.Info? {
        if (!available) return null
        return kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
            val c = streamLink(artist, title, durationMs, url)
            val h = coroutineContext[kotlinx.coroutines.Job]?.invokeOnCompletion { c.disconnect() }
            try { linkOn(c) } finally { h?.dispose() }
        }
    }

    private fun streamLink(artist: String, title: String, durationMs: Long, url: String) =
        open("/api/stream/link?" + TapToEar.query(artist, title, durationMs, url), "GET").apply { connectTimeout = 2_000; readTimeout = 2_500 }

    private fun linkOn(c: HttpURLConnection): TapToEar.Info? =
        try { if (c.responseCode == 200) TapToEar.parseInfo(c.inputStream.bufferedReader().readText()) ?: TapToEar.Info("", "", 0) else null } catch (_: Exception) { null } finally { c.disconnect() }

    fun startDownload(artist: String, title: String, album: String, durationMs: Long, mode: String, artUrl: String? = null, /** one of an album's missing songs: it waits its turn there (4x1) */ list: Boolean = false): String {
        val c = open("/api/download", "POST")
        c.connectTimeout = 6_000; c.readTimeout = 20_000
        try {
            val b = JSONObject().put("artist", artist).put("title", title).put("album", album).put("durationMs", durationMs).put("mode", mode).apply { if (artUrl != null) put("artUrl", artUrl); if (list) put("list", true) }.toString().toByteArray()
            c.doOutput = true; c.setRequestProperty("Content-Type", "application/json"); c.setFixedLengthStreamingMode(b.size)
            c.outputStream.use { it.write(b) }
            val code = c.responseCode
            val text = (if (code in 200..299) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
            if (code in 400..499 && code != 401 && code != 404 && code != 408) throw Refused(try { JSONObject(text).optString("error") } catch (_: Exception) { "" }.ifBlank { "FLACie Web said no (HTTP $code)" })
            if (code !in 200..299) throw java.io.IOException("HTTP $code")
            return parseStarted(text)
        } finally { c.disconnect() }
    }

    /** What a pasted music link names (`GET /api/link`, owner 11 Dec), or null when FLACie Web can't read it. */
    fun readLink(url: String): LinkAnswers.Answer? {
        // a FLACie share link of this server (/s/{id}): the shared songs as a list
        LinkAnswers.shareId(url, prefs.flacieWebUrl)?.let { id ->
            val c = open("/api/share/$id", "GET").apply { connectTimeout = 4_000; readTimeout = 10_000 }
            return try { if (c.responseCode == 200) LinkAnswers.parse(c.inputStream.bufferedReader().readText()) else null } finally { c.disconnect() }
        }
        val c = open("/api/link?url=" + java.net.URLEncoder.encode(url, "UTF-8"), "GET").apply { connectTimeout = 4_000; readTimeout = 10_000 }
        return try {
            val code = c.responseCode; if (code >= 500) throw java.io.IOException("HTTP $code")   // the server is there but not well: not the link's fault
            if (code == 200) LinkAnswers.parse(c.inputStream.bufferedReader().readText()) else null
        } finally { c.disconnect() }
    }

    /** Asks FLACie Web for the song at a SoundCloud or YouTube link (`POST /api/download {url}`, owner 8 Nov); returns the job id. Throws [Refused] on a no. */
    fun startLink(url: String): String {
        val c = open("/api/download", "POST")
        c.connectTimeout = 6_000; c.readTimeout = 20_000
        try {
            val b = JSONObject().put("url", url).toString().toByteArray()
            c.doOutput = true; c.setRequestProperty("Content-Type", "application/json"); c.setFixedLengthStreamingMode(b.size)
            c.outputStream.use { it.write(b) }
            val code = c.responseCode
            val text = (if (code in 200..299) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
            if (code in 400..499) throw Refused(try { JSONObject(text).optString("error") } catch (_: Exception) { "" }.ifBlank { "FLACie Web said no (HTTP $code)" })
            if (code !in 200..299) throw java.io.IOException("HTTP $code")
            return parseStarted(text)
        } finally { c.disconnect() }
    }

    /** How the job stands now; throws [JobGone] when the server doesn't know it. */
    fun downloadStatus(id: String): JobStatus {
        val c = open("/api/download/" + java.net.URLEncoder.encode(id, "UTF-8"), "GET")
        c.connectTimeout = 6_000; c.readTimeout = 15_000
        try {
            val code = c.responseCode
            if (code == 404) throw JobGone()
            if (code !in 200..299) throw java.io.IOException("HTTP $code")
            return parseJobStatus(c.inputStream.bufferedReader().use { it.readText() })
        } finally { c.disconnect() }
    }

    fun settings(): ServerSettings = parseSettings(send("/api/settings", "GET"))
    /** Sends only the fields given; returns the settings as the server now has them. */
    fun saveSettings(prefetch: Boolean? = null, minFreeGb: Int? = null, chartsOn: Boolean? = null, perList: Int? = null, lists: List<Int>? = null, forYou: Boolean? = null): ServerSettings {
        val o = JSONObject()
        forYou?.let { o.put("forYou", it) }
        prefetch?.let { o.put("prefetch", it) }; minFreeGb?.let { o.put("minFreeGb", it) }; chartsOn?.let { o.put("chartsEnabled", it) }; perList?.let { o.put("perList", it) }
        lists?.let { o.put("lists", JSONArray(it)) }
        return parseSettings(send("/api/settings", "POST", o.toString()))
    }
    /** The real format of every song the server has read, as the JSON the server sends (see [AudioFacts]). */
    fun audioFacts(known: String?): KeptTable.Answer? = table("/api/audiofacts", known)
    fun libraryFixes(known: String?): KeptTable.Answer? = table("/api/library/fixes", known)
    /** A whole table with the server's mark of it; null when it is still the [known] one (304). (Android asks for it packed, and unpacks it, by itself.) */
    private fun table(path: String, known: String?): KeptTable.Answer? = WebRetry.run {
        val c = open(path, "GET")
        try {
            if (known != null) c.setRequestProperty("If-None-Match", known)
            if (known != null && c.responseCode == HttpURLConnection.HTTP_NOT_MODIFIED) null else KeptTable.Answer(answer(c), c.getHeaderField("ETag"))
        } finally { c.disconnect() }
    }
    fun runCharts() { send("/api/charts/run", "POST", "{}") }

    /** Hands a batch of listening events to the account's log (see [ListenQueue]); throws when they were not taken. */
    fun listen(body: String) { send("/api/listen", "POST", body) }
    /** Playback problems for the server ([com.ipodemu.playback.Diag]). */
    fun diag(body: String) { send("/api/diag", "POST", body) }
    /** What the engine would play after these songs (the last is playing now). */
    fun recommendNext(session: List<String>, n: Int = 10): List<RecPick> =
        RecPick.parseNext(send("/api/recommend/next?n=$n&session=" + java.net.URLEncoder.encode(session.joinToString(","), "UTF-8"), "GET"))
    /** "Recommended songs" for a playlist ([id]: its Jellyfin id when it has one, else the app's own); [skip] steps to the next set. */
    fun recommendPlaylist(id: String, n: Int = PlaylistRecs.N, skip: Int = 0): List<PlaylistRecs.Pick> =
        PlaylistRecs.parse(send("/api/recommend/playlist?n=$n&skip=$skip&id=" + java.net.URLEncoder.encode(id, "UTF-8"), "GET"))
    /** SoundCloud's remixes, flips and edits for a search (GET /api/remixes, owner 6 Dec): [Remixes.asked] when the search names a version, so they
     *  lead the results; otherwise they sit under the song. A pick downloads with [startLink]. */
    fun remixes(q: String, offset: Int = 0): Remixes {
        // offset: the next page as the list is scrolled (owner, 10 Dec: "…")
        val o = JSONObject(send("/api/remixes?q=" + java.net.URLEncoder.encode(q.trim(), "UTF-8") + (if (offset > 0) "&offset=$offset" else ""), "GET"))
        val a = o.optJSONArray("remixes")
        val list = if (a == null) emptyList() else List(a.length()) { a.getJSONObject(it) }.map {
            Remix(it.optString("title"), it.optString("artist"), it.optString("url"), it.optString("artUrl").takeIf { u -> u.isNotEmpty() && u != "null" }, it.optLong("durationMs"), it.optString("genre"))
        }.filter { it.url.startsWith("https://soundcloud.com/") }
        return Remixes(o.optBoolean("asked"), list, o.optBoolean("more", false))
    }
    class Remix(val title: String, val artist: String, val url: String, val artUrl: String?, val durationMs: Long, val genre: String)
    class Remixes(val asked: Boolean, val list: List<Remix>, val more: Boolean = false, val next: Int = 30)
    /** Today's For You mixes, the ones the web shows ([DayMixes]). */
    fun recommendMixes(): List<DayMixes.Sent> = DayMixes.parse(send("/api/recommend/mixes", "GET"))
    /** Who made the playlists others share with this account: { "<Jellyfin playlist id>": "Dad" } ([ListMakers], 4k5). */
    fun listMakers(): String = send("/api/playlists/owners", "GET")

    /** Home's shelves as the engine builds them. */
    fun recommendHome(): List<RecPick.Shelf> = RecPick.parseHome(send("/api/recommend/home", "GET"))

    /** Ready-made playlists (MadeLists): the ones matching a search, one with its songs, and "Add to my playlists". */
    /** The web's Search playlists (its own and, when the server has them on, Spotify's, Deezer's and SoundCloud's). [kind] "playlists" with [genre] and
     *  [decade] is the web's Playlists filter: every list that matches. */
    fun madeSearch(q: String, kind: String = "", genre: String = "", decade: String = "", quick: Boolean = false): List<MadeLists.Summary> {
        fun e(s: String) = java.net.URLEncoder.encode(s.trim(), "UTF-8")
        // quick: only the lists the server has saved, answered at once
        return MadeLists.parseSearch(send("/api/made?q=" + e(q) + (if (quick) "&quick=1" else "") + (if (kind.isNotEmpty()) "&kind=" + e(kind) else "") + (if (genre.isNotEmpty()) "&genre=" + e(genre) else "") + (if (decade.isNotEmpty()) "&decade=" + e(decade) else ""), "GET"))
    }
    /** "Lists with <artist> in": lists the server has read that hold the artist's songs, each naming which. */
    fun featuring(artist: String): List<MadeLists.Summary> = MadeLists.parseSearch(send("/api/made/featuring?artist=" + java.net.URLEncoder.encode(artist.trim(), "UTF-8"), "GET"))
    fun made(id: String): MadeLists.Full = MadeLists.parseOne(send(MadeLists.path(id), "GET"))
    fun saveMade(id: String): MadeLists.Saved = MadeLists.parseSaved(send(MadeLists.path(id) + "/save", "POST", "{}"))

    /** What the server is downloading right now and the log of what it fetched for this account (searches on the web, Autoplay, charts, imports). */
    class ServerDownloads(val running: List<RunningRow>, val log: List<DownloadRecord>)
    class RunningRow(val id: String, val label: String, val kind: String, val startedAt: Long, val message: String, val current: String?, val artKey: String?)
    fun downloads(): ServerDownloads {
        val o = JSONObject(send("/api/downloads", "GET"))
        fun ms(s: String) = try { java.time.Instant.parse(s).toEpochMilli() } catch (_: Exception) { 0L }
        val run = o.optJSONArray("running")?.let { a -> List(a.length()) { a.getJSONObject(it).let { r ->
            RunningRow(r.optString("id"), r.optString("label"), r.optString("kind"), ms(r.optString("startedAt")), r.optString("message"), r.optString("current").takeIf { c -> c.isNotEmpty() && !r.isNull("current") }, r.optString("artKey").takeIf { c -> c.isNotEmpty() && !r.isNull("artKey") })
        } } } ?: emptyList()
        val log = o.optJSONArray("log")?.let { a -> List(a.length()) { a.getJSONObject(it).let { r ->
            DownloadRecord(r.optString("id"), r.optString("label"), r.optString("kind"), ms(r.optString("startedAt")), ms(r.optString("finishedAt")), r.optString("outcome") == "done",
                r.optString("source").takeIf { c -> c.isNotEmpty() && !r.isNull("source") }, r.optString("message"), r.optString("file").takeIf { c -> c.isNotEmpty() && !r.isNull("file") },
                r.optString("artKey").takeIf { c -> c.isNotEmpty() && !r.isNull("artKey") },
                r.optJSONArray("trail")?.let { t -> List(t.length()) { i -> t.getJSONObject(i).let { s -> TrailStep(ms(s.optString("at")), s.optString("source").takeIf { c -> c.isNotEmpty() && !s.isNull("source") }, s.optString("text"), s.optBoolean("miss")) } } } ?: emptyList(),
                "server")
        } } } ?: emptyList()
        return ServerDownloads(run, log)
    }
    /** Retry all: FLACie Web starts again the failed downloads it can (as its Downloads page does); returns how many. */
    fun retryAllDownloads(): Int = JSONObject(send("/api/downloads/retry", "POST", "{}")).optInt("retried")
    /**
     * Tells FLACie Web a download finished on this phone (`POST /api/downloaded`, the Jellyfin token in `X-Emby-Token` like `/api/played`).
     * [body] comes from [DownloadReport.json]. Returns the HTTP status; throws only when the server cannot be reached. Nothing is logged here.
     */
    fun reportDownloaded(body: String): Int {
        val c = open("/api/downloaded", "POST")
        c.connectTimeout = 5_000; c.readTimeout = 8_000
        try {
            val b = body.toByteArray()
            c.doOutput = true; c.setRequestProperty("Content-Type", "application/json"); c.setFixedLengthStreamingMode(b.size)
            c.outputStream.use { it.write(b) }
            return c.responseCode
        } finally { c.disconnect() }
    }

    // ---- the AI DJ (docs/spec/ai-dj.md): settings are the account's own, kept on the server, so the web and Windows follow them ------------------------
    fun djSettings(): com.ipodemu.playback.DjSettings = com.ipodemu.playback.DjSettings.parse(send("/api/dj/settings", "GET"))
    /** The shuffle rules told to the DJ, for the shuffle button (queue item 14). */
    /** The DJ helper's answer to "how do I ..." (2g5): the same list the web uses. */
    fun guide(q: String): JSONObject = JSONObject(send("/api/dj/guide?q=" + java.net.URLEncoder.encode(q, "UTF-8"), "GET"))
    fun shuffleRules(): com.ipodemu.playback.ShuffleRules = com.ipodemu.playback.ShuffleRules.parse(send("/api/dj/shuffle-rules", "GET"))
    /** Sends only the fields in [patch] (the GET shape's names); returns the settings as the server now has them. */
    fun saveDjSettings(patch: JSONObject): com.ipodemu.playback.DjSettings = com.ipodemu.playback.DjSettings.parse(send("/api/dj/settings", "POST", patch.toString()))
    /** A playlist's own switch: on, off, or null = no entry (it follows the rest). [id] is the Jellyfin playlist id when it has one, else the app's own. */
    fun setDjPlaylist(id: String, on: Boolean?): com.ipodemu.playback.DjSettings =
        saveDjSettings(JSONObject().put("playlist", JSONObject().put("id", id).put("on", on ?: JSONObject.NULL)))
    /**
     * Asks whether the DJ speaks before the next song ([body] from DjCoordinator.request). Null = say nothing; also when the server is slow or
     * unreachable (the DJ stays quiet, playback never waits for it).
     */
    /** [readMs]: how long the answer may take (the line is asked for well before its song: [com.ipodemu.playback.DjNextWait]). */
    fun djNext(body: String, readMs: Long = 10_000L): com.ipodemu.playback.DjCue? {
        val c = open("/api/dj/next", "POST")
        c.connectTimeout = 8_000; c.readTimeout = readMs.toInt()
        try {
            val b = body.toByteArray()
            c.doOutput = true; c.setRequestProperty("Content-Type", "application/json"); c.setFixedLengthStreamingMode(b.size)
            c.outputStream.use { it.write(b) }
            if (c.responseCode !in 200..299) return null
            return com.ipodemu.playback.DjCue.parse(c.inputStream.bufferedReader().use { it.readText() })
        } finally { c.disconnect() }
    }

    /** "Talk to the DJ": the recognised words ([body] from DjAskAnswer.body) to the server's one request reader. Null when it can't be reached in time. */
    fun djAsk(body: String, deadlineMs: Long = com.ipodemu.playback.DjAskGate.ASK_DEADLINE_MS): com.ipodemu.playback.DjAskAnswer? {
        val c = open("/api/dj/ask", "POST")
        // inside the phone's own deadline (DjAskGate): a weak signal is not waited out here, the phone answers by itself
        c.connectTimeout = com.ipodemu.playback.DjAskGate.CONNECT_MS.toInt(); c.readTimeout = deadlineMs.toInt()
        try {
            val b = body.toByteArray()
            c.doOutput = true; c.setRequestProperty("Content-Type", "application/json"); c.setFixedLengthStreamingMode(b.size)
            c.outputStream.use { it.write(b) }
            if (c.responseCode !in 200..299) return null
            return com.ipodemu.playback.DjAskAnswer.parse(c.inputStream.bufferedReader().use { it.readText() })
        } finally { c.disconnect() }
    }

    /** Whether a song fetched for a request has landed on the server (its server path), else null. */
    fun djLanded(artist: String, title: String): Boolean {
        val q = "artist=" + java.net.URLEncoder.encode(artist, "UTF-8") + "&title=" + java.net.URLEncoder.encode(title, "UTF-8")
        return JSONObject(send("/api/dj/ask/landed?$q", "GET")).optString("path").let { it.isNotBlank() && it != "null" }
    }

    fun account(): AccountStats =JSONObject(send("/api/account", "GET")).let { AccountStats(it.optInt("songs"), it.optInt("albums"), it.optInt("artists"), it.optInt("playlists"), it.optInt("favourites"), it.optBoolean("admin")) }

    /** A stamp of this account's playlists on FLACie Web: differs after any change made there (the phone polls it, see [PlaylistWatch]). */
    fun playlistsRev(): String = JSONObject(send("/api/playlists/rev", "GET")).optString("rev")
    /**
     * The open line to the account (`GET /api/account/wait`): answered at once when [rev] is not the account's stamp any more, else held by the server until
     * the account changes (up to 25 s). Returns the stamp. A server without it answers 404: [NoWait] (the phone then asks every few seconds).
     */
    fun waitRev(rev: String): String {
        val c = open("/api/account/wait?rev=" + java.net.URLEncoder.encode(rev, "UTF-8"), "GET")
        c.readTimeout = 40_000
        try {
            if (c.responseCode == 404) throw NoWait()
            if (c.responseCode !in 200..299) throw java.io.IOException("http ${c.responseCode}")
            return JSONObject(c.inputStream.bufferedReader().use { it.readText() }).optString("rev")
        } finally { c.disconnect() }
    }
    class NoWait : java.io.IOException("this FLACie Web has no open line")

    /** Invites (owner, 17 Dec, 2c6): who can be invited, sending one, the open line that answers when one arrives, and Not now. */
    fun people(): List<Person> = Invite.people(send("/api/people", "GET"))
    fun invite(to: String, kind: String, what: String, name: String): String =
        JSONObject(send("/api/invites", "POST", JSONObject().put("to", to).put("kind", kind).put("what", what).put("name", name).toString())).optString("sent")
    /** [hold]: how long the server may keep it open, in seconds ([InvitePace]). */
    fun waitInvites(seen: String, hold: Int = 25, held: (HttpURLConnection) -> Unit = {}): List<Invite> {
        val c = open("/api/invites/wait?hold=$hold&seen=" + java.net.URLEncoder.encode(seen, "UTF-8"), "GET")
        c.readTimeout = (hold + 15) * 1000; held(c)
        try {
            if (c.responseCode == 404) throw NoWait()
            if (c.responseCode !in 200..299) throw java.io.IOException("http ${c.responseCode}")
            return Invite.list(c.inputStream.bufferedReader().use { it.readText() })
        } finally { c.disconnect() }
    }
    /** Together (2h0): every invite waiting, and the jam or live station this account is on now (kind, what, name), if any. */
    fun together(): Pair<List<Invite>, Triple<String, String, String>?> {
        val body = send("/api/invites", "GET")
        val on = JSONObject(body).optJSONObject("on")?.let { Triple(it.optString("kind"), it.optString("what"), it.optString("name")) }?.takeIf { it.third.isNotBlank() }
        return Invite.list(body) to on
    }
    /** "Not now": it stays waiting on Together, only the notice goes. */
    fun seenInvite(id: String) { try { send("/api/invites/" + java.net.URLEncoder.encode(id, "UTF-8") + "/seen", "POST", "{}") } catch (_: java.io.IOException) { } }
    fun dismissInvite(id: String) { try { send("/api/invites/" + java.net.URLEncoder.encode(id, "UTF-8") + "/dismiss", "POST", "{}") } catch (_: java.io.IOException) { } }

    /** The phone saved the account (a favourite, a playlist): FLACie Web reads it again, so its open pages show the change at once. */
    fun accountChanged() { send("/api/account/changed", "POST", "{}") }

    /** Devices, "Where you were": every device's last day of play states (owner, 25 Nov). */
    fun where(): List<WhereYouWere.Device> = WhereYouWere.parse(send("/api/where", "GET"))
    fun whereOne(id: String): WhereYouWere.Full = WhereYouWere.parseOne(send("/api/where/" + java.net.URLEncoder.encode(id, "UTF-8"), "GET"))
    /** Where this phone is now; the server keeps it when it is new. */
    fun reportWhere(body: String) { send("/api/where", "POST", body) }

    /** A chart (0 = Top Songs; the ids come from [settings]), as the server read it from the public charts. */
    fun chart(id: Int): List<ChartSong> { val a = JSONArray(send("/api/charts/$id", "GET")); return List(a.length()) { a.getJSONObject(it).let { o -> ChartSong(o.optInt("rank"), o.optString("title"), o.optString("artist"), o.optString("art").takeIf { s -> s.isNotBlank() && s != "null" }) } } }

    fun jobs(): List<Job> {
        val a = JSONArray(send("/api/import", "GET"))
        return List(a.length()) { parse(a.getJSONObject(it)) }
    }

    /** One import's songs (its downloads page); null when the server no longer has it. */
    fun importSongs(id: String): ImportSongs? = try { parseImportSongs(send("/api/import/" + java.net.URLEncoder.encode(id, "UTF-8"), "GET")) }
        catch (e: WebRetry.HttpStatus) { if (e.code == 404) null else throw e }

    /** A one-time code to link an Echo ("my code is ..."), or null while Alexa is off on the server. */
    fun alexaCode(): String? = try { text(JSONObject(send("/api/alexa/phone-code", "POST", "{}")), "code") }
        catch (e: WebRetry.HttpStatus) { if (e.code == 404) null else throw e }

    /** The themed radio stations for a search (owner, 12 Dec, queue 0s): FLACie Web makes them from the playlists it finds. */
    fun radioStations(q: String): List<RadioStations.Station> = RadioStations.parse(send("/api/radio/stations?q=" + java.net.URLEncoder.encode(q, "UTF-8"), "GET"))

    /** Live radio through the server (owner, 13 Dec): its station list (so it knows them and plays them for the phone), the account's saved stations,
     *  and the song on air on one (null when the station hasn't said: a 204). */
    fun radioLive(country: String?, tag: String?, q: String?): List<LiveRadio.Station> {
        fun e(s: String?) = java.net.URLEncoder.encode(s?.trim() ?: "", "UTF-8")
        return LiveRadio.parseStations(send("/api/radio/live?country=${e(country)}&tag=${e(tag)}&q=${e(q)}", "GET"))
    }
    /** A region's local stations (owner, 13 Dec: "…"). */
    fun radioLocal(country: String, region: String): List<LiveRadio.Station> {
        fun e(s: String) = java.net.URLEncoder.encode(s.trim(), "UTF-8")
        return LiveRadio.parseStations(send("/api/radio/live?country=${e(country)}&region=${e(region)}", "GET"))
    }
    /** A country's regions, and the one a place is in (rounded to about 10 km before it is sent). */
    fun radioRegions(country: String, lat: Double? = null, lon: Double? = null): Pair<List<String>, String?> {
        fun r(x: Double) = Math.round(x * 10) / 10.0
        val o = org.json.JSONObject(send("/api/radio/regions?country=" + java.net.URLEncoder.encode(country, "UTF-8") + (if (lat != null && lon != null) "&lat=${r(lat)}&lon=${r(lon)}" else ""), "GET"))
        val a = o.optJSONArray("regions")
        return (0 until (a?.length() ?: 0)).map { a!!.getString(it) } to o.optString("near").takeIf { it.isNotEmpty() && !o.isNull("near") }
    }
    /** FLACie's own live stations (owner, 16 Dec, 1v1): every one with what is on, and one act on one ([Stations], StationPlayer). */
    fun stations(): List<Stations.Tile> = Stations.parseTiles(send("/api/stations", "GET"))
    fun station(id: String, act: String, query: String): Stations.View =
        once("/api/stations/" + java.net.URLEncoder.encode(id, "UTF-8") + "/$act?$query", "POST", "").let { Stations.parseView(it.ifEmpty { "{\"song\":{}}" }) }
    fun radioSaved(): List<LiveRadio.Station> = LiveRadio.parseStations(send("/api/radio/saved", "GET"))
    /** The account's most played live stations, most first (owner, 14 Dec: "…"). */
    fun radioFrequent(): List<LiveRadio.Station> = LiveRadio.parseStations(send("/api/radio/frequent", "GET"))
    fun setRadioSaved(id: String, on: Boolean) { once("/api/radio/saved/" + java.net.URLEncoder.encode(id, "UTF-8") + "?on=$on", "POST", "") }
    /** A station was silent on this phone for [secs], [at] seconds in, and plays again: the server writes it down with its cause. */
    fun radioSilent(id: String, key: String, secs: Double, at: Double) {
        fun r(v: Double) = String.format(java.util.Locale.ROOT, "%.1f", v)
        once("/api/radio/live/" + java.net.URLEncoder.encode(id, "UTF-8") + "/silent?p=$key&on=phone&secs=${r(secs)}&at=${r(at)}", "POST", "")
    }
    /** What the player named [key] hears [pos] seconds into its stream; with [words] (its lyrics are on show) the server finds its place in the song by ear. */
    fun radioNow(id: String, key: String, pos: Double, words: Boolean = false): LiveRadio.OnAir? =
        LiveRadio.parseNow(once("/api/radio/live/" + java.net.URLEncoder.encode(id, "UTF-8") + "/now?p=$key&pos=" + String.format(java.util.Locale.ROOT, "%.2f", pos) + (if (words) "&words=1" else ""), "GET", null))
    /** What each of these stations plays now, by id, where the server knows it without opening one; at most [LiveRadio.PLAYING_MAX]. */
    fun radioPlaying(ids: List<String>): Map<String, com.ipodemu.library.StationSong> =
        LiveRadio.parsePlaying(once("/api/radio/playing?ids=" + ids.joinToString(",") { java.net.URLEncoder.encode(it, "UTF-8") }, "GET", null))
    /** What the station had on before what the player named [key] hears [pos] seconds into its stream. */
    fun radioWas(id: String, key: String, pos: Double): List<com.ipodemu.library.StationSong> =
        LiveRadio.parseWas(once("/api/radio/live/" + java.net.URLEncoder.encode(id, "UTF-8") + "/was?p=$key&pos=" + String.format(java.util.Locale.ROOT, "%.2f", pos), "GET", null))
    /** This player goes off to cover adverts that began at [pos] of its stream: the station is recorded for it. Whether it is, and how long its breaks usually are. */
    fun radioLeave(id: String, key: String, pos: Double): Pair<Boolean, Double> {
        val o = JSONObject(once("/api/radio/live/" + java.net.URLEncoder.encode(id, "UTF-8") + "/leave?p=$key&pos=" + String.format(java.util.Locale.ROOT, "%.2f", pos), "POST", ""))
        return o.optBoolean("kept") to o.optDouble("usual", 210.0)
    }
    /** The song everyone on the station has over this break: [title] when nobody has one yet (owner, 17 Dec, 2a4). [after]: the one just played over it. */
    fun radioCover(id: String, title: String, artist: String, secs: Double, after: Pair<String, String>? = null): Pair<String, String> {
        fun e(s: String) = java.net.URLEncoder.encode(s, "UTF-8")
        val o = JSONObject(once("/api/radio/live/" + e(id) + "/cover?title=${e(title)}&artist=${e(artist)}&secs=" + String.format(java.util.Locale.ROOT, "%.1f", secs) +
            (after?.let { "&afterTitle=${e(it.first)}&afterArtist=${e(it.second)}" } ?: ""), "POST", ""))
        return o.optString("title") to o.optString("artist")
    }
    /** It starts here: how many seconds in everyone else is (0: first), and its beats a minute (0: not known). */
    fun radioCoverBegan(id: String, title: String, artist: String): Pair<Double, Double> {
        fun e(s: String) = java.net.URLEncoder.encode(s, "UTF-8")
        return JSONObject(once("/api/radio/live/" + e(id) + "/cover/began?title=${e(title)}&artist=${e(artist)}", "POST", "")).let { it.optDouble("at", 0.0) to it.optDouble("bpm", 0.0) }
    }
    /** Whether the break this player left has ended (its next song waits from its start); null when the server has nothing for it. */
    fun radioWaiting(id: String, key: String): Boolean? =
        once("/api/radio/live/" + java.net.URLEncoder.encode(id, "UTF-8") + "/waiting?p=$key", "GET", null).let { if (it.isBlank()) null else JSONObject(it).optBoolean("over") }
    /** The catalogue's facts of a song on the radio (null: it doesn't have it). */
    fun radioSong(title: String, artist: String): RadioSong? {
        fun e(s: String) = java.net.URLEncoder.encode(s, "UTF-8")
        return RadioSong.parse(once("/api/radio/song?title=${e(title)}&artist=${e(artist)}", "GET", null), title, artist)
    }
    /** The DJ's lines for an ad break covered by [title]: over the adverts, then for the way back. */
    fun radioBreak(id: String, title: String, artist: String): Pair<com.ipodemu.playback.DjCue, com.ipodemu.playback.DjCue> {
        fun e(s: String) = java.net.URLEncoder.encode(s, "UTF-8")
        val o = JSONObject(once("/api/radio/live/${e(id)}/break?title=${e(title)}&artist=${e(artist)}", "GET", null))
        fun cue(k: String, c: String) = o.optString(k).let { com.ipodemu.playback.DjCue(it, it, if (o.isNull(c)) null else o.optString(c).ifEmpty { null }, false) }
        return cue("text", "clip") to cue("back", "backClip")
    }
}
