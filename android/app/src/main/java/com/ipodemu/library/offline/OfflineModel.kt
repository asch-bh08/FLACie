package com.ipodemu.library.offline

import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import org.json.JSONArray
import org.json.JSONObject

/** Where a downloaded song is in its life. */
enum class OfflineState { QUEUED, DOWNLOADING, DONE, FAILED }

/**
 * Why a song is kept offline: the person asked (MANUAL, never removed by itself), it is a favourite (FAVORITE, removed again when it stops being one) or it is in a
 * playlist the person keeps offline (PLAYLIST, removed again when it leaves every such playlist). An older app reading a saved PLAYLIST takes it as MANUAL: nothing is lost.
 */
enum class OfflineReason { MANUAL, FAVORITE, PLAYLIST }

/** One song of the offline library. [path] is the song's normal identity (its server address), so the queue, favourites and playlists keep working with it. */
class OfflineEntry(
    val key: String, val path: String, val title: String, val artist: String, val album: String, val albumArtist: String, val genre: String,
    val durationMs: Long, val artKey: String?, val trackNo: Int, val discNo: Int, val year: Int,
    var state: OfflineState, var reason: OfflineReason, var bytes: Long, var total: Long, val addedMs: Long, var error: String? = null,
    /** The file extension the server's answer gave (flac, mp3 ...), known once the download has started. */
    var ext: String = "",
    /** The song's size as the library knows it (before any download): small songs may come down on mobile data ([OfflineMath.okOnData]). */
    var sizeHint: Long = 0L,
    /** What this copy was made at ([OfflineQuality]), 0 for the server's own file. Set as its download starts, then never changed. */
    var kbps: Int = 0,
    /** The quality picked when it was saved (2e1: every download asks), -1: none asked (a liked song or a kept playlist), which starts at the last pick. */
    var want: Int = -1,
    /** A bigger copy on its way for a song kept under an older address (3j7): that older entry's key, which goes once this one has finished. */
    var replaces: String? = null,
) {
    fun toTrack(): Track = Track(
        path = path, title = title, artist = artist, album = album, albumArtist = albumArtist, genre = genre, trackNo = trackNo, discNo = discNo,
        durationMs = durationMs, year = year, isMusic = true, artKey = artKey, mtime = addedMs, size = if (total > 0) total else bytes, source = TrackSource.JELLYFIN,
    )

    val progress: Float get() = when {
        total > 0 -> (bytes.toFloat() / total).coerceIn(0f, 1f)
        // the server gives no size for a converted copy: by the size it should come to
        kbps > 0 && durationMs > 0 -> (bytes.toFloat() / OfflineQuality.bytes(kbps, durationMs)).coerceIn(0f, .99f)
        else -> 0f
    }
}

/**
 * The list of songs kept offline, saved as one JSON text. Pure (org.json only), unit-tested. The files themselves are named by [OfflineMath.fileName];
 * this class only knows which songs exist and in what state, so a crash between a file and the list loses at most a re-download.
 */
class OfflineIndex {
    private val map = LinkedHashMap<String, OfflineEntry>()

    val entries: List<OfflineEntry> get() = map.values.toList()
    val size: Int get() = map.size
    // a bigger copy still on its way (3j7): the finished older copy answers for its address until then
    // (by the link the entry itself keeps too: what [learn] found is not saved, so after a restart with no signal the song would not play)
    operator fun get(key: String): OfflineEntry? = map[key]?.takeIf { it.replaces == null || it.state == OfflineState.DONE }
        ?: sameAs[key]?.let { map[it] }?.takeIf { it.state == OfflineState.DONE }
        ?: map[key]?.replaces?.let { map[it] }?.takeIf { it.state == OfflineState.DONE } ?: map[key]
    fun has(key: String): Boolean = get(key) != null
    /** The finished copy [e] is to replace, or null. */
    fun replacedBy(e: OfflineEntry): OfflineEntry? = e.replaces?.let { map[it] }
    /** Whether [e] itself is still in the list: [get] may answer with the older copy it is to replace. */
    fun holds(e: OfflineEntry): Boolean = map[e.key] === e

    // a song whose file changed on the server (a FLAC in place of an MP3) comes back with a new address. The copy saved here is still that song: its
    // new key -> the saved one's. Without it the copy was deleted and fetched again, and favourites ready offline dropped from 59 to 19 (owner, 16 Dec:
    // "…")
    private val sameAs = HashMap<String, String>()
    private var named: Map<String, List<OfflineEntry>> = emptyMap(); private var namedFor = -1 to -1

