package com.ipodemu.library

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Handler
import android.os.Looper
import android.os.StatFs
import android.util.LruCache
import java.io.File
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.concurrent.Executors
import java.util.concurrent.ThreadFactory

/**
 * Cover-art store.
 *
 * Jellyfin covers: ONE fixed size per use, requested once and kept (see [CoverIndex]): 240 px WebP for list rows and cards, and a 960 px
 * picture only for Now Playing (only the last [FULL_KEEP] are kept). They are saved exactly as the server sent them (no re-encoding),
 * never requested again unless the picture's tag changed, never capped by size: they are deleted, least recently used first, only when
 * the device runs low on free storage ([CacheEvictor]). Requests go through the Jellyfin gate with the priority of whoever asked and are
 * cancelled when the asker leaves the screen.
 *
 * Other covers (local files, NAS, Plex, lookups) are 320 px JPEGs as before. [get] never blocks: it returns a cached bitmap or null
 * and decodes in the background, then calls [onLoaded] so the UI redraws.
 */
class ArtCache(private val dir: File) {
    private val mem = object : LruCache<String, Bitmap>(maxOf(24 * 1024 * 1024L, Runtime.getRuntime().maxMemory() / 6).toInt()) {
        override fun sizeOf(k: String, v: Bitmap) = v.byteCount
    }
    private val missing = HashSet<String>()
    private val pending = HashSet<String>()
    /** Decode and download threads run at background priority: on a low-power SoC they must never compete with the UI and render threads. */
    private val bgThreads = ThreadFactory { r ->
        Thread({ try { android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_BACKGROUND) } catch (_: Exception) {}; r.run() }, "art").apply { isDaemon = true }
    }
    private val exec = Executors.newFixedThreadPool(4, bgThreads)
    /** Bounded decoder for Compose rows: a fast fling used to start up to 64 JPEG decodes at once (Dispatchers.IO). Two threads; a row that scrolled away
     * is cancelled before it ever runs. */
    private val decoder: CoroutineDispatcher = Executors.newFixedThreadPool(2, bgThreads).asCoroutineDispatcher()
    /** inSampleSize for the 320 px row thumbnails of non-Jellyfin covers; set by the app from the screen density. */
    @Volatile var thumbSample = 3
    private val main = Handler(Looper.getMainLooper())
    private var notifyQueued = false
    private val ioScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    var onLoaded: (() -> Unit)? = null

    /** Downloads cover bytes for a key that has no file yet (Plex/downloads/NAS); null = none. Runs on a background thread. */
    @Volatile var fetcher: ((String) -> ByteArray?)? = null
    /** Jellyfin covers: (item id, full size?, image tag, etag of the saved copy, priority) -> the server's answer, or null when no server is set up. */
    @Volatile var jfFetch: (suspend (String, Boolean, String?, String?, Priority) -> GateResponse?)? = null
    /** When each key last failed: retried after a few minutes, since a failure is often a timeout, not a missing cover. */
    private val fetchFailed = HashMap<String, Long>()
    /** A search lists dozens of rows at once; unlimited parallel downloads timed most of them out over the internet. */
    private val fetchSlots = java.util.concurrent.Semaphore(4)

    // ---- Jellyfin covers ----------------------------------------------------------------------------------------

    private val jfDir = File(dir, "jf")
    val index = CoverIndex()
    private val indexFile = File(jfDir, "index.json")
    @Volatile var storage: StorageInfo = object : StorageInfo {
        override fun freeBytes() = try { StatFs(dir.path).availableBytes } catch (_: Exception) { Long.MAX_VALUE }
        override fun totalBytes() = try { StatFs(dir.path).totalBytes } catch (_: Exception) { 0L }
    }
    /** Which pictures the canvas themes still ask for (a drawn row asks every frame it is on screen): a request nobody asks for any more is dropped. */
    private val scroll = ScrollWatch(SCROLLED_OFF_AFTER)
    @Volatile private var savesSinceCheck = 0
    /** The most the saved row tiles may use on disk (F3); the oldest go first. */
    @Volatile var tileCapBytes = TileCap.DEFAULT_BYTES
    @Volatile private var indexLoaded = false
    /** inSampleSize for the 240 px row covers on screens that show them small (44-56 dp rows: 120 px is sharp even at 3x density). */
    @Volatile var jfThumbSample = 2

    /** Covers a person chose to replace a cover with (see MbService); null until the service exists. */
    @Volatile var pins: com.ipodemu.library.mb.CoverPins? = null
    /** A pin was set or removed: the pictures kept in memory for this key are dropped, so the next draw reads the right file. */
    fun pinChanged(key: String) { synchronized(this) { mem.remove(key); mem.remove("t$key"); mem.remove("F$key") } }

    private fun isJf(key: String) = key.startsWith("jf") && key.length > 2
    private fun jfId(key: String) = key.substring(2)
    private fun fullFile(key: String) = File(jfDir, jfId(key) + ".f")

    /** Called once at startup, off the main thread: loads what is known about saved covers, drops the old-format copies, checks free space. */
    fun start() {
        ioScope.launch {
            loadIndex()
            try { dir.listFiles { f -> f.isFile && f.name.startsWith("jf") }?.forEach { it.delete() } } catch (_: Exception) {}
            checkSpace()
        }
    }

    private fun loadIndex() {
        if (indexLoaded) return
        synchronized(index) {
            if (indexLoaded) return
            try { if (indexFile.exists()) index.load(indexFile.readText()) } catch (_: Exception) {}
            indexLoaded = true
        }
    }

    private var indexSaveQueued = false
    private fun saveIndexSoon() {
        synchronized(this) { if (indexSaveQueued) return; indexSaveQueued = true }
        ioScope.launch {
            kotlinx.coroutines.delay(8_000)
            synchronized(this@ArtCache) { indexSaveQueued = false }
            try { jfDir.mkdirs(); val tmp = File(indexFile.path + ".tmp"); tmp.writeText(index.toJson()); indexFile.delete(); tmp.renameTo(indexFile) } catch (_: Exception) {}
        }
    }

    /** The listing told us these covers' current tags: a saved picture with another tag is stale and is fetched again when it is next shown. */
    fun noteTags(tags: Map<String, String>) {
        if (tags.isEmpty()) return
        loadIndex()
        val stale = index.noteWanted(tags)
        if (stale.isNotEmpty()) synchronized(this) { for (k in stale) { mem.remove(k); mem.remove("t$k"); missing.remove(k) } }
        saveIndexSoon()
    }

    private fun touch(f: File) { val n = System.currentTimeMillis(); if (n - f.lastModified() > 6 * 3600_000L) try { f.setLastModified(n) } catch (_: Exception) {} }

    /**
     * [ensureJf], asking again with a growing pause (0.4 s, 0.8 s ... 15 s) while a failure looks temporary, for as long as the caller waits ([attempts] unlimited: a
     * row on screen, which cancels this when it scrolls away) or [attempts] times (background work, which then rests for [BACKGROUND_REST_MS]).
     * Before, one failed answer left the row without its picture for three minutes and nothing asked again until the row was drawn anew.
     */
    private suspend fun ensureJfRetrying(key: String, full: Boolean, p: Priority, attempts: Int = Int.MAX_VALUE): File? {
        val ik = if (full) "F$key" else key
        if (attempts != Int.MAX_VALUE) synchronized(this) { fetchFailed[ik]?.let { if (System.currentTimeMillis() - it < BACKGROUND_REST_MS) return (if (full) fullFile(key) else file(key)).takeIf { f -> f.exists() } } }
        return retryTransient(attempts, exhausted = {
            synchronized(this) { fetchFailed[ik] = System.currentTimeMillis() }
            (if (full) fullFile(key) else file(key)).takeIf { it.exists() }
        }) { ensureJf(key, full, p).also { synchronized(this) { fetchFailed.remove(ik) } } }
    }

    /** Throws [TransientFailure] when the failure is temporary; returns the file (maybe not there: "no picture") when it is settled. */
    private suspend fun ensureJf(key: String, full: Boolean, p: Priority): File? {
        loadIndex()
        val f = if (full) fullFile(key) else file(key)
        val ik = if (full) "F$key" else key
        val exists = f.exists()
        if (!index.needsFetch(ik, exists)) {
            if (!exists) index.entry(ik)?.let { e -> android.util.Log.i("FLACieCover", "${key.take(12)} not asked: miss remembered at ${e.missAt} tag=${e.missTag} want=${e.want}") }
            // a picture saved cut off before the check below existed (6 Dec) is fetched again, once a run per picture
            if (exists && checkedWhole.add(ik) && !withContext(Dispatchers.IO) { CoverFiles.complete(f) }) {
                android.util.Log.i("FLACieCover", "${key.take(12)} saved cut off: fetched again")
                withContext(Dispatchers.IO) { f.delete() }; index.forgetFile(ik)
                synchronized(this) { mem.remove(ik); mem.remove("t$key") }
                return ensureJf(key, full, p)
            }
            touch(f); return f
        }
        val fx = jfFetch ?: return f.takeIf { exists }
        val e = index.entry(ik)
        // the Now Playing size has no entry of its own until it was fetched once: it follows the listing's tag of the cover
        val want = e?.want ?: if (full) index.entry(key)?.want else null
        val asking = index.asking(ik)
        val r = try { fx(jfId(key), full, want, if (exists) e?.etag else null, p) }
        catch (c: CancellationException) { throw c }
        catch (x: Exception) { android.util.Log.i("FLACieCover", "${key.take(10)} failed: ${x.javaClass.simpleName} ${x.message}"); throw TransientFailure() }
        // null = no server is set up: nothing to ask
        if (r == null) return f.takeIf { exists }
        if (r.code !in 200..299 && r.code != 304) android.util.Log.i("FLACieCover", "${key.take(12)} http ${r.code} want=$want full=$full")
        if (r.code == 304 && exists) {
            index.saved(ik, want, e?.etag); saveIndexSoon(); touch(f)
            return f
        }
        if (r.code == 404) {
            // the server has no picture here: remembered (until its listing reports a tag, or a day passes), not asked for again on every scroll
            // and a picture kept from before goes: the server saying "none" now means what was saved was wrong or is gone (a wrong cover stayed for good)
            if (exists) {
                val other = CoverPlan.gone(index, ik)
                withContext(Dispatchers.IO) { f.delete(); (if (other.startsWith("F")) fullFile(key) else file(key)).delete() }
                synchronized(this) { mem.remove(key); mem.remove("t$key"); mem.remove("F$key") }
            } else { index.noPicture(ik); synchronized(this) { mem.remove(ik); mem.remove("t$key") } }
            saveIndexSoon()
            return null
        }
        // a picture cut off on the way (or served while the server was still writing it, just after a download) is not kept: asked again later
        if (r.code in 200..299 && r.body.isNotEmpty() && !CoverFiles.complete(r.body, if (r.headers["content-encoding"] == null) r.headers["content-length"]?.toLongOrNull() ?: -1 else -1)) {
            android.util.Log.i("FLACieCover", "${key.take(12)} came cut off (${r.body.size} bytes of ${r.headers["content-length"] ?: "?"}): not kept")
            throw TransientFailure()
        }
        if (r.code in 200..299 && r.body.isNotEmpty()) {
            checkedWhole.add(ik)
            withContext(Dispatchers.IO) { CoverFiles.saveAtomically(f, r.body) }
            index.saved(ik, want, r.headers["etag"]); saveIndexSoon()
            synchronized(this) { fetchFailed.remove(ik); mem.remove(ik); mem.remove("t$key") }
            // a new picture over a saved one: the other size goes too, so the row and Now Playing never show two albums' covers (3g4)
            if (exists && !asking) {
                val other = CoverPlan.newPicture(index, ik)
                withContext(Dispatchers.IO) { (if (other.startsWith("F")) fullFile(key) else file(key)).delete() }
                synchronized(this) { mem.remove(key); mem.remove("t$key"); mem.remove("F$key") }
            }
            // the big size came for the first time while a row size was saved earlier, maybe before the song got another album's copy: the row size is asked
            // for again, so the two agree (22 Dec, 3g4: only a big size already saved was compared, and it seldom is)
            if (full && !exists && file(key).exists()) {
                index.askAgain(key)
                ioScope.launch { try { ensureJfRetrying(key, false, Priority.BACKGROUND, BACKGROUND_ATTEMPTS) } catch (_: Exception) {} }
            }
            if (exists) main.post { newPictures[key] = (newPictures[key] ?: 0) + 1 }
            if (full) trimFull() else if (++savesSinceCheck >= 40) { savesSinceCheck = 0; withContext(Dispatchers.IO) { checkSpace() } }
            return f
        }
        throw TransientFailure()
    }

    /** How often a cover got another picture since the start: what is on screen loads it again ([rememberArt]). Main thread. */
    val newPictures = androidx.compose.runtime.mutableStateMapOf<String, Int>()

    /** The saved pictures already checked for being whole this run ([CoverFiles.complete]). */
    private val checkedWhole: MutableSet<String> = java.util.Collections.newSetFromMap(java.util.concurrent.ConcurrentHashMap())

    /** Only the last few Now Playing pictures are kept. */
    private fun trimFull() {
        try {
            val fulls = jfDir.listFiles { x -> x.name.endsWith(".f") }?.toList()?.oldestFirst()?.asReversed() ?: return
            for (x in fulls.drop(FULL_KEEP)) { x.delete(); index.forgetFile("Fjf" + x.name.removeSuffix(".f")); synchronized(this) { mem.remove("Fjf" + x.name.removeSuffix(".f")) } }
        } catch (_: Exception) {}
    }

    /** Deletes the least recently used covers when the device is low on storage; nothing happens while there is room. */
    fun checkSpace(): Int {
        val files = allFiles()
        // F3: the row tiles also stay under their size cap, oldest out first
        val capped = TileCap.trim(files.filter { it.name.endsWith(".r") || it.name.endsWith(".jpg") }, tileCapBytes)
        val gone = capped + CacheEvictor.evict(files - capped.toSet(), storage)
        for (g in gone) forgetByName(g.name)
        if (gone.isNotEmpty()) { android.util.Log.d("FLACieCache", "low storage: evicted ${gone.size} covers"); saveIndexSoon() }
        return gone.size
    }

    private fun allFiles(): List<File> {
        val out = ArrayList<File>()
        dir.listFiles()?.forEach { if (it.isFile) out += it }
        jfDir.listFiles()?.forEach { if (it.isFile && it.name != "index.json" && !it.name.endsWith(".tmp")) out += it }
        return out
    }

    private fun forgetByName(name: String) {
        val key = when { name.endsWith(".r") -> "jf" + name.removeSuffix(".r"); name.endsWith(".f") -> "Fjf" + name.removeSuffix(".f"); else -> name.removeSuffix(".jpg") }
        index.forgetFile(key)
        synchronized(this) { mem.remove(key); mem.remove("t$key") }
    }

    /** Bytes the covers use on disk. */
    fun sizeBytes(): Long = allFiles().sumOf { it.length() } + (if (indexFile.exists()) indexFile.length() else 0L)

    /** Settings > Clear cache: every saved cover goes; they are fetched again as needed. */
    fun clearAll() {
        try { dir.listFiles()?.forEach { if (it.isFile) it.delete() }; jfDir.listFiles()?.forEach { it.delete() } } catch (_: Exception) {}
        index.clear()
        synchronized(this) { mem.evictAll(); missing.clear(); fetchFailed.clear(); pending.clear() }
    }

    // ---- other covers -------------------------------------------------------------------------------------------

    private fun ensure(key: String): File {
        val f = file(key)
        if (f.exists()) return f
        val fx = fetcher ?: return f
        synchronized(this) { fetchFailed[key]?.let { if (System.currentTimeMillis() - it < RETRY_MS) return f } }
        fetchSlots.acquire()
        var busy = false
        try {
            if (f.exists()) return f // another request fetched it while this one waited
            val bytes = try { fx(key) } catch (e: Exception) { busy = e is CoverLookup.CatalogBusy; null }
            if (bytes != null) try { save(key, bytes); if (++savesSinceCheck >= 40) { savesSinceCheck = 0; checkSpace() } } catch (_: Exception) {}
        } finally { fetchSlots.release() }
        synchronized(this) { if (!f.exists()) fetchFailed[key] = System.currentTimeMillis() - (RETRY_MS - retryAfterMs(busy)) else fetchFailed.remove(key) }
        return f
    }

    init { dir.mkdirs(); jfDir.mkdirs() }

    // long keys (NAS folder covers carry their folder path) are hashed: file names stop at 255 characters
    fun file(key: String) = if (isJf(key)) File(jfDir, jfId(key) + ".r")
        else File(dir, CoverLookup.fileName(key))
    fun has(key: String) = file(key).exists()

    fun save(key: String, bytes: ByteArray) {
        if (has(key) || !CoverFiles.complete(bytes)) return   // (a cut-off picture is never kept)
        val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts)
        var sample = 1
        while (opts.outWidth / (sample * 2) >= MAX_PX) sample *= 2
        val bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample })
            ?: return
        val scaled = if (bmp.width > MAX_PX) Bitmap.createScaledBitmap(bmp, MAX_PX, MAX_PX * bmp.height / bmp.width, true) else bmp
        // in one step: two pages may ask for one cover at the same moment, and the second read the file while the first still wrote it: its top strip alone, for as long as it was on (31 Dec)
        val out = java.io.ByteArrayOutputStream(); if (scaled.compress(Bitmap.CompressFormat.JPEG, 88, out)) CoverFiles.saveAtomically(file(key), out.toByteArray())
    }

    /** A saved picture, sent on to the graphics chip straight away: else that is done in the very frame it first shows, a late one while a list scrolls (3g0, 3g1). */
    private fun decode(path: String, how: BitmapFactory.Options): Bitmap? = BitmapFactory.decodeFile(path, how)?.also { it.prepareToDraw() }

    private fun memKey(key: String, thumb: Boolean, full: Boolean) = if (full) "F$key" else if (thumb) "t$key" else key
    private fun sampleFor(key: String, thumb: Boolean, full: Boolean) = if (full) 1 else if (!thumb) 1 else if (isJf(key)) jfThumbSample else thumbSample

    /**
     * For the canvas themes (they draw every frame and cannot await): a cached bitmap or null, with the picture loaded in the background and
     * [onLoaded] called when it arrives. [thumb] = the small version for list rows. A Jellyfin cover is requested through the gate (Visible
     * priority) and the request is dropped when the row is no longer being drawn (it scrolled away) before it was served.
     */
    fun get(key: String?, thumb: Boolean = false): Bitmap? {
        if (key == null) return null
        val ck = memKey(key, thumb, false)
        val n = scroll.draw()
        val jf = isJf(key)
        synchronized(this) {
            mem.get(ck)?.let { return it }
            if (ck in missing) return null
            if (jf) scroll.want(ck, n)
            if (ck in pending) return null
            pending.add(ck)
        }
        if (jf) {
            ioScope.launch {
                var b: Bitmap? = null
                try {
                    val f = untilScrolledOff(ck) { ensureJfRetrying(key, false, Priority.VISIBLE) }
                    if (f != null && f.exists()) {
                        b = withContext(decoder) {
                            try { decode(f.path, BitmapFactory.Options().apply { inSampleSize = sampleFor(key, thumb, false) }) } catch (_: Exception) { null }
                        }
                        // a saved picture that does not decode is removed: the next draw of the row fetches it again
                        if (b == null) { f.delete(); index.forgetFile(key) }
                    }
                } catch (_: CancellationException) { /* scrolled away: nobody is waiting for it */ } catch (_: Exception) { }
                synchronized(this@ArtCache) { pending.remove(ck); scroll.done(ck); if (b != null) mem.put(ck, b) }
                if (b != null) main.post { onLoaded?.invoke() }
            }
            return null
        }
        exec.execute {
            val f = ensure(key)
            val b = try {
                if (f.exists()) decode(f.path, BitmapFactory.Options().apply { inSampleSize = sampleFor(key, thumb, false) }) else null
            } catch (_: Exception) { null }
            synchronized(this) {
                pending.remove(ck)
                // a remote cover that failed may be retried later (see ensure); only a local miss is final
                if (b == null) { if (fetcher == null || has(key)) missing.add(ck) } else { mem.put(ck, b) }
                Unit
            }
            if (b != null) main.post { onLoaded?.invoke() }
        }
        return null
    }

    private suspend fun <T> untilScrolledOff(ck: String, block: suspend () -> T): T = coroutineScope {
        val work = async { block() }
        val dog = launch { while (true) { delay(700); if (scroll.scrolledOff(ck)) { work.cancel(); break } } }
        try { work.await() } finally { dog.cancel() }
    }

    /** The first frame waits for Home's covers on disk (owner, 9 Nov: "…"); see [FirstFrameGate]. */
    val firstFrame = FirstFrameGate(android.os.SystemClock.elapsedRealtime())

    /** A row cover from memory, else decoded on the spot from the disk (a small file, a few ms); null when the disk lacks it. Only just after start
     *  ([FirstFrameGate.decodeNow]), so the first screen draws its covers instead of placeholders; later rows load in the background. */
    fun decodeDisk(key: String?, thumb: Boolean): Bitmap? {
        if (key == null) return null
        peek(key, thumb)?.let { return it }
        val f = pins?.file(key) ?: file(key).takeIf { it.exists() } ?: return null
        val b = try { decode(f.path, BitmapFactory.Options().apply { inSampleSize = sampleFor(key, thumb, false) }) } catch (_: Exception) { null } ?: return null
        synchronized(this) { mem.put(memKey(key, thumb, false), b) }
        return b
    }

    /**
     * Shelves that will show later (Home's newer playlists and recommendations, kept for the next time Home opens): their covers are fetched to the
     * disk and brought into memory now, in the background, so they are there when shown instead of loading in.
     */
    fun keepReady(keys: List<Pair<String, Boolean>>) {
        // looking on the disk for each of them is not for the thread that draws: Home asks this while it is being shown (24 Dec, 4i2)
        ioScope.launch {
            for ((k, thumb) in keys) {
                if (peek(k, thumb) != null) continue
                val bring = { ioScope.launch { try { load(k, thumb, false, Priority.BACKGROUND) } catch (_: Exception) {} }; Unit }
                if (has(k)) bring() else prefetch(k, done = bring)
            }
        }
    }

    /** Cached bitmap if already in memory (never loads). */
    fun peek(key: String?, thumb: Boolean = false, full: Boolean = false): Bitmap? {
        if (key == null) return null
        return synchronized(this) { mem.get(memKey(key, thumb, full && isJf(key))) }
    }

    /**
     * Loads (or returns the cached) bitmap for Compose callers. A missing Jellyfin cover is requested through the gate with [priority]
     * (rows on screen: Visible); if the caller is cancelled (the row scrolled away) the request is cancelled with it. The decode runs on
     * the bounded [decoder].
     */
    suspend fun load(key: String?, thumb: Boolean = false, full: Boolean = false, priority: Priority = Priority.VISIBLE): Bitmap? {
        if (key == null) return null
        val jf = isJf(key)
        val big = full && jf   // only Jellyfin covers have a second (Now Playing) size
        val ck = memKey(key, thumb, big)
        synchronized(this) { mem.get(ck)?.let { return it }; if (ck in missing) return null }
        // the rest looks on the disk, so never on the thread that draws: those looks were the app's own biggest cost while a list scrolled (16 Dec, 1q4)
        return withContext(Dispatchers.IO) { loadSaved(key, ck, thumb, jf, big, full, priority) }
    }

    private suspend fun loadSaved(key: String, ck: String, thumb: Boolean, jf: Boolean, big: Boolean, full: Boolean, priority: Priority): Bitmap? {
        // which picture Now Playing asks for (a wrong cover on the owner's phone could not be traced, 2 Nov)
        if (full) android.util.Log.i("FLACieCover", "now playing asks ${key.take(48)} pinned=${pins?.file(key) != null} saved=${(if (big) fullFile(key) else file(key)).exists()}")
        // a cover the person chose wins over the one from the server or the catalog
        pins?.file(key)?.let { pf ->
            val b = withContext(decoder) { try { decode(pf.path, BitmapFactory.Options().apply { inSampleSize = sampleFor(key, thumb, big) }) } catch (_: Exception) { null } }
            if (b != null) { synchronized(this) { mem.put(ck, b) }; return b }
        }
        // a saved copy shows at once, even when the server has a newer one: that one is fetched behind it, and the next draw shows it (owner,
        // 14 Dec: covers "…"; a library sync marked many saved covers out of date and each row then waited for the server)
        if (jf) {
            loadIndex()
            val saved = if (big) fullFile(key) else file(key)
            val ik = if (big) "F$key" else key
            if (CoverPlan.forLoad(index, ik, saved.exists()) == CoverPlan.SHOW_THEN_REFRESH) {
                val b = withContext(decoder) {
                    synchronized(this@ArtCache) { mem.get(ck) }?.let { return@withContext it }
                    try { decode(saved.path, BitmapFactory.Options().apply { inSampleSize = sampleFor(key, thumb, big) }) } catch (_: Exception) { null }
                }
                if (b != null) {
                    synchronized(this) { mem.put(ck, b) }
                    ioScope.launch { try { ensureJfRetrying(key, big, Priority.BACKGROUND, BACKGROUND_ATTEMPTS) } catch (_: Exception) {} }
                    return b
                }
            }
        }
        var damaged = 0
        while (true) {
            val f: File = if (jf) ensureJfRetrying(key, big, priority) ?: return null
                else { if (fetcher != null) withContext(Dispatchers.IO) { ensure(key) }; file(key) }
            val b = withContext(decoder) {
                // many rows share one album cover: the second one queued finds the first one's bitmap here instead of decoding it again
                synchronized(this@ArtCache) { mem.get(ck) }?.let { return@withContext it }
                val b = try {
                    if (f.exists()) decode(f.path, BitmapFactory.Options().apply { inSampleSize = sampleFor(key, thumb, big) }) else null
                } catch (_: Exception) { null }
                synchronized(this@ArtCache) {
                    // only a local miss is final (a remote cover that failed is retried, see ensure)
                    if (b != null) mem.put(ck, b) else if (fetcher == null && !jf) missing.add(ck)
                    Unit
                }
                b
            }
            if (b != null || !jf || !f.exists() || ++damaged > 2) return b
            // a saved picture that does not decode (damaged by an older version's writes, or cut short): removed, and fetched again
            android.util.Log.i("FLACieCover", "${key.take(12)} saved copy does not decode (len=${f.length()}): fetched again")
            f.delete(); index.forgetFile(if (big) "F$key" else key)
        }
    }

    /** Downloads the cover file if missing (background priority unless [priority] says the song is playing), then calls [done] on the main thread when it exists. */
    fun prefetch(key: String?, done: (() -> Unit)? = null, priority: Priority = Priority.BACKGROUND) {
        if (key == null) return
        if (has(key) && !(isJf(key) && index.needsFetch(key, true))) { done?.let { main.post(it) }; return }
        if (isJf(key)) { ioScope.launch { try { if (ensureJfRetrying(key, false, priority, BACKGROUND_ATTEMPTS)?.exists() == true) done?.let { main.post(it) } } catch (_: Exception) {} }; return }
        exec.execute { if (ensure(key).exists()) done?.let { main.post(it) } }
    }

    /**
     * Brings the covers of the songs around the current one into memory (row size for [rows], the large Now Playing size for [large]) as background work, so that a skip
     * shows the next cover at once instead of the placeholder for a moment.
     */
    fun warmAround(rows: List<String>, large: List<String>) {
        for (k in rows) if (peek(k, false) == null) ioScope.launch { try { load(k, false, false, Priority.BACKGROUND) } catch (_: Exception) {} }
        for (k in large) if (isJf(k) && peek(k, false, true) == null) ioScope.launch { try { load(k, false, true, Priority.BACKGROUND) } catch (_: Exception) {} }
    }

    /**
     * The first screens' covers, asked for before the first frame does: each one is brought from disk into memory (decoded on the bounded decoder) or, when the disk
     * lacks it, fetched as work for rows on screen. A row that is composed meanwhile finds it in memory or shares the same request.
     */
    fun warm(keys: List<Pair<String, Boolean>>, fetchFirst: Int = WARM_FETCH) {
        keys.forEachIndexed { i, (k, thumb) ->
            if (peek(k, thumb) != null) return@forEachIndexed
            // a picture the disk has is decoded into memory for all of them; one it lacks is asked of the server only for the first few (what the first frame shows): the rows ask for
            // the rest themselves as they are drawn, and an empty cover cache must not cost the server 48 requests for pictures nobody looks at
            if (i >= fetchFirst && !has(k)) return@forEachIndexed
            // the first frame is held for the ones on disk (never for a fetch)
            val onDisk = has(k)
            if (onDisk) firstFrame.began()
            ioScope.launch { try { load(k, thumb, false, Priority.VISIBLE) } catch (_: Exception) {} finally { if (onDisk) firstFrame.ended() } }
        }
    }

    /** Android is short of memory and FLACie is out of sight: the covers used longest ago go, the newest third stays, so what is on the page is still there. */
    fun trimMemory() { synchronized(this) { mem.trimToSize(mem.maxSize() / 3) } }

    @Synchronized fun forgetMisses() { missing.clear(); fetchFailed.clear() }

    /** The best picture on disk for notifications and the lock screen: the Now Playing size when it was fetched, else the row size; null when neither is there. */
    fun bestFile(key: String?): File? {
        if (key == null) return null
        pins?.file(key)?.let { return it }
        if (isJf(key)) fullFile(key).takeIf { it.exists() }?.let { return it }
        return file(key).takeIf { it.exists() }
    }

    companion object {
    private const val RETRY_MS = 3 * 60_000L
    /** How long a failed catalog fetch rests: the catalog's quota answer is "ask again in a moment" (owner, 5 Nov), anything else a few minutes. */
    internal fun retryAfterMs(busy: Boolean): Long = if (busy) 30_000L else RETRY_MS

        const val MAX_PX = 320; const val FULL_KEEP = 30; const val SCROLLED_OFF_AFTER = 80
        /** Background and prefetch requests give up after this many failures and rest for [BACKGROUND_REST_MS]. */
        const val BACKGROUND_ATTEMPTS = 3; const val BACKGROUND_REST_MS = 30_000L
        /** How many of the first screens' covers [warm] fetches from the server when the disk lacks them. */
        const val WARM_FETCH = 12
    }
}
