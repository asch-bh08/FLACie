package com.ipodemu.library

import org.json.JSONObject
import java.io.File

/**
 * What the app knows about each saved Jellyfin cover, so a picture is requested once and never again unless the server's picture changed:
 *  - [stored]: the image tag of the picture on disk (the file the server sent), and its ETag;
 *  - [want]: the image tag the server's listing last reported for that item. A tag is a hash of the picture: when it differs from
 *    [stored] the picture was replaced, and only then is it fetched again (with If-None-Match, so an unchanged file costs a 304).
 * Keys are the cover keys ("jf" + item id); the Now Playing size has its own entries (prefix "F").
 */
class CoverIndex {
    /** [missAt] / [missTag]: the server said it has no picture (404) at that time while the listing's tag was [missTag]: not asked again until the tag changes or [MISS_TTL_MS] passes. */
    class Entry(var stored: String?, var want: String?, var etag: String?, var missAt: Long = 0L, var missTag: String? = null) {
        /** The server is asked once whether the saved picture is still its own ([askAgain]); an unchanged one costs a 304. Kept over a restart. */
        var ask = false
    }

    private val map = HashMap<String, Entry>()
    @Volatile var dirty = false; private set

    @Synchronized fun entry(key: String): Entry? = map[key]

    /**
     * A file that exists is current unless the server reported another tag for it. A missing file needs a fetch, except when the server
     * already said "no picture" for this very tag a short while ago (an album without art would otherwise be asked for again and again).
     */
    @Synchronized fun needsFetch(key: String, fileExists: Boolean, now: Long = System.currentTimeMillis()): Boolean {
        val e = map[key]
        if (!fileExists) {
            if (e != null && e.missAt > 0 && e.missTag == e.want && now - e.missAt < MISS_TTL_MS) return false
            return true
        }
        e ?: return false
        if (e.ask) return true
        return e.want != null && e.want != e.stored
    }

    /** The server answered 404: there is no picture for [key] at its current tag. */
    @Synchronized fun noPicture(key: String, now: Long = System.currentTimeMillis()) {
        val e = map.getOrPut(key) { Entry(null, null, null) }
        e.missAt = now; e.missTag = e.want; dirty = true
    }

    /** The server's listing says these covers have these tags. Returns the keys whose saved picture is now out of date. */
    @Synchronized fun noteWanted(tags: Map<String, String>): List<String> {
        val changed = ArrayList<String>()
        for ((k, t) in tags) {
            // the Now Playing size has an entry only once it was fetched (not a second entry for every cover of a 10,000-song library)
            for (key in listOf(k, "F$k")) {
                val e = map[key]
                if (e == null) { if (key == k) { map[key] = Entry(null, t, null); dirty = true } }
                else if (e.want != t) { e.want = t; dirty = true; if (e.stored != null && e.stored != t) changed += key }
            }
        }
        return changed
    }

    /** A fetch finished: the file now holds the picture with this tag (or the server said 304 for it). */
    @Synchronized fun saved(key: String, tag: String?, etag: String?) {
        val e = map.getOrPut(key) { Entry(null, tag, null) }
        e.stored = tag ?: e.want; e.etag = etag ?: e.etag
        e.missAt = 0L; e.missTag = null; e.ask = false
        if (tag != null) e.want = e.want ?: tag
        dirty = true
    }

    /** The saved picture of [key] may be older than the one just fetched in the other size: asked for again, the saved one shows meanwhile. */
    @Synchronized fun askAgain(key: String) { map.getOrPut(key) { Entry(null, null, null) }.ask = true }
    @Synchronized fun asking(key: String): Boolean = map[key]?.ask == true

    /** The file was deleted (cache eviction, cleaning): forget what it held. */
    @Synchronized fun forgetFile(key: String) { map[key]?.let { it.stored = null; it.etag = null; dirty = true } }

    @Synchronized fun clear() { map.clear(); dirty = true }
    @Synchronized fun size() = map.size

    @Synchronized fun toJson(): String {
        val o = JSONObject()
        for ((k, e) in map) o.put(k, org.json.JSONArray().put(e.stored ?: "").put(e.want ?: "").put(e.etag ?: "").put(e.missAt).put(e.missTag ?: "").put(if (e.ask) 1 else 0))
        o.put(RULES_KEY, org.json.JSONArray().put("").put("").put("").put(COVER_RULES))
        dirty = false
        return o.toString()
    }