    /** Looks for a finished copy of each of [songs] kept under an earlier address: the same title and artist, and the same length within 3 s.
     *  True when a bigger copy was put in line for one of them: the caller saves the list and starts the downloads. */
    fun learn(songs: List<Track>): Boolean {
        var queued = false
        val missing = songs.filter { it.source == TrackSource.JELLYFIN && it.durationMs > 0 && !has(OfflineMath.keyOf(it.path)) }
        if (missing.isEmpty() || map.isEmpty()) return false
        val now = map.size to doneCount   // the names are worked out again only when the saved songs change
        if (now != namedFor) { named = map.values.filter { it.state == OfflineState.DONE }.groupBy { com.ipodemu.library.matchKey(it.title, it.artist) }; namedFor = now }
        for (t in missing) named[com.ipodemu.library.matchKey(t.title, t.artist)]
            ?.filter { holds(it) && it.title.equals(t.title, ignoreCase = true) && kotlin.math.abs(it.durationMs - t.durationMs) <= 3_000 }
            ?.minByOrNull { kotlin.math.abs(it.durationMs - t.durationMs) }?.let { old ->
                val key = OfflineMath.keyOf(t.path)
                sameAs[key] = old.key
                // a bigger file than the copy kept here (owner, 20 Dec, 3j7): it comes down too, at the same pick, and takes over once finished
                if (OfflineUpgrade.worth(t.size, old) && map[key] == null) {
                    map[key] = OfflineEntry(key, t.path, t.title, t.artist, t.album, t.albumArtist, t.genre, t.durationMs, t.artKey, t.trackNo, t.discNo, t.year,
                        OfflineState.QUEUED, old.reason, 0L, 0L, old.addedMs, sizeHint = t.size,
                        want = if (old.want >= 0) old.want else if (old.kbps > 0) old.kbps else -1, replaces = old.key)
                    queued = true
                }
            }
        return queued
    }

    /** A bigger copy ([fresh]) has finished: the older entry it replaces leaves the index and is returned (its file is the caller's to delete). */
    fun upgraded(fresh: OfflineEntry): OfflineEntry? {
        val oldKey = fresh.replaces ?: return null
        fresh.replaces = null
        sameAs.remove(fresh.key)
        sameAs.entries.removeAll { it.value == oldKey }
        val old = map.remove(oldKey) ?: return null
        namedFor = -1 to -1   // one out, one in: the counts [learn] goes by are the same, the songs are not
        fresh.reason = old.reason   // saved by hand, or let go by its playlist, while the new copy was on its way
        // the server changed it again meanwhile: the copy after this one now stands behind this one, or goes when it is no bigger
        for (e in map.values.filter { it.replaces == oldKey }) if (OfflineUpgrade.worth(e.sizeHint, fresh)) e.replaces = fresh.key else map.remove(e.key)
        return old
    }

    /** What came down for [fresh] is no bigger than the copy it was to replace (the library's size was wrong): that copy stays, and [fresh] goes. */
    fun keepOld(fresh: OfflineEntry, gotBytes: Long): Boolean {
        val old = fresh.replaces?.let { map[it] }?.takeIf { it.state == OfflineState.DONE } ?: return false
        if (old.kbps > 0 || gotBytes > old.bytes) return false
        stopUpgrade(fresh)
        return true
    }

    /** The bigger copy [fresh] is not wanted: the song stays as it is on the phone, and a file of that size is not fetched again. */
    fun stopUpgrade(fresh: OfflineEntry) {
        if (!holds(fresh)) return
        map.remove(fresh.key)
        fresh.replaces?.let { map[it] }?.let { old -> old.sizeHint = maxOf(old.sizeHint, fresh.sizeHint); sameAs[fresh.key] = old.key }
    }

    /** Takes a song off the phone with all there is of it: the copy that plays and a bigger one on its way. Returns the entries that went (their files are the caller's to delete). */
    fun removeSong(key: String): List<OfflineEntry> {
        val main = get(key) ?: return emptyList()
        val gone = map.values.filter { it === main || it.key == key || it.replaces == main.key }
        for (e in gone) map.remove(e.key)
        return gone
    }

