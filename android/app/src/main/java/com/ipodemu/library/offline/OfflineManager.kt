package com.ipodemu.library.offline

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.util.Log
import android.content.Intent
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Build
import android.os.IBinder
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.ipodemu.Prefs
import com.ipodemu.R
import com.ipodemu.library.JellyfinAuth
import com.ipodemu.library.JellyfinNet
import com.ipodemu.library.Priority
import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/**
 * Songs kept on the phone for offline listening. One song at a time is downloaded in the background (resumable: the bytes so far stay in a .part file and the
 * next try asks the server to continue from there; the finished file is renamed into place, so a half file is never played). The server is asked through the
 * Jellyfin gate at background priority, so playback and the screen always go first. Only on Wi-Fi unless the person allows mobile data.
 * The rules (which answers can be appended, names, the plan for favourites) are in OfflineModel.kt and unit-tested; this class is the Android side.
 */
/** [savedIndex]: the list of offline songs as it was saved, read in beside the main thread when the app opens (App.onCreate). */
class OfflineManager(private val ctx: Context, private val prefs: Prefs, savedIndex: () -> OfflineIndex = { readIndex(ctx.filesDir) }) {
    /** The one gate to the server; a test gives its own, so what others still ask for does not count in it. */
    internal var door = JellyfinNet.gate
    private val dir: File = (ctx.getExternalFilesDir(null)?.let { File(it, "offline") } ?: File(ctx.filesDir, "offline")).also { it.mkdirs() }
    // songs the server moved (a better copy got a new id): the old key -> the new path. Favourites and playlists still name the old path, so without this
    // each sync took the new copy off and put the dead one back, for ever (owner, 14 Dec: "…", the same songs 404 daily)
    private val movedFile = com.ipodemu.library.KeptText(File(ctx.filesDir, "offline-moved.tsv"), { it.isNotBlank() && '\u0000' !in it })
    private val moved: MutableMap<String, String> = java.util.concurrent.ConcurrentHashMap<String, String>().also { m ->
        fun take(text: String) = text.lines().forEach { l -> l.split('\t').takeIf { it.size == 2 }?.let { m.putIfAbsent(it[0], it[1]) } }
        movedFile.late = { take(it); movedFile.adopted(); movedFile.write(movedText(m)) }
        try { movedFile.read()?.let(::take); movedFile.older()?.let(::take) } catch (_: Exception) { }
    }
    private fun follow(ts: List<Track>): List<Track> = if (moved.isEmpty()) ts else ts.map { t -> moved[OfflineMath.keyOf(t.path)]?.let { t.copy(path = it) } ?: t }
    private fun followKey(k: String): String = moved[k]?.let { OfflineMath.keyOf(it) } ?: k
    private fun moveTo(oldKey: String, newPath: String) {
        moved[oldKey] = newPath
        try { movedFile.write(movedText(moved)) } catch (_: Exception) { }
    }
    private fun movedText(m: Map<String, String>) = m.entries.joinToString("\n") { it.key + "\t" + it.value }
    private val lock = Any()
    private var index: OfflineIndex = savedIndex()
    private val keptIndex = index.file ?: keptIndex(ctx.filesDir)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var worker: Job? = null
    @Volatile private var currentKey: String? = null
    @Volatile private var cancelCurrent = false
    /** The last write found the phone full (3s4). Looked at again at the next start of the worker. */
    @Volatile private var full = false

    /** Changes on every state change; Compose reads it to redraw the lists. */
    var rev by mutableIntStateOf(0); private set

    /**
     * Changes when a song is added, finishes, fails or is removed, but NOT on every progress tick of the song being downloaded. The downloaded marks of rows read this one, so a
     * long playlist's mark is not worked out again every second while a download runs.
     */
    var stateRev by mutableIntStateOf(0); private set

    /** A short line for the notification and the settings row. */
    @Volatile var statusLine: String = ""; private set

    /** True while a streamed song needs the line (the player's [com.ipodemu.playback.PlayerController.streamNeedsLine], set by App): downloading holds
     *  back meanwhile. In the car on mobile data the download queue and the music shared a weak signal and the music stalled (owner, 30 Oct). */
    @Volatile var yieldTo: () -> Boolean = { false }
    /** A song finished downloading (called on the worker's thread with its path): the player swaps it into the queue as a file. */
    @Volatile var onDone: ((String) -> Unit)? = null
    /** The line of downloads is empty: what to say about it (3s5). Songs saved because they were liked come down by themselves and are not said. */
    @Volatile var onAllSaved: ((String) -> Unit)? = null
    @Volatile private var saved = 0
    @Volatile private var savedTitle = ""

    private val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager

    // ---- what the rest of the app asks -----------------------------------------------------------------------------------------------