    @Synchronized fun load(raw: String) {
        val o = JSONObject(raw)
        // saved under older rules for which cover a song has: a wrong picture kept its tag, so nothing would ever fetch it again (5a3)
        val older = (o.optJSONArray(RULES_KEY)?.optInt(3, 0) ?: 0) < COVER_RULES
        for (k in o.keys()) {
            if (k == RULES_KEY) continue
            val a = o.getJSONArray(k)
            val e = Entry(a.optString(0).ifEmpty { null }, a.optString(1).ifEmpty { null }, a.optString(2).ifEmpty { null }, a.optLong(3, 0L), a.optString(4).ifEmpty { null })
            e.ask = a.optInt(5, 0) == 1 || (older && (e.stored != null || e.etag != null))
            map[k] = e
        }
        if (older) dirty = true
    }

    companion object {
        /** Which cover a song has, as a number: raise it when the server's rules changed, and every saved picture is asked for once more when it is next
         *  shown (the saved one shows meanwhile; an unchanged one costs a 304). */
        const val COVER_RULES = 1
        /** The rules' number in the index file, written like an entry so that an older app reads past it. */
        internal const val RULES_KEY = "*rules"
    }
}

/** How long a "the server has no picture" answer is believed (a new picture normally arrives with a new tag in the listing, which ends it at once). */
private const val MISS_TTL_MS = 24L * 3600_000L

/** Cover URLs: one fixed size per use, so the server's own resized-image cache is hit every time. */
object JellyfinCovers {
    const val ROW_PX = 240
    const val ROW_QUALITY = 80
    const val FULL_PX = 960
    const val FULL_QUALITY = 85

    fun url(base: String, itemId: String, full: Boolean, tag: String?, webp: Boolean): String {
        val w = if (full) FULL_PX else ROW_PX; val q = if (full) FULL_QUALITY else ROW_QUALITY
        val t = if (tag.isNullOrEmpty()) "" else "&tag=$tag"
        return "${base.trimEnd('/')}/Items/$itemId/Images/Primary?maxWidth=$w&quality=$q&format=${if (webp) "webp" else "jpg"}$t"
    }
}

/** Free storage of the volume the cache lives on (a StatFs on the device, a fake in tests). */
interface StorageInfo {
    fun freeBytes(): Long
    fun totalBytes(): Long
}

/** The files oldest first, each one's date read once: a picture shown meanwhile gets a new date, and a sort that saw two dates for one file stopped the app at its start (31 Dec). */
fun List<File>.oldestFirst(): List<File> = map { it to it.lastModified() }.sortedBy { it.second }.map { it.first }

/** F3: the saved row tiles stay under a size cap (default 100 MB): over it, the oldest are deleted first until they fit. */
object TileCap {
    const val DEFAULT_BYTES = 100L * 1024 * 1024

    /** Deletes the least recently used [tiles] until the rest fit in [cap] bytes. Returns the deleted files. */
    fun trim(tiles: List<File>, cap: Long): List<File> {
        var total = tiles.sumOf { it.length() }
        val out = ArrayList<File>()
        for (f in tiles.oldestFirst()) {
            if (total <= cap) break
            val len = f.length()
            if (f.delete()) { total -= len; out += f }
        }
        return out
    }
}

/**
 * Past the tile cap, the least recently used covers are deleted first. Otherwise no fixed cap on the covers: everything stays while there is room. Only when the device's free storage is low (under 10 % or 1.5 GB)
 * are the least recently used covers deleted, oldest first, until there is room again.
 */
object CacheEvictor {
    const val MIN_FREE_BYTES = 1_500_000_000L
    const val MIN_FREE_FRACTION = 0.10

    fun needed(info: StorageInfo): Long {
        val target = maxOf((info.totalBytes() * MIN_FREE_FRACTION).toLong(), MIN_FREE_BYTES)
        return (target - info.freeBytes()).coerceAtLeast(0)
    }