    /** Adds a song to download (or, when it is already there, upgrades FAVORITE to MANUAL or PLAYLIST and re-queues a failed one). Returns the entry. */
    fun add(t: Track, reason: OfflineReason, nowMs: Long, want: Int = -1): OfflineEntry {
        val key = OfflineMath.keyOf(t.path)
        // the bigger copy of a song that is here failed: asked again, it goes again (the copy here answered for it, and nothing happened)
        map[key]?.let { if (it.replaces != null && it.state == OfflineState.FAILED) { it.state = OfflineState.QUEUED; it.error = null } }
        val have = get(key)
        if (have != null) {
            if (reason == OfflineReason.MANUAL) have.reason = OfflineReason.MANUAL
            else if (reason == OfflineReason.PLAYLIST && have.reason == OfflineReason.FAVORITE) have.reason = OfflineReason.PLAYLIST
            if (have.state == OfflineState.FAILED) { have.state = OfflineState.QUEUED; have.error = null }
            // asked again before it started: the new pick
            if (want >= 0 && have.bytes == 0L && have.state != OfflineState.DONE) have.want = want
            return have
        }
        val e = OfflineEntry(key, t.path, t.title, t.artist, t.album, t.albumArtist, t.genre, t.durationMs, t.artKey, t.trackNo, t.discNo, t.year, OfflineState.QUEUED, reason, 0L, 0L, nowMs, sizeHint = t.size.coerceAtLeast(0L), want = want)
        map[key] = e
        return e
    }

    fun remove(key: String): OfflineEntry? = map.remove(get(key)?.key ?: key)
    fun clear() { map.clear(); sameAs.clear() }

    /** The next song to download: queued ones in the order they were added; a song left "downloading" by a crash counts as queued. */
    fun next(): OfflineEntry? = map.values.firstOrNull { it.state == OfflineState.QUEUED || it.state == OfflineState.DOWNLOADING }
    /** The next song to download that [ok] allows (the first small one, while only those may come down on mobile data). */
    fun nextWhere(ok: (OfflineEntry) -> Boolean): OfflineEntry? = map.values.firstOrNull { (it.state == OfflineState.QUEUED || it.state == OfflineState.DOWNLOADING) && ok(it) }

    val doneBytes: Long get() = map.values.filter { it.state == OfflineState.DONE }.sumOf { it.bytes }
    val doneCount: Int get() = map.values.count { it.state == OfflineState.DONE }
    val pendingCount: Int get() = map.values.count { it.state == OfflineState.QUEUED || it.state == OfflineState.DOWNLOADING }
    val failedCount: Int get() = map.values.count { it.state == OfflineState.FAILED }

    fun encode(): String {
        val a = JSONArray()
        for (e in map.values) a.put(JSONObject()
            .put("k", e.key).put("p", e.path).put("ti", e.title).put("ar", e.artist).put("al", e.album).put("aa", e.albumArtist).put("g", e.genre)
            .put("d", e.durationMs).put("ak", e.artKey ?: "").put("tn", e.trackNo).put("dn", e.discNo).put("y", e.year)
            .put("st", e.state.name).put("r", e.reason.name).put("b", e.bytes).put("t", e.total).put("ad", e.addedMs).put("er", e.error ?: "").put("x", e.ext).put("sh", e.sizeHint).put("q", e.kbps).put("w", e.want).put("rp", e.replaces ?: ""))
        return JSONObject().put("v", VERSION).put("e", a).toString()
    }

    companion object {
        const val VERSION = 1

        /** A broken or foreign file gives an empty list: the files on disk are then found by [OfflineMath.orphans] and removed. */
        fun decode(json: String?): OfflineIndex {
            val idx = OfflineIndex()
            if (json.isNullOrBlank()) return idx
            val root = try { JSONObject(json) } catch (_: Exception) { return idx }
            if (root.optInt("v", 0) != VERSION) return idx
            val arr = root.optJSONArray("e") ?: return idx
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                val key = o.optString("k"); val path = o.optString("p")
                if (key.isEmpty() || path.isEmpty()) continue
                val state = runCatching { OfflineState.valueOf(o.optString("st")) }.getOrDefault(OfflineState.QUEUED)
                val reason = runCatching { OfflineReason.valueOf(o.optString("r")) }.getOrDefault(OfflineReason.MANUAL)
                idx.map[key] = OfflineEntry(key, path, o.optString("ti"), o.optString("ar"), o.optString("al"), o.optString("aa"), o.optString("g"), o.optLong("d"),
                    o.optString("ak").ifEmpty { null }, o.optInt("tn"), o.optInt("dn"), o.optInt("y"), state, reason, o.optLong("b"), o.optLong("t"), o.optLong("ad"), o.optString("er").ifEmpty { null }, o.optString("x"), o.optLong("sh"), o.optInt("q"), o.optInt("w", -1), o.optString("rp").ifEmpty { null })
            }
            for (e in idx.map.values) if (e.replaces != null && e.replaces !in idx.map) e.replaces = null   // what it was to replace is gone: a download like any other
            return idx
        }
    }
}