    val entries: List<OfflineEntry> get() { rev; return synchronized(lock) { index.entries } }
    fun entry(path: String): OfflineEntry? { rev; return synchronized(lock) { index[OfflineMath.keyOf(path)] } }
    val doneCount: Int get() { rev; return synchronized(lock) { index.doneCount } }
    val pendingCount: Int get() { rev; return synchronized(lock) { index.pendingCount } }
    val failedCount: Int get() { rev; return synchronized(lock) { index.failedCount } }
    val usedBytes: Long get() { rev; return synchronized(lock) { index.doneBytes } }
    val freeBytes: Long get() = try { dir.usableSpace } catch (_: Exception) { 0L }

    /** The finished file of a song, or null when it is not (yet) offline. One found to stop early is played as far as it goes until the better copy has
     *  taken its place (1h7): only a finished file ever has this name, half a download is a .part. */
    fun localFile(t: Track): File? {
        val e = synchronized(lock) { index.learn(listOf(t)); index[OfflineMath.keyOf(t.path)] } ?: return null
        return fileFor(e).takeIf { it.exists() && it.length() > 0 }
    }

    /** The song's older copy, turned down by the check ([recheckAll]) and kept until the new one is here ([localFile] plays it meanwhile); null when there is none.
     *  For handing it over when the song got a new number on the server. */
    fun olderCopy(t: Track): File? {
        val e = synchronized(lock) { index[OfflineMath.keyOf(t.path)] } ?: return null
        if (e.state == OfflineState.DONE || e.ext.isEmpty()) return null
        return fileFor(e).takeIf { OfflineMath.playsMeanwhile(it.length(), headOf(it)) }
    }
    private fun headOf(f: File): ByteArray = try { f.inputStream().use { i -> ByteArray(16).let { b -> val n = i.read(b); if (n > 0) b.copyOf(n) else ByteArray(0) } } } catch (_: Exception) { ByteArray(0) }

    /**
     * The state of a song's download, or null when it is not in the list. Reads the list only (no disk, and it does not subscribe to [rev]): the downloaded mark of a row
     * asks this inside a derived state that watches [rev] itself, so a row redraws only when its own mark changes, not on every progress tick.
     */
    fun stateOf(path: String): OfflineState? = synchronized(lock) { index[OfflineMath.keyOf(path)]?.state }

    /** The song's entry without subscribing to [rev] (for work done once per change of the counts, not per progress tick). */
    fun peek(path: String): OfflineEntry? = synchronized(lock) { index[OfflineMath.keyOf(path)] }

    /** Whether anything at all is kept or on its way: a list of rows skips its marks at once when not. */
    val hasAny: Boolean get() = synchronized(lock) { index.size > 0 }

    /** Every song downloaded and ready on the phone, newest first (the player's offline mix, with no signal). */
    fun downloadedTracks(): List<Track> = synchronized(lock) { index.entries.filter { it.state == OfflineState.DONE }.sortedByDescending { it.addedMs }.map { it.toTrack() } }

    fun isDownloaded(path: String): Boolean = synchronized(lock) { index[OfflineMath.keyOf(path)]?.state == OfflineState.DONE }

    private fun fileFor(e: OfflineEntry) = File(dir, OfflineMath.fileName(e.key, e.ext.ifEmpty { "bin" }))
    private fun partFor(e: OfflineEntry) = File(dir, OfflineMath.fileName(e.key, "part"))

    /** Queues songs for download (Jellyfin songs only; others are already on the phone or not downloadable). */
    fun enqueue(tracks: List<Track>, reason: OfflineReason, want: Int = -1): Int {
        var n = 0
        synchronized(lock) {
            for (t in tracks) { if (t.source != TrackSource.JELLYFIN) continue; if (!index.has(OfflineMath.keyOf(t.path))) n++; index.add(t, reason, System.currentTimeMillis(), want) }
            save()
        }
        changed(); kick()
        return n
    }

    fun remove(path: String) {
        val key = OfflineMath.keyOf(path)
        synchronized(lock) {
            // a bigger copy on its way goes with the copy it was for (3s4, 25 Dec: it went on downloading a song that had been taken off)
            index.remove(key)?.let { gone ->
                for (e in listOf(gone) + index.comingFor(gone.key).onEach { index.remove(it.key) }) {
                    if (currentKey == e.key) cancelCurrent = true
                    fileFor(e).delete(); partFor(e).delete()
                }
            }
            save()
        }
        changed()
        if (full) kick()   // room was made: what was waiting for it carries on
    }

    fun removeAll() {
        cancelCurrent = true
        synchronized(lock) { for (e in index.entries) { fileFor(e).delete(); partFor(e).delete() }; index.clear(); save() }
        changed()
    }

    /** Lets failed songs try again. */
    fun retryFailed() {
        synchronized(lock) { for (e in index.entries) if (e.state == OfflineState.FAILED) { e.state = OfflineState.QUEUED; e.error = null }; save() }
        changed(); kick()
    }

