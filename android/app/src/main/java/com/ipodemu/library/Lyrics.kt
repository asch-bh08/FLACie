package com.ipodemu.library

import com.ipodemu.App
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

/** Made once, not for every line: a pattern held outside Java's own memory costs 64 KB each time it is built (Track.kt: nonAlnum). */
private val anyWord = Regex("\\S+")

class LyricLine(val timeMs: Long, val text: String)

/** A line with each word's own time (3t1): start, end, start, end... in ms into the song, two numbers a word between spaces; null: the line lights up whole. */
class SungLine(val timeMs: Long, val text: String, words: LongArray?) {
    val words: LongArray? = words?.takeIf { it.isNotEmpty() && it.size == 2 * anyWord.findAll(text).count() }
}

/** [synced] = every line has a timestamp (karaoke-style highlighting); otherwise plain text. [alts]: other timings of the same song on LRCLIB, as
 *  shifts from these lines in ms ([LyricsTiming]), offered beside the lyrics. */
class Lyrics(val lines: List<LyricLine>, val synced: Boolean, val source: String, val alts: List<Long> = emptyList()) {
    fun withAlts(a: List<Long>) = Lyrics(lines, synced, source, a)
    /** Every timed line [ms] later (negative: sooner), for the song's "Lyrics early / late" nudge. */
    fun shifted(ms: Long): Lyrics = if (ms == 0L || !synced) this
        else Lyrics(lines.map { if (it.timeMs >= 0) LyricLine((it.timeMs + ms).coerceAtLeast(0), it.text) else it }, synced, source, alts)
}

/**
 * Lyrics for any track, first hit wins (as the web finds them, 6 Nov):
 *  1. LRCLIB (lrclib.net, the free open lyrics database LRCGET uses) for the exact artist/title/album/duration: timed to this length of the song
 *     (a Jellyfin .lrc made for another edition ran late and stuck on a line: Lovegame, 5 Nov),
 *  2. Jellyfin's own lyrics for a Jellyfin item (.lrc files / lyrics plugins on the server),
 *  3. a `.lrc` next to a local file,
 *  4. an LRCLIB search on title + lead artist.
 * Results -- including "none found" -- are cached on disk per song (a miss is retried after a week).
 * Only the song's title, artist, album and length are sent to LRCLIB.
 */
class LyricsProvider(private val app: App) {
    private val dir = File(app.filesDir, "lyrics").apply { mkdirs() }
    private val mem = HashMap<String, Lyrics?>()
    /** Songs whose last look found no words, also those looked at again soon (not in [mem] then). */
    private val missing = HashSet<String>()

    /** The song (its path) whose timing buttons were asked for in the player's More menu: they show on its lyrics until closed (3z5, 23 Dec). */
    var timingFor by androidx.compose.runtime.mutableStateOf<String?>(null)

    /** The lyrics if they are already loaded in memory (for a caller that can't wait), else null. */
    fun cached(t: Track): Lyrics? = synchronized(mem) { mem[cacheKey(t)] }

    /** The song's words were looked for and have no times (or there are none): nothing to move (3z5). */
    fun timeless(t: Track): Boolean = synchronized(mem) { val k = cacheKey(t); k in missing || mem.containsKey(k) && !LyricsTiming.movable(mem[k], timing(t)) }

