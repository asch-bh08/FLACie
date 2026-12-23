package com.ipodemu.library

import com.ipodemu.App
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

class LyricLine(val timeMs: Long, val text: String)

/** A line with each word's own time (3t1): start, end, start, end... in ms into the song, two numbers a word between spaces; null: the line lights up whole. */
class SungLine(val timeMs: Long, val text: String, words: LongArray?) {
    val words: LongArray? = words?.takeIf { it.isNotEmpty() && it.size == 2 * Regex("\\S+").findAll(text).count() }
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
    private val lengths = HashMap<String, Long>()

    /** The name this version's words are saved under: two versions of one title (the single and a club mix, both just "Heads Will Roll") are told apart by their
     *  length, which the saved copy names; the first keeps the song's own name (3l3, as the web). */
    private fun versionKey(t: Track, look: Boolean = true): String {
        val key = cacheKey(t)
        if (t.durationMs <= 0) return key
        val had = synchronized(lengths) { lengths[key] }
            ?: if (!look) null else try { File(dir, "$key.lrc").useLines { it.firstOrNull() }?.split('\t')?.getOrNull(3)?.toLongOrNull()?.also { synchronized(lengths) { lengths[key] = it } } } catch (_: Exception) { null }
        return if (had != null && kotlin.math.abs(had - t.durationMs / 1000.0) > 3) "$key-${t.durationMs / 1000}" else key
    }

    private val mem = HashMap<String, Lyrics?>()

    /** The lyrics if they are already loaded in memory (for a caller that can't wait), else null. */
    fun cached(t: Track): Lyrics? = versionKey(t, look = false).let { k -> synchronized(mem) { mem[k] } }

    suspend fun get(t: Track): Lyrics? = withContext(Dispatchers.IO) {
        val key = versionKey(t)
        synchronized(mem) { if (mem.containsKey(key)) return@withContext mem[key] }
        val f = File(dir, "$key.lrc")
        val cached = if (f.exists()) f.readText() else null
        val result = when {
            cached == null -> fetch(t).also { save(f, it, t) }
            // FLACie Web is making this song's lyrics by ear: looked at again after a few minutes, not a week
            cached.startsWith(MISS_SOON) -> if (System.currentTimeMillis() - f.lastModified() > SOON) fetch(t).also { save(f, it, t) } else null
            cached.startsWith(MISS) -> if (System.currentTimeMillis() - f.lastModified() > WEEK) fetch(t).also { save(f, it, t) } else null
            // saved from Jellyfin before LRCLIB's exact match came first, or from LRCLIB before the version was looked at (3l3): asked again once; what is
            // saved stays when nothing is found now (no connection)
            stale(cached.substringBefore('\n')) -> choose(t)?.also { save(f, it, t) } ?: parse(cached.substringAfter('\n'), sourceOf(cached.substringBefore('\n')))
            else -> {
                val head = cached.substringBefore('\n')
                val l = parse(cached.substringAfter('\n'), sourceOf(head))
                val fields = head.split('\t')
                when {
                    l == null -> null
                    fields.size >= 3 -> l.withAlts(LyricsTiming.read(fields[2]))
                    // saved before the timing check (6 Dec): the other timings are looked for once, and written into the header
                    l.synced && l.source != "Local .lrc" -> withAlts(t, l).also { save(f, it, t) }
                    else -> l
                }
            }
        }
        // a miss while lyrics are being made by ear isn't kept in memory either, so the song shows them once they are ready
        if (result != null || !f.readTextOrNull().orEmpty().startsWith(MISS_SOON)) synchronized(mem) { mem[key] = result }
        result
    }

    private fun File.readTextOrNull(): String? = try { if (exists()) readText() else null } catch (_: Exception) { null }

    /** Set by [fetch] when FLACie Web said it is making the song's lyrics by ear: the miss is saved as "soon". */
    @Volatile private var madePending = false

    private fun save(f: File, l: Lyrics?, t: Track) {
        try {
            f.writeText(if (l == null) (if (madePending) MISS_SOON else MISS) else header(l.source) + "\t" + LyricsTiming.write(l.alts) + (if (t.durationMs > 0) "\t${t.durationMs / 1000}" else "") + "\n" + l.lines.joinToString("\n") { if (l.synced) "[${stamp(it.timeMs)}]${it.text}" else it.text })
            if (l != null && t.durationMs > 0) synchronized(lengths) { lengths.putIfAbsent(f.nameWithoutExtension, t.durationMs / 1000) }
        } catch (_: Exception) {}
    }