    /** How many of [favorites] play with no signal ("120 of 140 favourites ready offline"). */
    fun favouritesReady(favorites: List<Track>): AutoDownloadPlan.Ready { rev; val f = follow(favorites); return synchronized(lock) { AutoDownloadPlan.ready(f, index) } }

    /** Applies the auto-download setting: favourites are added up to the limit; downloaded favourites that are no longer favourites go. */
    fun syncFavorites(all: List<Track>) {
        if (!prefs.offlineAutoFavorites) return
        val favorites = follow(all)
        val plan = synchronized(lock) { AutoDownloadPlan.plan(favorites, index, prefs.offlineLimitGb * 1_000_000_000L, freeBytes, prefs.offlineKbps) }
        for (k in plan.removeKeys) synchronized(lock) { index[k] }?.let { remove(it.path) }
        if (plan.add.isNotEmpty()) enqueue(plan.add, OfflineReason.FAVORITE) else startFound()
    }

    /** The plan can put a bigger copy in line by itself ([OfflineIndex.learn]): it is saved and started, not left for the next app start or network change (3s4, 25 Dec). */
    private fun startFound() {
        if (prefs.offlinePaused || synchronized(lock) { (index.pendingCount == 0).also { if (!it) save() } }) return
        changed(); kick()
    }

    // ---- albums and playlists ---------------------------------------------------------------------------------------------------------

    /** The playlists kept offline (the id of a hand-made one, or "folder:" and the name of a server one); follows every change. */
    val keptPlaylists: Set<String> get() { rev; return KeptLists.decode(prefs.offlineKeptLists) }
    fun isKept(listId: String): Boolean = listId in keptPlaylists

    /** Marks a playlist as kept offline (or not). Switching it on queues its songs now; later additions follow through [syncPlaylists]. */
    fun setKept(listId: String, on: Boolean) {
        prefs.offlineKeptLists = KeptLists.encode(if (on) keptPlaylists + listId else keptPlaylists - listId)
        changed()
    }

    /** How many of these songs are on the phone, for the Download button of an album or a playlist. */
    fun keepStatus(tracks: List<Track>): KeepStatus { rev; return synchronized(lock) { index.learn(tracks); KeepStatus.of(tracks) { index[OfflineMath.keyOf(it)] } } }

    /** Queues the songs of an album, a playlist or a pick that are not offline yet. Returns how many were queued. */
    fun keep(tracks: List<Track>, reason: OfflineReason, want: Int = -1): Int {
        val add = synchronized(lock) { index.learn(tracks); KeepPlan.toEnqueue(tracks) { index[OfflineMath.keyOf(it)] } }
        return if (add.isEmpty()) 0 else enqueue(add, reason, want)
    }

    /** Lets go of the downloads of these songs (any reason: the person asked). */
    fun forget(tracks: List<Track>) { for (t in tracks) if (isDownloaded(t.path) || entry(t.path) != null) remove(t.path) }

    /** Brings the downloads in line with the kept playlists: new songs download, songs that left every kept playlist go (a favourite kept offline carries on as one). */
    fun syncPlaylists(given: List<List<Track>>, givenKeys: Set<String>) {
        val lists = given.map(::follow); val favoriteKeys = givenKeys.mapTo(HashSet(), ::followKey)
        val plan = synchronized(lock) { PlaylistKeepPlan.plan(lists, favoriteKeys, index) }
        for (k in plan.removeKeys) synchronized(lock) { index[k] }?.let { remove(it.path) }
        if (plan.demoteKeys.isNotEmpty()) { synchronized(lock) { for (k in plan.demoteKeys) index[k]?.reason = OfflineReason.FAVORITE; save() }; changed() }
        if (plan.add.isNotEmpty()) enqueue(plan.add, OfflineReason.PLAYLIST) else startFound()
    }

    // ---- the worker -------------------------------------------------------------------------------------------------------------------

    /** What the last check of the songs on the phone found, for the Downloads page ("" until one has run). */
    @Volatile var checkedLine: String = ""; private set
    private val checkedFile = File(ctx.filesDir, "offline-checked.txt")