    suspend fun get(t: Track): Lyrics? = withContext(Dispatchers.IO) {
        val key = cacheKey(t)
        synchronized(mem) { if (mem.containsKey(key)) return@withContext mem[key] }
        val f = File(dir, "$key.lrc")
        val cached = if (f.exists()) f.readText() else null
        val ask = Ask()
        // "none" is only believed, and kept, when every place gave a real answer: without a connection it meant no lyrics for the song for a week (23 Dec,
        // 3z5; the web's Ask.Unanswered)
        suspend fun look() = fetch(t, ask).also { if (believed(it != null, ask.unanswered)) save(f, it) }
        val result = when {
            cached == null -> look()
            // FLACie Web is making this song's lyrics by ear: looked at again after a few minutes, not a week
            cached.startsWith(MISS_SOON) -> if (System.currentTimeMillis() - f.lastModified() > SOON) look() else null
            cached.startsWith(MISS) -> if (System.currentTimeMillis() - f.lastModified() > WEEK) look() else null
            // saved from Jellyfin before LRCLIB's exact match came first: asked again once
            stale(cached.substringBefore('\n')) -> look() ?: if (ask.unanswered) parse(cached.substringAfter('\n'), sourceOf(cached.substringBefore('\n'))) else null
            else -> {
                val head = cached.substringBefore('\n')
                val l = parse(cached.substringAfter('\n'), sourceOf(head))
                val fields = head.split('\t')
                when {
                    l == null -> null
                    fields.size >= 3 -> l.withAlts(LyricsTiming.read(fields[2]))
                    // saved before the timing check (6 Dec): the other timings are looked for once, and written into the header
                    l.synced && l.source != "Local .lrc" -> withAlts(t, l).also { save(f, it) }
                    else -> l
                }
            }
        }
        if (result != null) loadTiming(key, result)
        synchronized(mem) { if (result == null) missing += key else missing -= key }
        // a miss while lyrics are being made by ear isn't kept in memory either, so the song shows them once they are ready
        if (believed(result != null, ask.unanswered) && (result != null || !f.readTextOrNull().orEmpty().startsWith(MISS_SOON))) synchronized(mem) { mem[key] = result }
        result
    }

    private fun File.readTextOrNull(): String? = try { if (exists()) readText() else null } catch (_: Exception) { null }

    /** Set by [fetch] when FLACie Web said it is making the song's lyrics by ear: the miss is saved as "soon". */
    @Volatile private var madePending = false

    private fun save(f: File, l: Lyrics?) {
        try {
            f.writeText(if (l == null) (if (madePending) MISS_SOON else MISS) else header(l.source) + "\t" + LyricsTiming.write(l.alts) + "\n" + l.lines.joinToString("\n") { if (l.synced) "[${stamp(it.timeMs)}]${it.text}" else it.text })
        } catch (_: Exception) {}
    }

    /** One look for a song's words: whether LRCLIB or Jellyfin gave no real answer to some question (no connection, down, busy). */
    private class Ask { @Volatile var unanswered = false }

    private suspend fun fetch(t: Track, ask: Ask): Lyrics? {
        madePending = false
        return (lrclibExact(t, ask) ?: lrclibNear(t, ask) ?: fromJellyfin(t, ask) ?: fromSidecar(t) ?: lrclibSearch(t, ask))?.let { if (it.synced) withAlts(t, it) else it }
            ?: madeByEar(t)
    }

    /**
     * No source has words for the song (owner, 9 Dec: remixes showed "No lyrics"): the ones FLACie Web made by ear with Whisper, timed. The first
     * ask starts the making on the server; until they are ready the miss is kept only a few minutes ([MISS_SOON]).
     */
    private fun madeByEar(t: Track): Lyrics? {
        val p = app.prefs
        if (p.flacieWebUrl.isBlank() || !p.hasJellyfinAccount) return null
        return try {
            val c = URL(p.flacieWebUrl.trimEnd('/') + "/api/lyrics-sync?p=" + enc(t.path)).openConnection() as HttpURLConnection
            c.connectTimeout = 5_000; c.readTimeout = 15_000
            c.setRequestProperty("X-Emby-Token", p.accountToken)
            c.setRequestProperty("X-Jellyfin-Server", p.accountServer.trimEnd('/'))
            try {
                if (c.responseCode != 200) return null
                val o = JSONObject(c.inputStream.bufferedReader().use { it.readText() })
                val arr = o.optJSONArray("lines")
                if (!o.optBoolean("made") || arr == null || arr.length() == 0) { madePending = t.durationMs in 1..MADE_LONGEST_MS; return null }
                Lyrics(List(arr.length()) { i -> arr.getJSONObject(i).let { LyricLine(it.optLong("t"), it.optString("text")) } }, true, MADE_SOURCE)
            } finally { c.disconnect() }
        } catch (_: Exception) { null }
    }