/** What to do with a partly downloaded file after the server answered a request that asked to continue from byte [OfflineMath.rangeStart]. */
sealed interface ResumeDecision {
    /** Keep the .part file and append the body (the server honoured the range). */
    data class Append(val from: Long) : ResumeDecision
    /** Throw the .part file away and write the body from the start (the server sent the whole file). */
    data object Restart : ResumeDecision
    /** The part file already is the whole song. */
    data object Complete : ResumeDecision
    /** The answer is an error. */
    data class Fail(val code: Int) : ResumeDecision
}

object OfflineMath {
    /** A failure that passes on its own (the network changed, the server didn't answer for a moment): the song waits and tries again, never failed for it. */
    fun passing(message: String?): Boolean = message != null && (message.contains("network changed", true) || message.contains("not answering", true)
        || message.contains("timeout", true) || message.contains("timed out", true) || message.contains("Unable to resolve host", true))
    /** The same stable key the speed memory uses: the Jellyfin item id, so the key survives an address change of the server. */
    fun keyOf(path: String): String = com.ipodemu.playback.SpeedPolicy.keyOf(path)

    /** A file name that is safe on every file system: the key with anything unusual turned into an underscore, plus the extension. */
    fun fileName(key: String, ext: String): String {
        val safe = key.map { if (it.isLetterOrDigit() || it == '-' || it == '_') it else '_' }.joinToString("").take(80).ifEmpty { "item" }
        val e = ext.lowercase().filter { it.isLetterOrDigit() }.take(5).ifEmpty { "bin" }
        return "$safe.$e"
    }

    /** The extension from a server Content-Type or Content-Disposition (falls back to the container name Jellyfin sent, else "bin"). */
    fun extensionFor(contentType: String?, disposition: String?): String {
        Regex("""filename\*?=(?:UTF-8'')?"?([^";]+)"?""", RegexOption.IGNORE_CASE).find(disposition ?: "")?.groupValues?.get(1)?.substringAfterLast('.', "")?.takeIf { it.length in 2..5 }?.let { return it.lowercase() }
        return when (contentType?.substringBefore(';')?.trim()?.lowercase()) {
            "audio/flac", "audio/x-flac" -> "flac"; "audio/mpeg", "audio/mp3" -> "mp3"; "audio/mp4", "audio/m4a", "audio/x-m4a", "audio/aac" -> "m4a"
            "audio/ogg", "audio/vorbis" -> "ogg"; "audio/opus" -> "opus"; "audio/wav", "audio/x-wav", "audio/wave" -> "wav"; "audio/x-ms-wma" -> "wma"; else -> "bin"
        }
    }

    /** The Range header to continue a part file, or null to start from the beginning. */
    fun rangeHeader(partBytes: Long): String? = if (partBytes > 0) "bytes=$partBytes-" else null

    /** [contentRange] is the answer's Content-Range ("bytes 100-999/1000"); [contentLength] the answer's Content-Length (-1 unknown). */
    fun decide(partBytes: Long, code: Int, contentRange: String?, contentLength: Long): ResumeDecision {
        if (code == 416) return if (partBytes > 0) ResumeDecision.Complete else ResumeDecision.Fail(code)   // asked for bytes past the end: we have it all
        if (code == 206) {
            val start = Regex("""bytes\s+(\d+)-""").find(contentRange ?: "")?.groupValues?.get(1)?.toLongOrNull()
            return if (start == partBytes) ResumeDecision.Append(partBytes) else ResumeDecision.Restart   // a range that does not start where we stopped cannot be appended
        }
        if (code == 200) return ResumeDecision.Restart
        return ResumeDecision.Fail(code)
    }