    /**
     * Once per app version, every song already on the phone is looked at: still there, the whole size, a song and not a saved error page, not
     * stopping early. A bad one goes back in the queue to be fetched again; the good ones stay as they are (owner, 18 Dec, 2g2).
     */
    private fun recheckAll() {
        val version = try { ctx.packageManager.getPackageInfo(ctx.packageName, 0).longVersionCode.toString() } catch (_: Exception) { "?" }
        val last = try { if (checkedFile.exists()) checkedFile.readLines() else emptyList() } catch (_: Exception) { emptyList() }
        if (last.firstOrNull() == version) { checkedLine = last.getOrElse(1) { "" }; return }
        val done = synchronized(lock) { index.entries.filter { it.state == OfflineState.DONE } }
        if (done.isEmpty()) return   // nothing here yet: it runs on a later start, once songs are kept
        var bad = 0
        for (e in done) {
            val f = fileFor(e)
            val why = try {
                val head = headOf(f)
                val whole = !f.exists() || e.kbps <= 0 || OfflineQuality.whole(tailOf(f), e.durationMs)
                OfflineMath.recheck(f.exists(), f.length(), e.total, head, whole)
            } catch (x: Exception) { "could not read it (${x.message})" }
            if (why != null) {
                bad++
                Log.i("FLACie", "offline check: ${e.title}: $why, fetching it again")
                // what still plays stays until the new copy has taken its place ([finish]); see [localFile]
                if (!OfflineMath.playsMeanwhile(f.length(), headOf(f))) f.delete()
                synchronized(lock) { e.state = OfflineState.QUEUED; e.bytes = 0; e.error = null }
            }
        }
        checkedLine = when {
            bad == 0 -> "Checked ${OfflineMath.songs(done.size)} on this phone: all fine"
            else -> "Checked ${OfflineMath.songs(done.size)} on this phone: ${done.size - bad} fine, $bad fetched again"
        }
        synchronized(lock) { if (bad > 0) save() }
        if (bad > 0) { changed(); kick() }
        try { checkedFile.writeText("$version\n$checkedLine\n") } catch (_: Exception) {}
    }

    // the list could not be read at the start and now it can: its songs join those added meanwhile (called from write, so already under [lock])
    init { keptIndex.late = { text -> val all = synchronized(lock) { index.join(OfflineIndex.decode(text)); index.encode() }; keptIndex.adopted(); keptIndex.write(all); changed() } }

    // Written beside the caller: a tap on Save offline waited for the disk twice (4k3). Several changes at once are one write, always of the newest list.
    // The order is always the file's own lock first, then [lock], as the way back in [KeptText.late] takes them; so nothing holding [lock] calls [keptIndex].
    private val writer by lazy { java.util.concurrent.Executors.newSingleThreadExecutor { r -> Thread(r, "offline-list").apply { isDaemon = true } } }
    private val writing = java.util.concurrent.atomic.AtomicBoolean()
    private fun save() {
        if (writing.getAndSet(true)) return
        writer.execute { writing.set(false); try { keptIndex.write(synchronized(lock) { index.encode() }) } catch (_: Exception) {} }
    }

    private fun changed() { rev++; stateRev++ }

    fun networkOk(): Boolean {
        if (dataOnce) return cm.activeNetwork != null
        val n = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(n) ?: return false
        val connected = caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
        return OfflineMath.networkAllowed(prefs.offlineWifiOnly, connected, cm.isActiveNetworkMetered)
    }

    /** Why downloading waits now ("Paused", "Waiting for Wi-Fi", ...), or null when it may go on. */
    fun waitReason(): String? {
        val caps = cm.activeNetwork?.let { cm.getNetworkCapabilities(it) }
        val connected = caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
        if (full && !prefs.offlinePaused) return OfflineMath.PHONE_FULL
        return OfflineMath.waitReason(prefs.offlinePaused, prefs.offlineWifiOnly && !dataOnce, connected, cm.isActiveNetworkMetered)
    }

    /** Starts the worker if there is something to do and it is not already running. */
    fun kick() {
        synchronized(lock) {
            if (index.pendingCount == 0) return
            again = true; if (worker?.isActive == true && running) return
            running = true; full = false
            // a press on Resume while the worker was just stopping was lost, and nothing came down until the next one (25 Dec): it looks once more before it goes
            worker = scope.launch { try { do runWorker() while (synchronized(lock) { (again && index.pendingCount > 0 && !prefs.offlinePaused).also { running = it; if (it) full = false } }) } finally { synchronized(lock) { if (worker === coroutineContext[kotlinx.coroutines.Job]) running = false } } }
        }
    }

    /** [again]: asked for work since the worker last looked; [running]: it will still look again. Both under [lock]. */
    private var again = false; private var running = false