    /**
     * The timing check (owner, 6 Dec: Gold Dust "…"): the other synced versions of this song on LRCLIB
     * within 3 s of its length, and how much earlier or later each has the same words. Offered beside the lyrics; none when LRCLIB can't be asked.
     */
    private fun withAlts(t: Track, l: Lyrics): Lyrics {
        val title = t.title.trim(); val lead = primaryArtistDisplay(t.artist.trim()).ifEmpty { t.artist.trim() }
        if (title.isEmpty() || t.durationMs <= 0) return l
        val body = http("$LRCLIB/search?track_name=${enc(stripFeat(title))}&artist_name=${enc(lead)}", UA) ?: return l
        val arr = try { JSONArray(body) } catch (_: Exception) { return l }
        val others = List(arr.length()) { arr.getJSONObject(it) }
            .filter { kotlin.math.abs(it.optDouble("duration", 0.0) - t.durationMs / 1000.0) <= 3 }
            .mapNotNull { h -> h.optString("syncedLyrics").takeIf { it.isNotBlank() && it != "null" }?.let { parse(it, "LRCLIB")?.lines } }
        return l.withAlts(LyricsTiming.alternatives(l.lines, others))
    }

    /**
     * How much later to show [own] so it lines up with this recording (ms), as FLACie Web worked it out by listening to the song (its
     * LyricsSyncService, Whisper on frank; owner, 6 Dec: "…"), or null when it hasn't (yet), isn't reachable, or the phone isn't
     * signed in to one. Only asked for songs whose lyric sources disagree ([Lyrics.alts]): the others are right as they are. The server's own copy
     * of the lyrics may be timed differently from the phone's: the two are lined up by their words first ([LyricsTiming.shift]).
     */
    fun serverOffset(t: Track, own: Lyrics): Long? = serverTiming(t, own)?.offsetMs

    /** [again]: judged by an older rule and being heard again, so worth asking again. [movedAt]: when the server put the lines where they are sung, or 0. */
    class ServerTiming(val offsetMs: Long, val wrong: Boolean, val lines: List<LyricLine>?, val again: Boolean, val movedAt: Long, val linedUp: Boolean = false)

    private val timings = HashMap<String, ServerTiming>()

    /** What the server said about this song last time: kept with the lyrics, so they are right at once and without a connection too (3z5). */
    fun timing(t: Track): ServerTiming? = synchronized(timings) { timings[cacheKey(t)] }

    private fun loadTiming(key: String, own: Lyrics) {
        if (synchronized(timings) { timings.containsKey(key) }) return
        val x = LyricsTiming.readTiming(File(dir, "$key.timing").readTextOrNull(), own.lines) ?: return
        synchronized(timings) { timings.putIfAbsent(key, x) }
    }

    /** Asks the server, keeps its answer, and takes back a nudge that made up for the old timing. Null when it can't say (yet): the last answer stands. */
    fun refreshTiming(t: Track, own: Lyrics): ServerTiming? {
        val x = serverTiming(t, own) ?: return null
        val key = cacheKey(t)
        synchronized(timings) { timings[key] = x }
        try { File(dir, "$key.timing").writeText(LyricsTiming.writeTiming(x, own.lines)) } catch (_: Exception) {}
        dropOldNudge(t, x.movedAt)
        return x
    }

    /** [l] as it is shown away from the lyrics page (the car, Retro): where the server heard its lines, moved by the nudge. */
    fun shown(t: Track, l: Lyrics): Lyrics = LyricsTiming.shown(l, timing(t), nudge(t), wordsKept(t))

    private val heardWords = object : LinkedHashMap<String, List<SungLine>>(16, .75f, true) { override fun removeEldestEntry(e: Map.Entry<String, List<SungLine>>) = size > 40 }
    /** [serverWords] as last answered, or null: Retro, the mini player and the car show the lines at the same moments as Now Playing (4p2). */
    fun wordsKept(t: Track): List<SungLine>? = synchronized(heardWords) { heardWords[cacheKey(t)] }