    private suspend fun fetch(t: Track): Lyrics? {
        madePending = false
        return choose(t) ?: madeByEar(t)
    }

    /** The first timed lyrics in [ORDER]; only words when none of this length are timed (3l3: an exact match with only words used to end the search). */
    private suspend fun choose(t: Track): Lyrics? {
        val hits = search(stripFeat(t.title.trim()), t)
        val exact = lrclibExact(t)?.takeIf { !it.synced || !timedForAnother(it, hits, t) }
        if (exact?.synced == true) return withAlts(t, exact, hits)
        val near = if (t.durationMs > 0) closest(hits, t, 3.0) else null
        if (near?.synced == true) return withAlts(t, near, hits)
        val own = fromJellyfin(t) ?: fromSidecar(t)
        if (own?.synced == true) return withAlts(t, own, hits)
        // this version under another spelling, or filed as the song itself: found by its length
        val song = LyricsPick.songTitle(t.title.trim())
        if (song != null && t.durationMs > 0) closest(search(song, t), t, 3.0)?.takeIf { it.synced }?.let { return withAlts(t, it, hits) }
        return exact ?: near ?: own ?: lrclibSearch(t, hits)?.let { if (it.synced) withAlts(t, it, hits) else it }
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
    private fun withAlts(t: Track, l: Lyrics, hits: JSONArray? = null): Lyrics {
        if (t.title.isBlank() || t.durationMs <= 0) return l
        val arr = hits ?: search(stripFeat(t.title.trim()), t) ?: return l
        return l.withAlts(LyricsTiming.alternatives(l.lines, LyricsPick.peers(copies(arr), t.durationMs)))
    }

    /**
     * How much later to show [own] so it lines up with this recording (ms), as FLACie Web worked it out by listening to the song (its
     * LyricsSyncService, Whisper on frank; owner, 6 Dec: "…"), or null when it hasn't (yet), isn't reachable, or the phone isn't
     * signed in to one. Only asked for songs whose lyric sources disagree ([Lyrics.alts]): the others are right as they are. The server's own copy
     * of the lyrics may be timed differently from the phone's: the two are lined up by their words first ([LyricsTiming.shift]).
     */
    fun serverOffset(t: Track, own: Lyrics): Long? = serverTiming(t, own)?.first

    /** [serverOffset] and whether FLACie Web heard the song and found it doesn't follow these lines (then they show as plain words: owner, 20-21 Dec,
     *  3k3 / 3k6). Every song playing is asked once, whatever its sources say (DJ BoBo's sources agreed and were both off). */
    /** ... and, third, every line when the server lined lyrics timed for another version up to this one by ear (owner, 21 Dec, 3l3): shown as they are. */
    fun serverTiming(t: Track, own: Lyrics): Triple<Long, Boolean, List<LyricLine>?>? {
        val p = app.prefs
        if (!own.synced || p.flacieWebUrl.isBlank() || !p.hasJellyfinAccount) return null
        return try {
            val c = URL(p.flacieWebUrl.trimEnd('/') + "/api/lyrics-sync?p=" + enc(t.path)).openConnection() as HttpURLConnection
            c.connectTimeout = 5_000; c.readTimeout = 15_000
            c.setRequestProperty("X-Emby-Token", p.accountToken)
            c.setRequestProperty("X-Jellyfin-Server", p.accountServer.trimEnd('/'))
            try {
                if (c.responseCode != 200) return null
                val o = JSONObject(c.inputStream.bufferedReader().use { it.readText() })
                if (!o.optBoolean("checked")) return null
                val arr = o.optJSONArray("lines")
                if (o.optBoolean("made") && arr != null && arr.length() > 0)
                    return Triple(0L, false, List(arr.length()) { i -> arr.getJSONObject(i).let { LyricLine(it.optLong("t"), it.optString("text")) } })
                if (o.optBoolean("wrong")) return Triple(0L, true, null)
                if (arr == null) return null
                val theirs = List(arr.length()) { i -> arr.getJSONObject(i).let { LyricLine(it.optLong("t"), it.optString("text")) } }
                val apart = if (theirs.isEmpty()) 0L else LyricsTiming.shift(own.lines, theirs) ?: return null
                Triple(apart + o.optLong("offset"), false, null)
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

    private val jfId = Regex("/Audio/([0-9a-fA-F]{32})/stream")

    private suspend fun fromJellyfin(t: Track): Lyrics? {
        val p = app.prefs
        val id = jfId.find(t.path)?.groupValues?.get(1)
            ?: app.library.jellyfinByKey()[t.matchKey]?.let { jfId.find(it.path)?.groupValues?.get(1) } ?: return null
        if (p.jellyfinUrl.isBlank() || p.jellyfinApiKey.isBlank()) return null
        // the Jellyfin request goes through the gate (the song on screen: Visible priority); LRCLIB below is a different server
        val body = try {
            val r = JellyfinNet.get("${p.jellyfinUrl.trimEnd('/')}/Audio/$id/Lyrics", p.jellyfinApiKey, Priority.VISIBLE, "lyrics")
            if (r.ok) r.text else null
        } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) { null } ?: return null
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

    private fun lrclibExact(t: Track): Lyrics? {
        val title = t.title.trim(); val artist = t.artist.trim()
        if (title.isEmpty() || !t.isMusic) return null
        val lead = primaryArtistDisplay(artist)
        val exact = buildString {
            append("$LRCLIB/get?track_name=${enc(title)}&artist_name=${enc(lead.ifEmpty { artist })}")
            if (t.album.isNotBlank()) append("&album_name=${enc(t.album)}")
            if (t.durationMs > 0) append("&duration=${t.durationMs / 1000}")
        }
        return http(exact, UA)?.let { b -> try { fromLrclibJson(JSONObject(b)) } catch (_: Exception) { null } }
    }

    /** LRCLIB's search for [title] by this song's lead artist; null when there is nothing to ask or no answer. Within 3 s of the song's length it is timed for this
     *  recording (an exact miss is often only the album's name), and comes before Jellyfin's own lyrics, which can be timed for another edition (owner, 1 Dec: "Here" by Alessia Cara 7 s late; Lovegame, 5 Nov). */
    private fun search(title: String, t: Track): JSONArray? {
        if (title.isEmpty() || !t.isMusic) return null
        val artist = t.artist.trim()
        return http("$LRCLIB/search?track_name=${enc(title)}&artist_name=${enc(primaryArtistDisplay(artist).ifEmpty { artist })}", UA)?.let { try { JSONArray(it) } catch (_: Exception) { null } }
    }

    /** No exact match (different album/edition, or length off): the closest-length hit with lyrics. */
    private fun lrclibSearch(t: Track, hits: JSONArray?): Lyrics? {
        closest(hits, t, 20.0)?.let { return it }   // (more than 20 s off: a different recording)
        // nothing under this artist: the file may carry the wrong one (owner, 30 Nov: MARINA's "Bubblegum Bitch" tagged with its uploader). The title
        // alone, taken only within 2 s of this song's length (LRCLIB has five other songs of that name), as the server does (FLACie.Core Lyrics)
        val title = t.title.trim()
        if (title.isEmpty() || !t.isMusic || t.durationMs <= 0) return null
        val q = http("$LRCLIB/search?track_name=${enc(stripFeat(title))}", UA)?.let { try { JSONArray(it) } catch (_: Exception) { null } } ?: return null
        return closest(q, t, 2.0)
    }

    private fun has(h: JSONObject, k: String) = h.optString(k).let { it.isNotBlank() && it != "null" }
    private fun withWords(arr: JSONArray) = List(arr.length()) { arr.getJSONObject(it) }.filter { has(it, "syncedLyrics") || has(it, "plainLyrics") }
    private fun copies(arr: JSONArray) = withWords(arr).map { h ->
        LyricsPick.Copy(h.optString("trackName"), h.optDouble("duration", 0.0), if (has(h, "syncedLyrics")) parse(h.optString("syncedLyrics"), "LRCLIB")?.takeIf { it.synced }?.lines else null) }

    /** Timed for another version of the song, going by the other copies of this length ([LyricsPick]). */
    private fun timedForAnother(l: Lyrics, hits: JSONArray?, t: Track) = hits != null && LyricsPick.oddOneOut(l.lines, LyricsPick.peers(copies(hits), t.durationMs))

    /** The search hit with lyrics for this song's version ([LyricsPick]), or null when even that is more than [withinS] seconds off. */
    private fun closest(arr: JSONArray?, t: Track, withinS: Double): Lyrics? {
        if (arr == null) return null
        val i = LyricsPick.best(copies(arr), t.title, t.durationMs, withinS)
        return if (i < 0) null else fromLrclibJson(withWords(arr)[i])
    }

    private fun fromLrclibJson(o: JSONObject): Lyrics? {
        if (o.optBoolean("instrumental")) return Lyrics(listOf(LyricLine(-1, "Instrumental")), false, "LRCLIB")
        val synced = o.optString("syncedLyrics").takeIf { it.isNotBlank() && it != "null" }
        val plain = o.optString("plainLyrics").takeIf { it.isNotBlank() && it != "null" }
        return synced?.let { parse(it, "LRCLIB") } ?: plain?.let { parse(it, "LRCLIB") }
    }

    private fun http(url: String, headers: Map<String, String>): String? = try {
        val c = URL(url).openConnection() as HttpURLConnection
        c.connectTimeout = 6000; c.readTimeout = 10000
        headers.forEach { (k, v) -> c.setRequestProperty(k, v) }
        try { if (c.responseCode in 200..299) c.inputStream.bufferedReader().use { it.readText() } else null } finally { c.disconnect() }
    } catch (_: Exception) { null }

    companion object {
        private const val LRCLIB = "https://lrclib.net/api"
        private val UA = mapOf("User-Agent" to "ipodplayer/0.8 (Android music player)")
        private const val MISS = "#none"
        private const val MISS_SOON = "#none-soon"
        private const val SOON = 5L * 60 * 1000
        /** Longer songs (mixes, sets) are never made by ear on the server (LyricsSyncService.MadeLongest). */
        private const val MADE_LONGEST_MS = 10L * 60 * 1000
        const val MADE_SOURCE = "Made by ear"
        /** Where lyrics are looked for, in order (see [fetch]). */
        val ORDER = listOf("lrclib-exact", "lrclib-near", "jellyfin", "sidecar", "lrclib-search")
        /** A saved copy's first line: its source, and "\t4" for the order above and the version looked at (3l3). */
        fun header(source: String) = source + "\t4"
        fun sourceOf(header: String) = header.substringBefore('\t')
        /** Saved under an older order: fetched again once (Jellyfin's before LRCLIB's length-matched search came ahead of it; LRCLIB's before 3l3). */
        fun stale(header: String) = header.split('\t').let { (it[0] == "Jellyfin" && it.getOrNull(1) !in setOf("3", "4")) || (it[0] == "LRCLIB" && it.getOrNull(1) != "4") }
        private const val WEEK = 7L * 24 * 3600 * 1000
        private val stampRe = Regex("""\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?]""")
        private val tagRe = Regex("""\[[A-Za-z]+:[^\]]*]|<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>""")

        private fun cacheKey(t: Track): String {
            val md = java.security.MessageDigest.getInstance("MD5").digest(t.matchKey.toByteArray())
            return md.joinToString("") { "%02x".format(it) }
        }

        private fun stamp(ms: Long) = "%02d:%02d.%02d".format(ms / 60000, ms / 1000 % 60, ms % 1000 / 10)

        private fun stripFeat(s: String) = s.replace(Regex("""\s*[(\[](feat\.?|ft\.?|featuring|with)\s[^)\]]*[)\]]""", RegexOption.IGNORE_CASE), "").trim()

        /** Lead artist with its original casing ("Lady Gaga; Colby O'Donis" -> "Lady Gaga"). */
        private fun primaryArtistDisplay(s: String) =
            s.split(Regex("""\s*(;|,|&|/|\s+x\s+|\s+(feat\.?|ft\.?|featuring|with)\s+)\s*""", RegexOption.IGNORE_CASE)).firstOrNull { it.isNotBlank() }.orEmpty().trim()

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