    /** The whole size of the song from an answer (Content-Range total wins over Content-Length plus what we have); -1 when unknown. */
    fun totalSize(code: Int, partBytes: Long, contentRange: String?, contentLength: Long): Long {
        if (code == 206) Regex("""/(\d+)\s*$""").find(contentRange ?: "")?.groupValues?.get(1)?.toLongOrNull()?.let { return it }
        if (code == 206 && contentLength >= 0) return partBytes + contentLength
        return if (code == 200 && contentLength >= 0) contentLength else -1L
    }

    /** Whether downloading may go on now: never with no network, and not on mobile data when the person asked for Wi-Fi only. */
    fun networkAllowed(wifiOnly: Boolean, connected: Boolean, metered: Boolean): Boolean = connected && !(wifiOnly && metered)

    /** A song this size or smaller may come down on mobile data with "Wi-Fi only" on (most single songs; a FLAC album track is 20-40 MB). */
    const val SMALL_ON_DATA = 45L * 1024 * 1024
    /** At most this much a day on mobile data for those songs. */
    const val DATA_DAY_CAP = 200L * 1024 * 1024

    /**
     * Whether a waiting song may come down on mobile data although downloads are "Wi-Fi only": a favourite or a song picked on its own, small enough,
     * within the day's allowance. Playlists wait for Wi-Fi. (Owner, 3 Dec: a favourite sat at "waiting" on mobile data and stayed stuck after; "…".) A song whose size the library doesn't know waits.
     */
    fun okOnData(e: OfflineEntry, usedTodayBytes: Long, kbps: Int = 0): Boolean {
        val size = OfflineQuality.expect(kbps, e.sizeHint, e.durationMs)
        return e.reason != OfflineReason.PLAYLIST && size in 1..SMALL_ON_DATA && usedTodayBytes + (size - e.bytes).coerceAtLeast(0L) <= DATA_DAY_CAP
    }

    /** One downloaded album's share of the space: its name, artist, how many songs and bytes (finished downloads only). */
    data class AlbumUse(val album: String, val artist: String, val songs: Int, val bytes: Long, val paths: List<String>)

    /** The downloaded albums by the space they take, biggest first (the Offline screen's "By album"). */
    fun byAlbum(entries: List<OfflineEntry>): List<AlbumUse> =
        entries.filter { it.state == OfflineState.DONE }
            .groupBy { it.albumArtist.ifEmpty { it.artist }.lowercase() + "|" + it.album.lowercase() }
            .map { (_, l) -> AlbumUse(l[0].album.ifEmpty { "Unknown album" }, l[0].albumArtist.ifEmpty { l[0].artist }, l.size, l.sumOf { it.bytes }, l.map { it.path }) }
            .sortedByDescending { it.bytes }

    /** Offline and storage's songs as they are shown: the finished ones, newest first, then the rest. */
    fun newestFirst(entries: List<OfflineEntry>): List<OfflineEntry> = entries.sortedWith(compareBy({ it.state != OfflineState.DONE }, { -it.addedMs }))

    /** Why downloading waits right now, in the words the Offline screen and the notification show; null when it may go on. */
    fun waitReason(paused: Boolean, wifiOnly: Boolean, connected: Boolean, metered: Boolean): String? = when {
        paused -> "Paused"
        networkAllowed(wifiOnly, connected, metered) -> null
        wifiOnly && connected -> "Waiting for Wi-Fi"
        else -> "Waiting for a connection"
    }

    /** Files in the offline folder that no entry owns (left by a crash or an older list): safe to delete. Part files of queued entries are kept. */
    /**
     * Whether a song already on the phone is still whole (owner, 18 Dec, 2g2: "…"): null when it is fine, else why it is fetched again. [whole] is [OfflineQuality.whole] on the file's tail; [expected] 0 = size unknown.
     */
    fun recheck(exists: Boolean, length: Long, expected: Long, head: ByteArray, whole: Boolean): String? = when {
        !exists -> "the file is gone"
        length <= 0L -> "the file is empty"
        expected > 0 && length < expected -> "only $length of $expected bytes"
        head.isNotEmpty() && (head[0] == '<'.code.toByte() || head[0] == '{'.code.toByte()) -> "the server's error page, not a song"
        !whole -> "the copy stops early"
        else -> null
    }

    fun orphans(files: List<String>, index: OfflineIndex): List<String> {
        val owned = HashSet<String>()
        for (e in index.entries) { owned += stem(fileName(e.key, "x")) }
        return files.filter { f -> val s = stem(f.removeSuffix(".part")); s !in owned }
    }
    private fun stem(name: String) = name.substringBeforeLast('.', name).let { s -> if (s.isEmpty()) name else s }