    private suspend fun runWorker() {
        startService()
        try {
            var idleChecks = 0
            saved = 0
            while (scope.isActive) {
                val first = synchronized(lock) { again = false; index.next() } ?: break
                val reason = waitReason()
                // "Wi-Fi only" on mobile data: a small favourite or single song still comes down (within the day's allowance); playlists wait
                val small = if (reason == WAIT_WIFI) synchronized(lock) { index.nextWhere { OfflineMath.okOnData(it, prefs.offlineDataToday(), prefs.offlineKbps) } } else null
                val onData = small != null
                val e = small ?: first
                val why: String? = if (onData) null else reason
                if (why != null) {
                    statusLine = why
                    // paused: stop now (Resume kicks it again); waiting for a network: look again every 5 s for up to an hour
                    if (prefs.offlinePaused) break
                    notify(statusLine); delay(5_000); if (++idleChecks > 720) break   // an hour of waiting: the next network change or app start kicks it again
                    continue
                }
                idleChecks = 0
                // music is streaming and still coming in: it goes first (looked at again every 2 s; the player stops reading once it is well ahead)
                if (yieldTo()) { statusLine = "Waiting while music streams"; delay(2_000); continue }
                val before = e.bytes
                try { downloadOne(e); if (onData) prefs.addOfflineData(e.bytes - before) }
                catch (ex: CancellationException) { throw ex }
                // it gave way to the music: back in line as it was, the bytes so far kept, and not counted as a failure
                catch (ex: GaveWay) { synchronized(lock) { if (index[e.key] != null && e.state == OfflineState.DOWNLOADING) { e.state = OfflineState.QUEUED; save() } }; changed(); continue }
                catch (ex: UserCancelled) { synchronized(lock) { if (index[e.key] != null && e.state == OfflineState.DOWNLOADING) { e.state = OfflineState.QUEUED; save() } }; changed(); continue }
                catch (ex: Exception) {
                    var lost: OfflineEntry? = null
                    // the phone is full (3s4, 24 Dec): every song in line was marked failed with the system's own words, and the half song stayed,
                    // taking the last of the room. It goes, the song stays in line, and the queue stops until something changes
                    if (OfflineMath.phoneFull(ex.message)) {
                        synchronized(lock) { if (index[e.key] != null && e.state == OfflineState.DOWNLOADING) { partFor(e).delete(); e.state = OfflineState.QUEUED; e.bytes = 0; save() } }
                        // (what was asked while this song still came down is answered by that: it went again at once and filled the phone a second time)
                        synchronized(lock) { again = false; full = true }
                        com.ipodemu.playback.Diag.add("download", "the phone is full: downloads wait")
                        break
                    }
                    // a dropped connection or a server hiccup: the .part file stays, the song goes to the back of the line after a pause; three misses in a row = failed
                    // switching between Wi-Fi and mobile data, or the server not answering for a moment, is not the song's fault: it waits and goes again,
                    // never marked failed for it (owner, 14 Dec: "…"; the phone's log showed most were "network changed")
                    if (OfflineMath.passing(ex.message)) {
                        synchronized(lock) { if (index[e.key] != null && e.state == OfflineState.DOWNLOADING) { e.state = OfflineState.QUEUED; save() } }
                        changed(); delay(15_000); continue
                    }
                    val tries = failures.merge(e.key, 1, Int::plus) ?: 1
                    synchronized(lock) {
                        if (index[e.key] != null) {
                            if (tries >= 3) { e.state = OfflineState.FAILED; e.error = ex.message?.take(120) ?: ex.javaClass.simpleName; failures.remove(e.key); lost = e.takeIf { e.error == "http 404" }; com.ipodemu.playback.Diag.add("download", "\"${e.title}\" failed: ${e.error} (${e.path.substringBefore("/Audio/")})") } else e.state = OfflineState.QUEUED
                            save()
                        }
                    }
                    changed()
                    // the server lost the song (Jellyfin gave the file a new id): the library's copy of it is downloaded instead, once (owner, 2 Nov: Moves Like Jagger)
                    lost?.let { l -> relocate?.invoke(l)?.takeIf { OfflineMath.refetchAs(l.error, l.path, it.path) }?.let { t ->
                        com.ipodemu.playback.Diag.add("download", "\"${l.title}\" lost on the server: fetching its new copy"); moveTo(l.key, t.path); val older = olderCopy(l.toTrack()); if (older != null) handOver(older, l, t); remove(l.path); enqueue(listOf(t), l.reason); if (older != null) synchronized(lock) { index[OfflineMath.keyOf(t.path)]?.let { if (it.ext.isEmpty()) it.ext = l.ext }; save() } } }
                    delay(if (tries >= 3) 500L else 4_000L * tries)
                }
            }
        } finally {
            statusLine = ""
            if (synchronized(lock) { index.pendingCount } == 0) { dataOnce = false; OfflineMath.savedWords(saved, savedTitle)?.let { w -> try { onAllSaved?.invoke(w) } catch (_: Exception) { } } }
            saved = 0
            stopService()
            try { (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(NOTE_ID) } catch (_: Exception) {}
            changed()
        }
    }

    /** The copy of [l] that still plays goes to the name [t] has here: the song has a new number on the server, and the copy stands until that one is down (1h7). */
    private fun handOver(older: File, l: OfflineEntry, t: Track) {
        val to = File(dir, OfflineMath.fileName(OfflineMath.keyOf(t.path), l.ext))
        if (!to.exists()) older.renameTo(to)
    }

    private val failures = HashMap<String, Int>()
    /** Finds a song again in the library (by title and artist) when the server lost the downloaded one; set by the app. */
    @Volatile var relocate: ((OfflineEntry) -> Track?)? = null
    /** The person removed the song that was downloading. */
    private class UserCancelled : Exception()
    /** A streamed song needs the line ([yieldTo]): the download stops for now and resumes from its .part file later. Holding the connection open
     *  without reading instead would let the server drop it as too slow, which counted as a failure. */
    private class GaveWay : Exception()

    private fun authFor(url: String): Map<String, String> {
        val jf = prefs.jellyfinUrl.trimEnd('/'); val acct = prefs.accountServer.trimEnd('/')
        return when {
            jf.isNotBlank() && url.startsWith(jf) -> mapOf("Authorization" to JellyfinAuth.header(prefs.jellyfinApiKey))
            acct.isNotBlank() && url.startsWith(acct) -> mapOf("Authorization" to JellyfinAuth.header(prefs.accountToken))
            else -> emptyMap()
        }
    }

    private fun downloadOne(e: OfflineEntry) {
        currentKey = e.key; cancelCurrent = false
        try {
            synchronized(lock) { e.state = OfflineState.DOWNLOADING; save() }
            changed()
            val part = partFor(e)
            var have = if (part.exists()) part.length() else 0L
            // the quality picked now, for a song only starting; one part way down carries on as it began
            if (have == 0L) e.kbps = if (prefs.accountUserId.isBlank()) 0 else OfflineQuality.forPhone(OfflineQuality.startAt(e.want, prefs.offlineKbps), e.sizeHint, e.durationMs,
                com.ipodemu.playback.PlaySource.cannotRead("song." + e.kind))
            // a converted copy is made as it is sent and can't be carried on from the middle: from its start again
            if (e.kbps > 0 && have > 0) { part.delete(); have = 0L }
            // a song saved under the server's older address is fetched from the server in use, with its sign-in: from the old address it went without
            // one, was refused, and failed every time, "Try again" too (owner, 2 Nov: 5 songs of a playlist never downloaded)
            val own = com.ipodemu.library.JellyfinPaths.rebase(e.path, prefs.jellyfinUrl)
            val url = if (e.kbps > 0) com.ipodemu.library.JellyfinPaths.opusUrl(own, prefs.accountUserId, prefs.deviceId, e.kbps * 1000) ?: own.also { e.kbps = 0 } else own
            val conn = URL(url).openConnection() as HttpURLConnection
            conn.connectTimeout = 10_000; conn.readTimeout = 30_000; conn.instanceFollowRedirects = true
            for ((k, v) in authFor(url)) conn.setRequestProperty(k, v)
            OfflineMath.rangeHeader(have)?.let { conn.setRequestProperty("Range", it) }
            // (a song the server no longer has is an answer, not a server that is down: six of them closed the gate, and lists and covers failed for 10 s; 28 Dec)
            // a slot at the one gate while the connection is made (background priority: playback and the screen go first, and it holds back while the server is slow)
            val code = door.withPermitBlocking(Priority.BACKGROUND, "download", { ex -> OfflineMath.httpCode(ex.message) }) { conn.connect(); conn.responseCode.also { c -> if (c >= 400 && c != 416) throw IOException("http $c") } }
            val range = conn.getHeaderField("Content-Range"); val len = conn.contentLengthLong
            when (val d = OfflineMath.decide(have, code, range, len)) {
                is ResumeDecision.Fail -> throw IOException("http ${d.code}")
                ResumeDecision.Complete -> { finish(e, part, have, conn); return }
                ResumeDecision.Restart -> { part.delete(); stream(e, conn, part, append = false, startAt = 0L, total = OfflineMath.totalSize(code, 0, range, len)) }
                is ResumeDecision.Append -> stream(e, conn, part, append = true, startAt = d.from, total = OfflineMath.totalSize(code, d.from, range, len))
            }
        } finally { currentKey = null; cancelCurrent = false }
    }

    private fun stream(e: OfflineEntry, conn: HttpURLConnection, part: File, append: Boolean, startAt: Long, total: Long) {
        synchronized(lock) { e.total = total; e.bytes = startAt }
        var written = startAt; var lastTick = 0L
        conn.inputStream.use { input ->
            FileOutputStream(part, append).use { out ->
                val buf = ByteArray(64 * 1024)
                while (true) {
                    if (!scope.isActive) throw CancellationException("stopped")
                    if (cancelCurrent) throw UserCancelled()
                    val n = input.read(buf); if (n < 0) break
                    out.write(buf, 0, n); written += n
                    val now = System.currentTimeMillis()
                    if (now - lastTick > 400) {
                        lastTick = now; e.bytes = written; rev++; progressNotification(e)
                        if (!networkOk()) throw IOException("network changed")   // e.g. Wi-Fi lost while on Wi-Fi-only: the part stays for later
                        if (yieldTo()) throw GaveWay()
                    }
                }
            }
        }
        finish(e, part, written, conn)
    }

    private fun tailOf(f: File): ByteArray = java.io.RandomAccessFile(f, "r").use { r -> val n = minOf(r.length(), 70_000L).toInt(); ByteArray(n).also { r.seek(r.length() - n); r.readFully(it) } }

    private fun finish(e: OfflineEntry, part: File, bytes: Long, conn: HttpURLConnection) {
        val older = if (e.ext.isEmpty()) null else fileFor(e)
        val expected = if (e.total > 0) e.total else bytes
        // a server whose conversion fails answers well and sends nothing: that is no copy of a song (26 Dec)
        if (part.length() == 0L) { part.delete(); throw IOException("incomplete (the server sent nothing)") }
        if (part.length() != expected) throw IOException("incomplete (${part.length()} of $expected bytes)")
        if (e.kbps > 0 && !OfflineQuality.whole(tailOf(part), e.durationMs)) { part.delete(); throw IOException("incomplete (the copy stopped early)") }
        // named by what the server sent this time: an older copy under this song's name may be of another kind (a FLAC fetched again as Opus)
        val ext = OfflineMath.extensionFor(conn.contentType, conn.getHeaderField("Content-Disposition"))
        if (e.ext.isEmpty() || ext != "bin") e.ext = ext
        val dest = fileFor(e)
        if (!part.renameTo(dest)) { dest.delete(); if (!part.renameTo(dest)) throw IOException("could not save the file") }
        synchronized(lock) {
            if (index[e.key] == null) { dest.delete(); return }   // removed while it downloaded
            e.state = OfflineState.DONE; e.bytes = dest.length(); e.total = dest.length(); e.error = null
            if (older != null && older != dest) older.delete()   // the copy that stood in for it
            // a bigger copy has taken over (3j7): the older one's file goes now, not before
            index.upgraded(e)?.let { old -> fileFor(old).delete(); partFor(old).delete() }
            save()
        }
        failures.remove(e.key)
        if (e.reason != OfflineReason.FAVORITE) { saved++; savedTitle = e.title }
        changed()
        try { onDone?.invoke(e.path) } catch (_: Exception) { }
    }

    // ---- the notification (a foreground service keeps the process alive while the queue is being worked) ------------------------------

    private fun channel() {
        if (Build.VERSION.SDK_INT >= 26) {
            val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (nm.getNotificationChannel(CHANNEL) == null) nm.createNotificationChannel(NotificationChannel(CHANNEL, "Downloads", NotificationManager.IMPORTANCE_LOW))
        }
    }

    /**
     * The downloads notice. A tap opens the app on Downloads; while it waits for Wi-Fi it offers "Download now" (on mobile data, this once).
     * Ongoing only while the download service holds the foreground: a notice posted when Android refused the service could outlive the app and stay
     * stuck, untappable, on "Waiting for a connection" (owner, 3 Dec).
     */
    fun notification(text: String): Notification {
        channel()
        val flags = android.app.PendingIntent.FLAG_UPDATE_CURRENT or android.app.PendingIntent.FLAG_IMMUTABLE
        val open = android.app.PendingIntent.getActivity(ctx, 0, Intent(ctx, com.ipodemu.ui.MainActivity::class.java).putExtra(EXTRA_OPEN, "downloads")
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP), flags)
        val b = NotificationCompat.Builder(ctx, CHANNEL).setSmallIcon(R.drawable.ic_stat_flacie).setContentTitle("FLACie downloads").setContentText(text)
            .setContentIntent(open).setOngoing(foreground).setOnlyAlertOnce(true).setPriority(NotificationCompat.PRIORITY_LOW)
        if (text == WAIT_WIFI) b.addAction(0, "Download now", android.app.PendingIntent.getBroadcast(ctx, 1, Intent(ctx, DownloadNowReceiver::class.java), flags))
        return b.build()
    }