    /** [serverOffset] and whether FLACie Web heard the song and found it doesn't follow these lines (then they show as plain words: owner, 20-21 Dec,
     *  3k3 / 3k6). Every song playing is asked once, whatever its sources say (DJ BoBo's sources agreed and were both off). */
    /** ... and, third, every line when the server lined lyrics timed for another version up to this one by ear (owner, 21 Dec, 3l3): shown as they are. */
    fun serverTiming(t: Track, own: Lyrics): ServerTiming? {
        val p = app.prefs
        if (own.lines.isEmpty() || p.flacieWebUrl.isBlank() || !p.hasJellyfinAccount) return null
        return try {
            val c = URL(p.flacieWebUrl.trimEnd('/') + "/api/lyrics-sync?p=" + enc(t.path)).openConnection() as HttpURLConnection
            c.connectTimeout = 5_000; c.readTimeout = 15_000
            c.setRequestProperty("X-Emby-Token", p.accountToken)
            c.setRequestProperty("X-Jellyfin-Server", p.accountServer.trimEnd('/'))
            try {
                if (c.responseCode != 200) return null
                heard(JSONObject(c.inputStream.bufferedReader().use { it.readText() }), own)
            } finally { c.disconnect() }
        } catch (_: Exception) { null }
    }

    /** The song's lines with each word's time, once FLACie Web has found them and heard them to be right in this recording (3t1; asking makes it look, once):
     *  in the song's own time, nothing to add. Empty until then, or when there are none; null when it can't be asked. */
    fun serverWords(t: Track): List<SungLine>? {
        val p = app.prefs
        if (p.flacieWebUrl.isBlank() || !p.hasJellyfinAccount) return null
        return try {
            val c = URL(p.flacieWebUrl.trimEnd('/') + "/api/lyrics-sync?p=" + enc(t.path)).openConnection() as HttpURLConnection
            c.connectTimeout = 5_000; c.readTimeout = 15_000
            c.setRequestProperty("X-Emby-Token", p.accountToken)
            c.setRequestProperty("X-Jellyfin-Server", p.accountServer.trimEnd('/'))
            try {
                if (c.responseCode != 200) return null
                val arr = JSONObject(c.inputStream.bufferedReader().use { it.readText() }).optJSONArray("words") ?: return emptyList()
                List(arr.length()) { i -> arr.getJSONObject(i).let { o -> SungLine(o.optLong("t"), o.optString("text"), o.optJSONArray("w")?.let { w -> LongArray(w.length()) { w.getLong(it) } }) } }
                    .also { if (it.isNotEmpty()) synchronized(heardWords) { heardWords[cacheKey(t)] = it } }
            } finally { c.disconnect() }
        } catch (_: Exception) { null }
    }

    private val nudges by lazy { app.getSharedPreferences("lyrics_nudge", android.content.Context.MODE_PRIVATE) }

    /** How much later this song's lyrics are shown (negative: sooner), in ms, set with "Lyrics early" / "Lyrics late"; kept per song. */
    fun nudge(t: Track): Long = nudges.getLong(cacheKey(t), 0L)

    fun setNudge(t: Track, ms: Long) {
        val v = ms.coerceIn(-LyricsTiming.NUDGE_MAX_MS, LyricsTiming.NUDGE_MAX_MS)
        nudges.edit().apply { if (v == 0L) remove(cacheKey(t)) else putLong(cacheKey(t), v) }.apply()
    }

    /** The server put this song's lines where they are sung at [movedAt]: a nudge set by hand before that made up for the old timing and goes, once (3z5; the
     *  server does the same with its own). True when there was one. One set afterwards stays. */
    fun dropOldNudge(t: Track, movedAt: Long): Boolean {
        val seen = cacheKey(t) + ":moved"
        if (movedAt == 0L || nudges.getLong(seen, 0L) == movedAt) return false
        val had = nudge(t) != 0L
        nudges.edit().putLong(seen, movedAt).remove(cacheKey(t)).apply()
        return had
    }

    private val jfId = Regex("/Audio/([0-9a-fA-F]{32})/stream")