    /** "1 song", "3 songs". */
    fun songs(n: Int): String = if (n == 1) "1 song" else "$n songs"

    /** The short message when the downloads are done; a very long title is left out, so the chip or the bar can still say it. */
    fun savedWords(n: Int, title: String): String? = when {
        n <= 0 -> null
        n == 1 && title.length in 1..60 -> "Saved “$title” offline"
        else -> "Saved ${songs(n)} offline"
    }

    /** The second line of a song's row in Offline music: the artist (else the album), or for a failed song why it failed, so the one-line row can't cut the reason off. */
    fun rowDetail(state: OfflineState, artist: String, album: String, error: String?): String =
        if (state == OfflineState.FAILED) whyFailed(error) ?: "Could not download" else artist.ifEmpty { album }

    /** After [error] on [oldPath]: true when the library has the song under another Jellyfin item ([newPath]) worth downloading instead (the server lost the old one). */
    fun refetchAs(error: String?, oldPath: String, newPath: String?): Boolean = error == "http 404" && newPath != null && keyOf(newPath) != keyOf(oldPath)

    /** A failed song's error in words a listener follows, keeping the code so it can be looked into ("Not on the server (http 404)"); other errors as they are. */
    fun whyFailed(error: String?): String? {
        if (error == null) return null
        val code = Regex("""^http (\d{3})$""").find(error)?.groupValues?.get(1)?.toInt()
        return when {
            code == 404 -> "Not on the server ($error)"
            code == 401 || code == 403 -> "The server said no ($error)"
            code != null && code >= 500 -> "The server had a problem ($error)"
            error.contains("timeout", ignoreCase = true) || error.contains("timed out", ignoreCase = true) -> "The connection was too slow or dropped ($error)"
            else -> error
        }
    }

    /** "1.4 GB", "230 MB", "12 KB". */
    fun formatBytes(b: Long): String {
        val v = b.coerceAtLeast(0L).toDouble()
        return when {
            v >= 1e9 -> "%.1f GB".format(java.util.Locale.ROOT, v / 1e9)
            v >= 1e6 -> "%.0f MB".format(java.util.Locale.ROOT, v / 1e6)
            v >= 1e3 -> "%.0f KB".format(java.util.Locale.ROOT, v / 1e3)
            else -> "${b.coerceAtLeast(0L)} B"
        }
    }

    /** The size to expect for a song whose size the server did not say: a typical lossless file is about 7 MB a minute; with no length, 40 MB. */
    fun estimateBytes(t: Track, kbps: Int): Long = if (kbps > 0 && t.durationMs > 0) OfflineQuality.expect(kbps, t.size, t.durationMs) else estimateBytes(t)
    fun estimateBytes(t: Track): Long = if (t.size > 0) t.size else if (t.durationMs > 0) t.durationMs / 60_000L * 7_000_000L + 3_000_000L else 40_000_000L
}

/** When a song kept offline has a new file on the server (owner, 20 Dec, 3j7: "…"): only a bigger file comes down. A copy saved here at a lower quality is judged by its original's size, so a
 *  new file merely bigger than the shrunk copy does not fetch it again. Pure. */
object OfflineUpgrade {
    /** The quality the bigger copy comes down at: the pick the copy here was saved with. One saved as the server's own file, with no pick kept, stays that
     *  when the last pick ([last]) would have shrunk it: a pick made since replaced an original by a small Opus copy. */
    fun pick(old: OfflineEntry, last: Int): Int = when {
        old.want >= 0 -> old.want
        old.kbps > 0 -> old.kbps
        OfflineQuality.fetch(last, if (old.total > 0) old.total else old.bytes, old.durationMs) == 0 -> last
        else -> 0
    }

    /** The [library]'s songs that may be the new copy of a finished one in [entries] whose own address the library no longer has: few, so [OfflineIndex.learn]
     *  need not look at every song. A second copy beside the one kept is not a new copy of it. */
    fun candidates(library: List<Track>, entries: List<OfflineEntry>): List<Track> {
        val done = entries.filter { it.state == OfflineState.DONE }
        if (done.isEmpty() || library.isEmpty()) return emptyList()
        val here = library.mapTo(HashSet()) { OfflineMath.keyOf(it.path) }
        val titles = done.filter { it.key !in here }.mapTo(HashSet()) { it.title.lowercase() }
        return if (titles.isEmpty()) emptyList() else library.filter { it.title.lowercase() in titles }
    }

