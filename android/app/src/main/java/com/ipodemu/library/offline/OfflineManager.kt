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
class OfflineManager(private val ctx: Context, private val prefs: Prefs) {
    private val dir: File = (ctx.getExternalFilesDir(null)?.let { File(it, "offline") } ?: File(ctx.filesDir, "offline")).also { it.mkdirs() }
    private val indexFile = File(ctx.filesDir, "offline.json")
    // songs the server moved (a better copy got a new id): the old key -> the new path. Favourites and playlists still name the old path, so without this
    // each sync took the new copy off and put the dead one back, for ever (owner, 14 Dec: "…", the same songs 404 daily)
    private val movedFile = File(ctx.filesDir, "offline-moved.tsv")
    private val moved: MutableMap<String, String> = java.util.concurrent.ConcurrentHashMap<String, String>().also { m ->
        try { if (movedFile.exists()) movedFile.readLines().forEach { l -> l.split('\t').takeIf { it.size == 2 }?.let { m[it[0]] = it[1] } } } catch (_: Exception) { }
    }
    private fun follow(ts: List<Track>): List<Track> = if (moved.isEmpty()) ts else ts.map { t -> moved[OfflineMath.keyOf(t.path)]?.let { t.copy(path = it) } ?: t }
    private fun followKey(k: String): String = moved[k]?.let { OfflineMath.keyOf(it) } ?: k
    private fun moveTo(oldKey: String, newPath: String) {
        moved[oldKey] = newPath
        try { movedFile.writeText(moved.entries.joinToString("\n") { it.key + "\t" + it.value }) } catch (_: Exception) { }
    }
    private val lock = Any()
    private var index: OfflineIndex = OfflineIndex.decode(try { if (indexFile.exists()) indexFile.readText(Charsets.UTF_8) else null } catch (_: Exception) { null })
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var worker: Job? = null
    @Volatile private var currentKey: String? = null
    @Volatile private var cancelCurrent = false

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
    /** Files about to go (removed, or a bigger copy took over): the player lets go of them first and hands back the ones it has let go of (set by App). */
    @Volatile var letGo: ((Set<String>, (Set<String>) -> Unit) -> Unit)? = null
    /** Deletes files no song has any more. One the player never let go of before the app ended is taken as an orphan at the next start. */
    private fun drop(files: List<File>) {
        if (files.isEmpty()) return
        fun delete(paths: Set<String>) { synchronized(lock) { val used = index.entries.mapTo(HashSet()) { fileFor(it).path }; for (p in paths) if (p !in used) File(p).delete() } }
        val all = files.mapTo(HashSet()) { it.path }; val go = letGo
        if (go == null) delete(all) else go(all) { free -> scope.launch { delete(free) } }
    }
    /** The line of downloads is empty: what to say about it (3s5). Songs saved because they were liked come down by themselves and are not said. */
    @Volatile var onAllSaved: ((String) -> Unit)? = null
    @Volatile private var saved = 0
    @Volatile private var savedTitle = ""

    private val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager

    init {
        // a crash can leave files no entry owns, and entries marked "downloading": clean up once, in the background
        scope.launch {
            try {
                val files = dir.list()?.toList() ?: emptyList()
                for (f in OfflineMath.orphans(files, snapshotIndex())) File(dir, f).delete()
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

    private fun snapshotIndex(): OfflineIndex = synchronized(lock) { OfflineIndex.decode(index.encode()) }

    // ---- what the rest of the app asks -----------------------------------------------------------------------------------------------

    val entries: List<OfflineEntry> get() { rev; return synchronized(lock) { index.entries } }
    fun entry(path: String): OfflineEntry? { rev; return synchronized(lock) { index[OfflineMath.keyOf(path)] } }
    val doneCount: Int get() { rev; return synchronized(lock) { index.doneCount } }
    val pendingCount: Int get() { rev; return synchronized(lock) { index.pendingCount } }
    val failedCount: Int get() { rev; return synchronized(lock) { index.failedCount } }
    val usedBytes: Long get() { rev; return synchronized(lock) { index.doneBytes } }
    val freeBytes: Long get() = try { dir.usableSpace } catch (_: Exception) { 0L }

    /** The finished file of a song, or null when it is not (yet) offline. */
    fun localFile(t: Track): File? {
        val e = synchronized(lock) { learn(listOf(t)); index[OfflineMath.keyOf(t.path)] } ?: return null
        if (e.state != OfflineState.DONE) return null
        return fileFor(e).takeIf { it.exists() && it.length() > 0 }
    }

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

    fun remove(path: String) = remove(listOf(path))

    /** Takes these songs off the phone, a bigger copy on its way too, in one go: the list was written once a song, which stopped the screen for a long playlist. */
    fun remove(paths: Collection<String>) {
        val gone = synchronized(lock) {
            val gone = paths.flatMap { index.removeSong(OfflineMath.keyOf(it)) }
            if (gone.isEmpty()) return
            for (e in gone) { if (currentKey == e.key) cancelCurrent = true; partFor(e).delete() }
            save(); gone
        }
        drop(gone.filter { it.state == OfflineState.DONE }.map(::fileFor))
        changed()
    }

    /** One row of Offline music goes: for a bigger copy still on its way that copy only, the song stays as it is on the phone. */
    fun remove(e: OfflineEntry) {
        if (e.replaces == null) { remove(e.path); return }
        synchronized(lock) { if (currentKey == e.key) cancelCurrent = true; index.stopUpgrade(e); partFor(e).delete(); save() }
        changed()
    }

    /** [OfflineIndex.learn], and a bigger copy it put in line is saved and fetched now: it sat unsaved until the network changed or something else was downloaded.
     *  On another thread, as this is asked while the screen is drawn. */
    private fun learn(tracks: List<Track>) { if (index.learn(tracks)) upgradesQueued() }
    /** The library's songs changed: a new copy of any song kept here is looked for, also of one saved by hand (only liked songs and kept playlists were looked at,
     *  so another waited until its album or itself was opened). Off the main thread. */
    fun lookForUpgrades(library: List<Track>) {
        val may = OfflineUpgrade.candidates(library, synchronized(lock) { index.entries })
        if (may.isNotEmpty()) synchronized(lock) { learn(may) }
    }
    private fun upgradesQueued() { scope.launch { synchronized(lock) { save() }; changed(); kick() } }

    fun removeAll() {
        cancelCurrent = true
        prefs.offlineKeptLists = KeptLists.encode(emptySet())   // or the playlists kept up to date would fetch it all again
        val files = synchronized(lock) {
            for (e in index.entries) partFor(e).delete()
            index.entries.filter { it.state == OfflineState.DONE }.map(::fileFor).also { index.clear(); save() }
        }
        drop(files)
        changed()
    }

    /** Lets failed songs try again. */
    fun retryFailed() {
        synchronized(lock) { for (e in index.entries) if (e.state == OfflineState.FAILED) { e.state = OfflineState.QUEUED; e.error = null }; save() }
        changed(); kick()
    }

    /** How many of [favorites] play with no signal ("120 of 140 favourites ready offline"). */
    fun favouritesReady(favorites: List<Track>): AutoDownloadPlan.Ready { rev; val f = follow(favorites); return synchronized(lock) { learn(f); AutoDownloadPlan.ready(f, index) } }

    /** Applies the auto-download setting: favourites are added up to the limit; downloaded favourites that are no longer favourites go. */
    fun syncFavorites(all: List<Track>) {
        if (!prefs.offlineAutoFavorites) return
        val favorites = follow(all)
        val plan = synchronized(lock) { learn(favorites); AutoDownloadPlan.plan(favorites, index, prefs.offlineLimitGb * 1_000_000_000L, freeBytes, prefs.offlineKbps) }
        remove(plan.removeKeys.mapNotNull { k -> synchronized(lock) { index[k] }?.path })
        if (plan.add.isNotEmpty()) enqueue(plan.add, OfflineReason.FAVORITE)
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
    fun keepStatus(tracks: List<Track>): KeepStatus { rev; return synchronized(lock) { learn(tracks); KeepStatus.of(tracks) { index[OfflineMath.keyOf(it)] } } }

    /** Queues the songs of an album, a playlist or a pick that are not offline yet. Returns how many were queued. */
    fun keep(tracks: List<Track>, reason: OfflineReason, want: Int = -1): Int {
        val add = synchronized(lock) { learn(tracks); KeepPlan.toEnqueue(tracks) { index[OfflineMath.keyOf(it)] } }
        return if (add.isEmpty()) 0 else enqueue(add, reason, want)
    }

    /** Lets go of the downloads of these songs (any reason: the person asked). */
    fun forget(tracks: List<Track>) = remove(tracks.map { it.path })

    /** "Download new songs added to this playlist" switched off: the songs already here stay (saved by hand from now on). Marked as the playlist's, the next look at
     *  another kept playlist took them all off the phone. */
    fun stopFollowing(listId: String, tracks: List<Track>) {
        synchronized(lock) { for (t in tracks) index[OfflineMath.keyOf(t.path)]?.let { if (it.reason == OfflineReason.PLAYLIST) it.reason = OfflineReason.MANUAL }; save() }
        setKept(listId, false)
    }

    /** Brings the downloads in line with the kept playlists: new songs download, songs that left every kept playlist go (a favourite kept offline carries on as one). */
    fun syncPlaylists(given: List<List<Track>>, givenKeys: Set<String>) {
        val lists = given.map(::follow); val favoriteKeys = givenKeys.mapTo(HashSet(), ::followKey)
        val plan = synchronized(lock) { learn(lists.flatten()); PlaylistKeepPlan.plan(lists, favoriteKeys, index) }
        remove(plan.removeKeys.mapNotNull { k -> synchronized(lock) { index[k] }?.path })
        if (plan.demoteKeys.isNotEmpty()) { synchronized(lock) { for (k in plan.demoteKeys) index[k]?.reason = OfflineReason.FAVORITE; save() }; changed() }
        if (plan.add.isNotEmpty()) enqueue(plan.add, OfflineReason.PLAYLIST)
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
                val head = if (f.exists()) f.inputStream().use { i -> ByteArray(16).let { b -> val n = i.read(b); if (n > 0) b.copyOf(n) else ByteArray(0) } } else ByteArray(0)
                val whole = !f.exists() || e.kbps <= 0 || OfflineQuality.whole(tailOf(f), e.durationMs)
                OfflineMath.recheck(f.exists(), f.length(), e.total, head, whole)
            } catch (x: Exception) { "could not read it (${x.message})" }
            if (why != null) {
                bad++
                Log.i("FLACie", "offline check: ${e.title}: $why, fetching it again")
                f.delete()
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

    private fun save() {
        try {
            val tmp = File(indexFile.path + ".tmp"); tmp.writeText(index.encode(), Charsets.UTF_8)
            if (!tmp.renameTo(indexFile)) { indexFile.delete(); tmp.renameTo(indexFile) }
        } catch (_: Exception) {}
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
        return OfflineMath.waitReason(prefs.offlinePaused, prefs.offlineWifiOnly && !dataOnce, connected, cm.isActiveNetworkMetered)
    }

    /** Starts the worker if there is something to do and it is not already running. */
    fun kick() {
        synchronized(lock) { if (worker?.isActive == true || index.pendingCount == 0) return
            // asked for while the last run was just ending: it counted as running, and what was asked for waited for the next kick
            worker = scope.launch { runWorker() }.also { it.invokeOnCompletion { why -> if (why == null && waitReason() == null) kick() } } }
    }

    private suspend fun runWorker() {
        startService()
        try {
            var idleChecks = 0
            saved = 0
            while (scope.isActive) {
                val first = synchronized(lock) { index.next() } ?: break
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
                catch (ex: GaveWay) { synchronized(lock) { if (index.holds(e) && e.state == OfflineState.DOWNLOADING) { e.state = OfflineState.QUEUED; save() } }; changed(); continue }
                catch (ex: UserCancelled) { synchronized(lock) { if (index.holds(e) && e.state == OfflineState.DOWNLOADING) { e.state = OfflineState.QUEUED; save() } }; changed(); continue }
                catch (ex: Exception) {
                    var lost: OfflineEntry? = null
                    // a dropped connection or a server hiccup: the .part file stays, the song goes to the back of the line after a pause; three misses in a row = failed
                    // switching between Wi-Fi and mobile data, or the server not answering for a moment, is not the song's fault: it waits and goes again,
                    // never marked failed for it (owner, 14 Dec: "…"; the phone's log showed most were "network changed")
                    if (OfflineMath.passing(ex.message)) {
                        synchronized(lock) { if (index.holds(e) && e.state == OfflineState.DOWNLOADING) { e.state = OfflineState.QUEUED; save() } }
                        changed(); delay(15_000); continue
                    }
                    val tries = failures.merge(e.key, 1, Int::plus) ?: 1
                    synchronized(lock) {
                        if (index.holds(e)) {
                            if (tries >= 3) { e.state = OfflineState.FAILED; e.error = ex.message?.take(120) ?: ex.javaClass.simpleName; failures.remove(e.key); lost = e.takeIf { e.error == "http 404" }; com.ipodemu.playback.Diag.add("download", "\"${e.title}\" failed: ${e.error} (${e.path.substringBefore("/Audio/")})") } else e.state = OfflineState.QUEUED
                            save()
                        }
                    }
                    changed()
                    // the server lost the song (Jellyfin gave the file a new id): the library's copy of it is downloaded instead, once (owner, 2 Nov: Moves Like Jagger)
                    lost?.let { l -> relocate?.invoke(l)?.takeIf { OfflineMath.refetchAs(l.error, l.path, it.path) }?.let { t ->
                        com.ipodemu.playback.Diag.add("download", "\"${l.title}\" lost on the server: fetching its new copy"); moveTo(l.key, t.path)
                        // a lost bigger copy only: the finished copy it was to replace stays and plays (it went with it, and the song was gone until fetched again)
                        if (l.replaces != null) { synchronized(lock) { index.stopUpgrade(l); partFor(l).delete(); save(); learn(listOf(t)) }; changed() }
                        else { remove(l.path); enqueue(listOf(t), l.reason) } } }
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
            synchronized(lock) { if (!index.holds(e)) return; e.state = OfflineState.DOWNLOADING; save() }
            changed()
            val part = partFor(e)
            var have = if (part.exists()) part.length() else 0L
            // the quality picked now, for a song only starting; one part way down carries on as it began
            if (have == 0L) e.kbps = if (prefs.accountUserId.isBlank()) 0 else OfflineQuality.fetch(OfflineQuality.startAt(e.want, synchronized(lock) { index.replacedBy(e) }?.let { OfflineUpgrade.pick(it, prefs.offlineKbps) } ?: prefs.offlineKbps), e.sizeHint, e.durationMs)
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
            // a slot at the one gate while the connection is made (background priority: playback and the screen go first, and it holds back while the server is slow)
            val code = JellyfinNet.gate.withPermitBlocking(Priority.BACKGROUND, "download") { conn.connect(); conn.responseCode.also { c -> if (c >= 400 && c != 416) throw IOException("http $c") } }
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
        if (e.ext.isEmpty()) e.ext = OfflineMath.extensionFor(conn.contentType, conn.getHeaderField("Content-Disposition"))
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
                        if (yieldTo() || prefs.offlinePaused) throw GaveWay()   // paused: now, not after this song; the bytes so far stay
                    }
                }
            }
        }
        finish(e, part, written, conn)
    }

    private fun tailOf(f: File): ByteArray = java.io.RandomAccessFile(f, "r").use { r -> val n = minOf(r.length(), 70_000L).toInt(); ByteArray(n).also { r.seek(r.length() - n); r.readFully(it) } }

    private fun finish(e: OfflineEntry, part: File, bytes: Long, conn: HttpURLConnection) {
        if (e.ext.isEmpty()) e.ext = OfflineMath.extensionFor(conn.contentType, conn.getHeaderField("Content-Disposition"))
        val expected = if (e.total > 0) e.total else bytes
        if (part.length() != expected) throw IOException("incomplete (${part.length()} of $expected bytes)")
        if (e.kbps > 0 && !OfflineQuality.whole(tailOf(part), e.durationMs)) { part.delete(); throw IOException("incomplete (the copy stopped early)") }
        val dest = fileFor(e)
        if (!part.renameTo(dest)) { dest.delete(); if (!part.renameTo(dest)) throw IOException("could not save the file") }
        synchronized(lock) {
            if (!index.holds(e)) { dest.delete(); return }   // removed while it downloaded
            if (index.keepOld(e, dest.length())) { dest.delete(); save(); failures.remove(e.key); changed(); return }   // no bigger after all (3j7)
            e.state = OfflineState.DONE; e.bytes = dest.length(); e.total = dest.length(); e.error = null
            // a bigger copy has taken over (3j7): the older one's file goes now, not before
            index.upgraded(e)?.let { old -> partFor(old).delete(); drop(listOf(fileFor(old))) }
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
    fun downloadNow() { dataOnce = true; changed(); kick() }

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

    private fun startService() { try { ContextCompat.startForegroundService(ctx, Intent(ctx, DownloadService::class.java)) } catch (_: Exception) {} }
    private fun stopService() { try { ctx.stopService(Intent(ctx, DownloadService::class.java)) } catch (_: Exception) {} }

    companion object {
        const val CHANNEL = "downloads"
        const val NOTE_ID = 4711
        const val WAIT_WIFI = "Waiting for Wi-Fi"
        /** MainActivity's extra: which screen to open ("downloads"). */
        const val EXTRA_OPEN = "open"
    }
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
        return START_NOT_STICKY
    }

    override fun onDestroy() { com.ipodemu.App.of(this).offline.foreground = false; super.onDestroy() }
}

/** The notice's "Download now": what waits for Wi-Fi comes down on mobile data this time. */
class DownloadNowReceiver : android.content.BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) { com.ipodemu.App.of(context).offline.downloadNow() }
}