    /** True while [DownloadService] holds the foreground (set by the service). */
    @Volatile var foreground = false

    /** "Download now" from the notice: what is waiting comes down on mobile data this time (until the queue empties or the app restarts). */
    @Volatile var dataOnce = false
    fun downloadNow() { dataOnce = true; kick() }

    private var lastNote = 0L
    private fun progressNotification(e: OfflineEntry) {
        val (done, pending) = synchronized(lock) { index.doneCount to index.pendingCount }
        val pct = (e.progress * 100).toInt()
        statusLine = "Downloading ${done + 1} of ${done + pending}: ${e.title} ($pct %)"
        val now = System.currentTimeMillis(); if (now - lastNote < 1000) return; lastNote = now
        notify(statusLine)
    }

    private fun notify(text: String) {
        try { (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(NOTE_ID, notification(text)) } catch (_: Exception) {}
    }

    internal val gate = ServiceGate()
    private fun startService() { gate.asked(); try { ContextCompat.startForegroundService(ctx, Intent(ctx, DownloadService::class.java)) } catch (_: Exception) { gate.refused() } }
    private fun stopService() { if (gate.stopNow()) try { ctx.stopService(Intent(ctx, DownloadService::class.java)) } catch (_: Exception) {} }

    // last in the class, after every field above: begun earlier, the look at the saved songs could be done before [checkedLine] and [checkedFile] were set,
    // and what it had found was wiped again (25 Dec)
    init {
        // a crash can leave files no entry owns, and entries marked "downloading": clean up once, in the background
        scope.launch {
            try {
                // (a list that could not be read owns nothing: every saved song would go as nobody's, 4k3; nor does one begun anew after the old one was put
                // aside, now or in an earlier run: some room lost is better than somebody's songs)
                val files = if (keptIndex.unreadable || keptIndex.setAside) emptyList() else dir.list()?.toList() ?: emptyList()
                // (looked at in place: writing the whole list out and reading it back for its names held the lock the first page waits for, 4i2)
                for (f in synchronized(lock) { OfflineMath.orphans(files, index) }) File(dir, f).delete()
            } catch (_: Exception) {}
            recheckAll()
        }
        try {
            cm.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() { override fun onAvailable(network: Network) { kick() } })
        } catch (_: Exception) {}
        // a notice left by an earlier run of the app (it can outlive the process) goes; the worker posts a fresh one if there is work
        try { (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(NOTE_ID) } catch (_: Exception) {}
        if (index.pendingCount > 0) kick()
    }

    companion object {
        const val CHANNEL = "downloads"
        const val NOTE_ID = 4711
        const val WAIT_WIFI = "Waiting for Wi-Fi"
        /** MainActivity's extra: which screen to open ("downloads"). */
        const val EXTRA_OPEN = "open"
        private const val INDEX_FILE = "offline.json"
        fun keptIndex(files: File, once: com.ipodemu.library.OneParse = com.ipodemu.library.OneParse().apply { close() }) = com.ipodemu.library.KeptText(File(files, INDEX_FILE), { once.whole(it) })
        /** The saved list in the app's folder [files]; an empty one when there is none or it can't be read ([OfflineIndex.file] knows which). Safe off the main thread. */
        fun readIndex(files: File, once: com.ipodemu.library.OneParse = com.ipodemu.library.OneParse()): OfflineIndex = keptIndex(files, once).let { k ->
            OfflineIndex.decode(try { k.read() } catch (_: Exception) { null }, once).also { i -> k.older()?.let { i.join(OfflineIndex.decode(it, once)) }; once.close(); i.file = k }
        }
    }
}

/**
 * When [DownloadService] may be stopped. Android closes the whole app when a service it was asked to start in the foreground is stopped before it got there,
 * and a short song is saved faster than that (the offline walk, 28 Dec: "did not then call Service.startForeground"). So a stop that comes too early is
 * left to the service itself, as it arrives.
 */
internal class ServiceGate {
    private var coming = 0
    private var wanted = false
    @Synchronized fun asked() { coming++; wanted = true }
    /** The work is done: true when the service has arrived and can be stopped, false when it ends itself on arriving. */
    @Synchronized fun stopNow(): Boolean { wanted = false; return coming == 0 }
    /** The service is in the foreground (once per start): true when there is still work for it. */
    @Synchronized fun arrived(): Boolean { if (coming > 0) coming--; return wanted || coming > 0 }
    /** Android refused the start: nothing is coming. */
    @Synchronized fun refused() { if (coming > 0) coming-- }
}

/** Holds the process in the foreground (type dataSync) while the download queue is worked; the notification is the manager's. */
class DownloadService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val m = com.ipodemu.App.of(this).offline
        val n = m.notification(m.statusLine.ifEmpty { "Starting" })
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(OfflineManager.NOTE_ID, n, android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC) else startForeground(OfflineManager.NOTE_ID, n)
            m.foreground = true
        } catch (_: Exception) { m.foreground = false; stopSelf() }
        if (!m.gate.arrived()) stopSelf(startId)   // (everything was saved before this came: over again; a later start keeps it)
        return START_NOT_STICKY
    }

    override fun onDestroy() { com.ipodemu.App.of(this).offline.foreground = false; super.onDestroy() }
}

/** The notice's "Download now": what waits for Wi-Fi comes down on mobile data this time. */
class DownloadNowReceiver : android.content.BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) { com.ipodemu.App.of(context).offline.downloadNow() }
}