    /** Files touched in the last half hour are never deleted: on a device that stays short of space the pictures being used right now must survive. */
    const val PROTECT_MS = 30 * 60_000L

    /**
     * Deletes the least recently used [files] (oldest first) until the shortfall (plus a 5 % margin of the target) is covered, and only while
     * the device is short of space. Returns the deleted files.
     */
    fun evict(files: List<File>, info: StorageInfo, now: Long = System.currentTimeMillis()): List<File> {
        val short = needed(info)
        if (short <= 0) return emptyList()
        val goal = short + (maxOf((info.totalBytes() * MIN_FREE_FRACTION).toLong(), MIN_FREE_BYTES) / 20)
        var freed = 0L
        val out = ArrayList<File>()
        for (f in files.oldestFirst()) {
            if (freed >= goal) break
            if (now - f.lastModified() < PROTECT_MS) break   // sorted oldest first: everything after this is newer still
            val len = f.length()
            if (f.delete()) { freed += len; out += f }
        }
        return out
    }
}

/**
 * Which pictures are still being asked for. The canvas themes draw rows every frame and cannot cancel anything: each draw of a row calls
 * [draw] + [want]. A request whose key was not asked for during the last [after] draws belongs to a row that scrolled away. A screen that
 * is not redrawn never counts as scrolled away (nothing newer was asked for).
 */
class ScrollWatch(private val after: Int = 80) {
    private val draws = java.util.concurrent.atomic.AtomicLong()
    private val wanted = HashMap<String, Long>()

    /** One picture was asked for by a draw; returns the draw number to pass to [want]. */
    fun draw(): Long = draws.incrementAndGet()
    @Synchronized fun want(key: String, n: Long) { wanted[key] = n }
    @Synchronized fun done(key: String) { wanted.remove(key) }
    @Synchronized fun scrolledOff(key: String): Boolean { val last = wanted[key] ?: return true; return draws.get() - last > after }
}

/** A failure that is probably temporary (no answer, a 5xx / 429, an empty body, the gate refusing): worth asking again. */
internal class TransientFailure : Exception()

/** The pause before the [n]th new try (1-based): 0.4 s, 0.8 s, 1.6 s ... up to 15 s, each between 70 % and 130 % of that so many rows do not all ask at the same instant. */
internal fun backoffMs(n: Int, random: Double): Long = ((400L shl (n - 1).coerceIn(0, 6)).coerceAtMost(15_000L) * (0.7 + 0.6 * random)).toLong()

/**
 * Runs [block], and again after a [backoffMs] pause each time it throws [TransientFailure], at most [attempts] times (unlimited by default: a row on screen keeps asking until it
 * gets its picture or scrolls away, which cancels this). [exhausted] gives the result when the attempts ran out. Cancellation always goes through.
 */
internal suspend fun <T> retryTransient(
    attempts: Int = Int.MAX_VALUE,
    sleep: suspend (Long) -> Unit = { kotlinx.coroutines.delay(it) },
    random: () -> Double = { kotlin.random.Random.nextDouble() },
    exhausted: () -> T,
    block: suspend () -> T,
): T {
    var n = 0
    while (true) {
        try { return block() }
        catch (_: TransientFailure) {
            if (++n >= attempts) return exhausted()
            sleep(backoffMs(n, random()))
        }
    }
}

/** Saving a cover picture so that rows asking for the same one at the same moment can never see, or leave behind, a missing or half-written file. */
object CoverFiles {
    private val counter = java.util.concurrent.atomic.AtomicLong()

    /**
     * Writes [bytes] to a file of its own next to [target] and renames it over [target] in one step. Before, every writer used one shared temporary name and deleted
     * [target] before the rename: with several songs of one album on screen (they share one cover), two downloads of the same picture wrote the same temporary file,
     * and one of them deleted the finished picture the other was about to decode, so some rows kept the placeholder for good.
     */
    fun saveAtomically(target: File, bytes: ByteArray) {
        target.parentFile?.mkdirs()
        val tmp = File(target.parentFile, target.name + "." + java.lang.Long.toHexString(System.nanoTime()) + "." + counter.incrementAndGet() + ".tmp")
        try {
            tmp.writeBytes(bytes)
            // one step that replaces an existing file (File.renameTo does not on Windows, where the tests run)
            try { java.nio.file.Files.move(tmp.toPath(), target.toPath(), java.nio.file.StandardCopyOption.ATOMIC_MOVE, java.nio.file.StandardCopyOption.REPLACE_EXISTING) }
            catch (_: java.nio.file.AtomicMoveNotSupportedException) { java.nio.file.Files.move(tmp.toPath(), target.toPath(), java.nio.file.StandardCopyOption.REPLACE_EXISTING) }
        } finally { if (tmp.exists()) tmp.delete() }
    }