    private suspend fun fromJellyfin(t: Track, ask: Ask): Lyrics? {
        val p = app.prefs
        val id = jfId.find(t.path)?.groupValues?.get(1)
            ?: app.library.jellyfinByKey()[t.matchKey]?.let { jfId.find(it.path)?.groupValues?.get(1) } ?: return null
        if (p.jellyfinUrl.isBlank() || p.jellyfinApiKey.isBlank()) return null
        // the Jellyfin request goes through the gate (the song on screen: Visible priority); LRCLIB below is a different server
        val body = try {
            val r = JellyfinNet.get("${p.jellyfinUrl.trimEnd('/')}/Audio/$id/Lyrics", p.jellyfinApiKey, Priority.VISIBLE, "lyrics")
            if (!answered(r.code)) ask.unanswered = true
            if (r.ok) r.text else null
        } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) { ask.unanswered = true; null } ?: return null
        return try {
            val arr = JSONObject(body).optJSONArray("Lyrics") ?: return null
            val lines = List(arr.length()) { i -> arr.getJSONObject(i).let { LyricLine(if (it.has("Start")) it.optLong("Start") / 10_000 else -1, it.optString("Text")) } }
            if (lines.isEmpty()) null else Lyrics(lines, lines.all { it.timeMs >= 0 }, "Jellyfin")
        } catch (_: Exception) { null }
    }

    private fun fromSidecar(t: Track): Lyrics? {
        if (t.source != TrackSource.LOCAL) return null
        val f = File(t.path.substringBeforeLast('.') + ".lrc")
        return if (f.exists()) parse(f.readText(), "Local .lrc") else null
    }

    private fun enc(s: String) = URLEncoder.encode(s, "UTF-8")

    private fun lrclibExact(t: Track, ask: Ask): Lyrics? {
        val title = t.title.trim(); val artist = t.artist.trim()
        if (title.isEmpty() || !t.isMusic) return null
        val lead = primaryArtistDisplay(artist)
        val exact = buildString {
            append("$LRCLIB/get?track_name=${enc(title)}&artist_name=${enc(lead.ifEmpty { artist })}")
            if (t.album.isNotBlank()) append("&album_name=${enc(t.album)}")
            if (t.durationMs > 0) append("&duration=${t.durationMs / 1000}")
        }
        return http(exact, UA, ask)?.let { b -> try { fromLrclibJson(JSONObject(b)) } catch (_: Exception) { null } }
    }

    /** No exact match only because the album's name differs: the same artist and title within 3 s of this song's length, timed for this
     *  recording. Before Jellyfin's own lyrics, which can be timed for another edition (owner, 1 Dec: "Here" by Alessia Cara 7 s late; Lovegame, 5 Nov). */
    private fun lrclibNear(t: Track, ask: Ask): Lyrics? {
        val title = t.title.trim(); val artist = t.artist.trim()
        if (title.isEmpty() || !t.isMusic || t.durationMs <= 0) return null
        val lead = primaryArtistDisplay(artist)
        return http("$LRCLIB/search?track_name=${enc(stripFeat(title))}&artist_name=${enc(lead.ifEmpty { artist })}", UA, ask)?.let { closest(it, t, 3.0) }?.let { fromLrclibJson(it) }
    }

    /** No exact match (different album/edition, or length off): search, and take the closest-length hit with lyrics. */
    private fun lrclibSearch(t: Track, ask: Ask): Lyrics? {
        val title = t.title.trim(); val artist = t.artist.trim()
        if (title.isEmpty() || !t.isMusic) return null
        val lead = primaryArtistDisplay(artist)
        http("$LRCLIB/search?track_name=${enc(stripFeat(title))}&artist_name=${enc(lead.ifEmpty { artist })}", UA, ask)?.let { closest(it, t, 20.0) }
            ?.let { return fromLrclibJson(it) }   // (more than 20 s off: a different recording)
        // nothing under this artist: the file may carry the wrong one (owner, 30 Nov: MARINA's "Bubblegum Bitch" tagged with its uploader). The title
        // alone, taken only within 2 s of this song's length (LRCLIB has five other songs of that name), as the server does (FLACie.Core Lyrics)
        if (t.durationMs <= 0) return null
        val q = http("$LRCLIB/search?track_name=${enc(stripFeat(title))}", UA, ask) ?: return null
        return closest(q, t, 2.0)?.let { fromLrclibJson(it) }
    }

    /** The search hit with lyrics nearest the song's length (synced ones first), or null when even that is more than [withinS] seconds off. */
    private fun closest(json: String, t: Track, withinS: Double): JSONObject? {
        val arr = try { JSONArray(json) } catch (_: Exception) { return null }
        fun off(h: JSONObject) = if (t.durationMs > 0) kotlin.math.abs(h.optDouble("duration", 0.0) - t.durationMs / 1000.0) else 0.0
        val best = List(arr.length()) { arr.getJSONObject(it) }
            .filter { !it.optString("syncedLyrics").isNullOrBlank() || !it.optString("plainLyrics").isNullOrBlank() }
            // synced lyrics whose last line comes after this song has ended are timed for a longer edition: they run late (the timing check, 6 Dec)
            .minByOrNull { h ->
                val synced = h.optString("syncedLyrics").takeIf { it.isNotBlank() && it != "null" }
                val late = synced != null && parse(synced, "LRCLIB")?.let { LyricsTiming.runsPastEnd(it.lines, t.durationMs) } == true
                off(h) + (if (synced == null) 5 else 0) + (if (late) 4 else 0)
            } ?: return null
        return if (off(best) > withinS) null else best
    }

    private fun fromLrclibJson(o: JSONObject): Lyrics? {
        if (o.optBoolean("instrumental")) return Lyrics(listOf(LyricLine(-1, "Instrumental")), false, "LRCLIB")
        val synced = o.optString("syncedLyrics").takeIf { it.isNotBlank() && it != "null" }
        val plain = o.optString("plainLyrics").takeIf { it.isNotBlank() && it != "null" }
        return synced?.let { parse(it, "LRCLIB") } ?: plain?.let { parse(it, "LRCLIB") }
    }

    private fun http(url: String, headers: Map<String, String>, ask: Ask? = null): String? = try {
        val c = URL(url).openConnection() as HttpURLConnection
        c.connectTimeout = 6000; c.readTimeout = 10000
        headers.forEach { (k, v) -> c.setRequestProperty(k, v) }
        try { if (!answered(c.responseCode)) ask?.unanswered = true; if (c.responseCode in 200..299) c.inputStream.bufferedReader().use { it.readText() } else null } finally { c.disconnect() }
    } catch (_: Exception) { ask?.unanswered = true; null }

    companion object {
        /** FLACie Web's answer to "when are this song's lines sung" ([serverTiming]), for the words the phone has: [own]. */
        fun heard(o: JSONObject, own: Lyrics): ServerTiming? {
            if (!o.optBoolean("checked")) return null
            val arr = o.optJSONArray("lines")
            fun told(offset: Long, wrong: Boolean, lines: List<LyricLine>?) = ServerTiming(offset, wrong, lines, o.optBoolean("again"), o.optLong("moved"), !wrong && lines == null && o.optLong("offset") != 0L)
            if (o.optBoolean("made") && arr != null && arr.length() > 0)
                return told(0L, false, List(arr.length()) { i -> arr.getJSONObject(i).let { LyricLine(it.optLong("t"), it.optString("text")) } })
            // words without times here, while FLACie Web has the song's lines with times and heard them to be right: those, where they are sung (4x2)
            if (!own.synced) {
                if (o.optBoolean("wrong") || arr == null || arr.length() == 0) return null
                return told(0L, false, List(arr.length()) { i -> arr.getJSONObject(i).let { LyricLine((it.optLong("t") + o.optLong("offset")).coerceAtLeast(0), it.optString("text")) } })
            }
            if (o.optBoolean("wrong")) return told(0L, true, null)
            if (arr == null) return null
            val theirs = List(arr.length()) { i -> arr.getJSONObject(i).let { LyricLine(it.optLong("t"), it.optString("text")) } }
            val apart = if (theirs.isEmpty()) 0L else LyricsTiming.shift(own.lines, theirs) ?: return null
            return told(apart + o.optLong("offset"), false, null)
        }

        private const val LRCLIB = "https://lrclib.net/api"
        private val UA = mapOf("User-Agent" to "ipodplayer/0.8 (Android music player)")
        private const val MISS = "#none"
        private const val MISS_SOON = "#none-soon"
        private const val SOON = 5L * 60 * 1000
        /** Longer songs (mixes, sets) are never made by ear on the server (LyricsSyncService.MadeLongest). */
        private const val MADE_LONGEST_MS = 10L * 60 * 1000
        const val MADE_SOURCE = "Made by ear"
        /** A real answer ("not found" is one), not a server that is down or too busy. */
        fun answered(code: Int) = code in 200..499 && code != 408 && code != 429
        /** Whether what a look brought is kept: words always, "none" only when every question was answered. */
        fun believed(found: Boolean, unanswered: Boolean) = found || !unanswered
        /** Where lyrics are looked for, in order (see [fetch]). */
        val ORDER = listOf("lrclib-exact", "lrclib-near", "jellyfin", "sidecar", "lrclib-search")
        /** A saved copy's first line: its source, and "\t3" for the order above. */
        fun header(source: String) = source + "\t3"
        fun sourceOf(header: String) = header.substringBefore('\t')
        /** Saved from Jellyfin under an older order (before LRCLIB's length-matched search came ahead of it): fetched again once. */
        fun stale(header: String) = sourceOf(header) == "Jellyfin" && header.split('\t').getOrNull(1) != "3"
        private const val WEEK = 7L * 24 * 3600 * 1000
        private val stampRe = Regex("""\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?]""")
        private val tagRe = Regex("""\[[A-Za-z]+:[^\]]*]|<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>""")
        // made once, not per title: these two ran for every song of a web answer (Track.kt: nonAlnum)
        private val featParenLyrics = Regex("""\s*[(\[](feat\.?|ft\.?|featuring|with)\s[^)\]]*[)\]]""", RegexOption.IGNORE_CASE)
        private val creditsSplitLyrics = Regex("""\s*(;|,|&|/|\s+x\s+|\s+(feat\.?|ft\.?|featuring|with)\s+)\s*""", RegexOption.IGNORE_CASE)

        private fun cacheKey(t: Track): String {
            val md = java.security.MessageDigest.getInstance("MD5").digest(t.matchKey.toByteArray())
            return md.joinToString("") { "%02x".format(it) }
        }

        private fun stamp(ms: Long) = "%02d:%02d.%02d".format(ms / 60000, ms / 1000 % 60, ms % 1000 / 10)

        private fun stripFeat(s: String) = s.replace(featParenLyrics, "").trim()

        /** Lead artist with its original casing ("Lady Gaga; Colby O'Donis" -> "Lady Gaga"). */
        private fun primaryArtistDisplay(s: String) =
            s.split(creditsSplitLyrics).firstOrNull { it.isNotBlank() }.orEmpty().trim()

        /** LRC ("[01:23.45]line", several stamps per line allowed, [ar:]/[ti:] tags ignored) or plain text. */
        /** From this far into the song, the first sung line gets an intro "♪" line before it. */
        const val INTRO_MS = 5000L

        fun parse(text: String, source: String): Lyrics? {
            val out = ArrayList<LyricLine>()
            var sawStamp = false
            for (raw in text.lines()) {
                val stamps = stampRe.findAll(raw).toList()
                if (stamps.isEmpty()) {
                    if (raw.trimStart().startsWith("[") && raw.contains(":") && raw.trimEnd().endsWith("]")) continue   // metadata tag
                    out += LyricLine(-1, raw.trim()); continue
                }
                sawStamp = true
                // tags in the words ("[end:02:39.046]", word timings "<01:02.30>") are not words (owner, 21 Dec, 3n0; the web's TagRe)
                val words = raw.substring(stamps.last().range.last + 1).replace(tagRe, "").trim()
                for (m in stamps) {
                    val (mm, ss, frac) = m.destructured
                    val f = when (frac.length) { 0 -> 0; 1 -> frac.toInt() * 100; 2 -> frac.toInt() * 10; else -> frac.take(3).toInt() }
                    out += LyricLine(mm.toLong() * 60000 + ss.toLong() * 1000 + f, words)
                }
            }
            var lines = if (sawStamp) out.filter { it.timeMs >= 0 }.sortedBy { it.timeMs } else out.dropWhile { it.text.isEmpty() }.dropLastWhile { it.text.isEmpty() }
            // a long intro gets a "♪" line of its own, lit from the start (item 31; the web's Lyrics.Parse does the same)
            if (sawStamp && lines.isNotEmpty() && lines[0].timeMs >= INTRO_MS && lines[0].text.isNotEmpty()) lines = listOf(LyricLine(0, "")) + lines
            return if (lines.none { it.text.isNotBlank() }) null else Lyrics(lines, sawStamp, source)
        }
    }
}