    fun worth(newSize: Long, old: OfflineEntry): Boolean {
        if (newSize <= 0) return false
        val saved = if (old.total > 0) old.total else old.bytes
        val base = if (old.kbps > 0) old.sizeHint else maxOf(saved, old.sizeHint)
        return base > 0 && newSize > base
    }
}

/** Which favourites to download and which downloaded favourites to let go of. Pure. */
object AutoDownloadPlan {
    class Plan(val add: List<Track>, val removeKeys: List<String>)

    /** Space always left free on the phone by automatic downloads, whatever the limit ("No limit" included). */
    const val RESERVE_BYTES = 2_000_000_000L

    /**
     * [favorites]: the favourite songs now (Jellyfin songs only). [index]: what is offline. [limitBytes]: the most the person wants kept offline (0 = no limit).
     * Songs are added in the order given until the estimated total would pass the limit; a FAVORITE entry whose song is no longer a favourite is removed
     * (a MANUAL one never is). [freeBytes]: the space free on the phone now (null: not known); downloads stop [RESERVE_BYTES] short of filling it.
     */
    fun plan(favorites: List<Track>, index: OfflineIndex, limitBytes: Long, freeBytes: Long? = null, kbps: Int = 0): Plan {
        index.learn(favorites)
        val favKeys = favorites.mapTo(HashSet()) { t -> OfflineMath.keyOf(t.path).let { index[it]?.key ?: it } }
        // a bigger copy on its way stands with the copy it replaces (3j7): it goes only when that one goes
        val gone = index.entries.filter { it.reason == OfflineReason.FAVORITE && it.replaces == null && it.key !in favKeys }.mapTo(HashSet()) { it.key }
        val remove = index.entries.filter { it.key in gone || it.replaces in gone }.map { it.key }
        // the favourites limit counts favourites only: the playlists kept offline filled it and no favourite came down for a week (owner, 14 Dec)
        var used = index.entries.filter { it.key !in remove && (it.reason == OfflineReason.FAVORITE || it.key in favKeys) }.sumOf { if (it.total > 0) it.total else if (it.bytes > 0) it.bytes else OfflineMath.estimateBytes(it.toTrack(), kbps) }
        val add = ArrayList<Track>()
        // what is still to come down of entries already queued takes from the free space too
        var room = freeBytes?.let { it - RESERVE_BYTES - index.entries.filter { e -> e.state != OfflineState.DONE }.sumOf { e -> (OfflineMath.estimateBytes(e.toTrack(), kbps) - e.bytes).coerceAtLeast(0L) } }
        for (t in favorites) {
            if (t.source != TrackSource.JELLYFIN) continue
            if (index.has(OfflineMath.keyOf(t.path))) continue
            val est = OfflineMath.estimateBytes(t, kbps)
            if (limitBytes > 0 && used + est > limitBytes) break
            if (room != null && est > room) break
            used += est; add += t
            if (room != null) room -= est
        }
        return Plan(add, remove)
    }

    /** How many favourites can play with no signal ([ready]: downloaded, or the phone's own music), of [total]; [waiting]: on their way. */
    data class Ready(val ready: Int, val total: Int, val waiting: Int)

    fun ready(favorites: List<Track>, index: OfflineIndex): Ready {
        index.learn(favorites)
        val list = favorites.distinctBy { it.path }
        var ready = 0; var waiting = 0
        for (t in list) {
            if (t.source == TrackSource.LOCAL) { ready++; continue }
            when (index[OfflineMath.keyOf(t.path)]?.state) {
                OfflineState.DONE -> ready++
                OfflineState.QUEUED, OfflineState.DOWNLOADING -> waiting++
                else -> {}
            }
        }
        return Ready(ready, list.size, waiting)
    }

    /** "120 of 140 favourites ready offline, 12 downloading"; no "..." and nothing cut (owner's rule). */
    fun readyLine(r: Ready): String = when {
        r.total == 0 -> "No liked songs yet"
        r.ready >= r.total -> "All ${r.total} liked songs ready offline"
        else -> "${r.ready} of ${r.total} liked songs ready offline" + if (r.waiting > 0) ", ${r.waiting} downloading" else ""
    }
}