    /**
     * The whole picture arrived: as long as the server said ([contentLength], -1 when it didn't), and a JPEG ends with its end mark, a PNG with IEND.
     * A cut-off JPEG still decodes, as its top strip over a grey block (owner, 6 Dec: Fancy's cover just after its download), so a cut-off one is never
     * kept or drawn. Other formats (WebP) are taken as they come.
     */
    fun complete(bytes: ByteArray, contentLength: Long = -1): Boolean {
        if (bytes.isEmpty()) return false
        if (contentLength >= 0 && contentLength != bytes.size.toLong()) return false
        return completeTail(bytes, bytes.size, head0 = bytes[0], head1 = if (bytes.size > 1) bytes[1] else 0)
    }

    /** [complete] for a saved file, reading only its first two and last 32 bytes. */
    fun complete(f: File): Boolean = try {
        java.io.RandomAccessFile(f, "r").use { r ->
            val n = r.length()
            if (n < 4) return false
            val h0 = r.readByte(); val h1 = r.readByte()
            val k = minOf(32L, n).toInt()
            val tail = ByteArray(k); r.seek(n - k); r.readFully(tail)
            completeTail(tail, k, h0, h1)
        }
    } catch (_: Exception) { true }   // can't tell: drawn as before

    private fun completeTail(b: ByteArray, size: Int, head0: Byte, head1: Byte): Boolean {
        val from = maxOf(0, size - 32)
        return when {
            // JPEG: FF D8 at the start, FF D9 at the end (some encoders pad a few bytes after it)
            head0 == 0xFF.toByte() && head1 == 0xD8.toByte() -> (from until size - 1).any { b[it] == 0xFF.toByte() && b[it + 1] == 0xD9.toByte() }
            // PNG: the IEND chunk closes it
            head0 == 0x89.toByte() && head1 == 'P'.code.toByte() -> (from until size - 3).any { b[it] == 'I'.code.toByte() && b[it + 1] == 'E'.code.toByte() && b[it + 2] == 'N'.code.toByte() && b[it + 3] == 'D'.code.toByte() }
            else -> true
        }
    }
}

/** What a row does with a cover (owner, 14 Dec: covers "…"): a saved copy always shows at
 *  once; when the server has a newer one it is fetched behind it (the next draw shows it). Only a cover never saved waits for the server. */
enum class CoverPlan {
    SHOW, SHOW_THEN_REFRESH, FETCH_FIRST;
    companion object {
        fun forLoad(index: CoverIndex, key: String, fileExists: Boolean): CoverPlan = when {
            !fileExists -> FETCH_FIRST
            index.needsFetch(key, true) -> SHOW_THEN_REFRESH
            else -> SHOW
        }
        /** The row size's key for a Now Playing size's ("F" + key) and back. */
        fun otherSize(key: String): String = if (key.startsWith("F")) key.substring(1) else "F$key"
        /** The server sent [key] a new picture over a saved one: the other size is forgotten, and its file is to be deleted by the caller, so both
         *  sizes show the same picture (owner, 20 Dec, 3g4: one song, two albums' covers). Returns the other size's key. */
        fun newPicture(index: CoverIndex, key: String): String = otherSize(key).also { index.forgetFile(it) }
        /** The server says [key]'s saved picture is no longer there (404): neither size keeps it, so no place goes on showing it beside one that shows
         *  none (3g4, 25 Dec). Returns the other size's key; the caller deletes both files. */
        fun gone(index: CoverIndex, key: String): String = otherSize(key).also { index.forgetFile(key); index.forgetFile(it); index.noPicture(key); index.noPicture(it) }
    }
}
