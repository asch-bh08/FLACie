package com.ipodemu.library

import android.content.Context
import android.os.Handler
import android.os.Looper
import com.ipodemu.Prefs
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext
import kotlinx.coroutines.launch
import kotlinx.coroutines.async
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

class Group(val name: String, val tracks: List<Track>, val artKey: String?) {
    /** The name's search words, worked out once: Search asked them of every artist three times for each letter typed, on the main thread (4i2, 25 Dec). */
    val nameWords: List<String> by lazy(LazyThreadSafetyMode.PUBLICATION) { SearchRank.words(name) }
}

class Library(ctx: Context, val art: ArtCache) {
    /** Where [tracks]/[playlists] currently come from. Switching does not forget the other side:
     * the local scan result stays cached in memory so flipping back to LOCAL is instant. */
    enum class Source { LOCAL, SYNC }
    @Volatile var source: Source = Source.LOCAL; private set
    /** Set while [loadSync] is in flight; cleared (with an error left in [syncError] on failure) when it settles. */
    @Volatile var syncing = false; private set
    @Volatile var syncError: String? = null; private set
    /** Which device/host Sync mode is currently showing, for display in Settings. */
    @Volatile var syncDeviceLabel: String? = null; private set
    /** Result of the last [findSyncDevices] call, and the host it searched (so a clean empty result
     * can be told apart from "never searched"). */
    @Volatile var syncDevices: List<SyncDevice> = emptyList(); private set
    @Volatile var discoveringDevices = false; private set
    @Volatile var lastSyncSearch: String? = null; private set

    /** Jellyfin/Plex/NAS connection state, for their Settings screens' own connect/status UI
     * (separate from [mergeJellyfin]/[mergePlex]/[mergeNas]'s silent background attempts on every rescan). */
    @Volatile var jellyfinConnecting = false; private set
    @Volatile var jellyfinConnected = false; private set
    @Volatile var jellyfinStatus: String? = null; private set

    @Volatile var plexConnecting = false; private set
    @Volatile var plexConnected = false; private set
    @Volatile var plexStatus: String? = null; private set

    @Volatile var nasConnecting = false; private set
    @Volatile var nasConnected = false; private set
    @Volatile var nasStatus: String? = null; private set

    @Volatile var lidarrConnecting = false; private set
    @Volatile var lidarrConnected = false; private set
    @Volatile var lidarrStatus: String? = null; private set

    @Volatile var slskdConnecting = false; private set
    @Volatile var slskdConnected = false; private set
    @Volatile var slskdStatus: String? = null; private set

    @Volatile var fileMoverConnecting = false; private set
    @Volatile var fileMoverConnected = false; private set
    @Volatile var fileMoverStatus: String? = null; private set

    @Volatile var tracks: List<Track> = emptyList()
        private set(v) { field = v; mixedSources = v.asSequence().map { it.source }.distinct().take(2).count() > 1 }
    /** More than one kind of source in the library (Local and Jellyfin ...): only then does a row's source badge tell anything. */
    @Volatile var mixedSources: Boolean = false; private set
    /** Playlists read from .m3u/.m3u8 files: name -> track paths. Local-source only. */
    @Volatile var m3uPlaylists: Map<String, List<String>> = emptyMap(); private set
    /** Playlists as reported by ipodsync (real named playlists, not folder-derived). Sync-source only. */
    @Volatile private var syncGroups: List<Group> = emptyList()
    @Volatile private var localTracks: List<Track> = emptyList()
    @Volatile private var localM3u: Map<String, List<String>> = emptyMap()

    @Volatile var scanning = false; private set
    @Volatile var scanCount = 0; private set
    @Volatile var loaded = false; private set
    var onChange: (() -> Unit)? = null
    private val observers = java.util.concurrent.CopyOnWriteArrayList<() -> Unit>()
    /** Extra listeners (Compose UI); returns a function that removes the listener. */
    fun observe(fn: () -> Unit): () -> Unit { observers.add(fn); return { observers.remove(fn) } }

    private val main = Handler(Looper.getMainLooper())
    // a supervisor scope: one job's failure no longer cancels every other job here (a download died that way mid-search and stayed "Searching
    // Soulseek..." for ever, and every later download and sync job here would have been cancelled at once too). Failures are logged instead.
    private val scope = CoroutineScope(kotlinx.coroutines.SupervisorJob() + Dispatchers.Default +
        kotlinx.coroutines.CoroutineExceptionHandler { _, e -> android.util.Log.w("FLACie", "Library job failed: ${e.javaClass.simpleName}: ${e.message}") })
    private val cacheFile = File(ctx.filesDir, "library.json")
    private var job: Job? = null
    private val scanner = Scanner(ctx, art)
    private val sync = SyncClient()
    private val jellyfin = JellyfinDirectClient()
    private val covers = CoverFetcher(JellyfinNet.gate)
    @Volatile private var jellyfinUserId: String? = null
    private val jfIndex = JellyfinIndex()
    private val jfStateFile = File(ctx.filesDir, "jf-sync.json")
    private val jfFactsFile = File(ctx.filesDir, "jf-facts.json")
    /** Set by the app: whether the live Jellyfin socket is up (when it is, changes arrive by push and nothing polls). */
    @Volatile var socketUp: () -> Boolean = { false }
    private var jfDebounce: Job? = null
    private var jfPoll: Job? = null

    /** The Jellyfin server as [JellyfinSync] sees it: the current url, key and user at the moment of each request. */
    private val jfApi = object : JfApi {
        private suspend fun ctxOf(): Triple<String, String, String> {
            val url = prefs.jellyfinUrl; val key = prefs.jellyfinApiKey
            if (url.isBlank() || key.isBlank()) throw java.io.IOException("No Jellyfin server")
            val uid = jellyfinUserId ?: jellyfinUser(url, key)?.also { jellyfinUserId = it } ?: throw java.io.IOException("No Jellyfin user")
            return Triple(url, key, uid)
        }
        // (the first songs of an empty app are what the person waits for: they go before the covers' look-ahead and don't wait for a quiet moment)
        override suspend fun page(startIndex: Int, limit: Int, minSaved: String?) = ctxOf().let { (u, k, i) ->
            jellyfin.page(u, k, i, startIndex, limit, minSaved, if (startIndex == 0 && minSaved == null && jfIndex.size == 0) Priority.VISIBLE else Priority.BACKGROUND)
        }
        override suspend fun count() = ctxOf().let { (u, k, i) -> jellyfin.count(u, k, i) }
        override suspend fun allIds() = ctxOf().let { (u, k, i) -> jellyfin.allIds(u, k, i) }
        override suspend fun byIds(ids: List<String>) = ctxOf().let { (u, k, i) -> jellyfin.byIds(u, k, i, ids) }
    }

    private val jfSink = object : JfSink {
        override fun clean(tracks: List<Track>, wholeLibrary: Boolean): List<Track> {
            if (wholeLibrary) jellyfin.knownArtists = TrackTitles.knownArtistsOf(tracks)
            return TrackTitles.cleanAll(tracks, jellyfin.knownArtists)
        }
        override fun publish(tracks: List<Track>, complete: Boolean) {
            // the first pages of a pass never replace a longer list that shows already (the saved one): the screen would shrink and grow again
            if (!complete && !LibraryOpen.partMayReplace(jellyfinTracks.size, tracks.size)) return
            jellyfinTracks = CoverVetting.vet(tracks); jellyfinConnected = true
            if (complete) applyJellyfinMerge() else rebuild()
            notifyChange()
        }
        override fun facts(add: Map<String, AudioFacts.Fact>, removedKeys: List<String>) { AudioFacts.putJellyfin(add); AudioFacts.removeJellyfin(removedKeys) }
        override fun coverTags(tags: Map<String, String>) { art.noteTags(tags) }
        override fun cursorChanged(cursor: String) { writeJfState(cursor) }
        override fun persist() { AudioFacts.saveJellyfin(jfFactsFile) }
    }
    val jfSync = JellyfinSync(jfApi, jfIndex, jfSink)
    /** Opens when the saved song list is in (see [SavedListGate]): a sync waits for it, so it knows the list it already has. */
    private val savedGate = SavedListGate()

    private val STATE_VERSION = 5   // 5 (19 Dec, 3b6): songs keep their year, track and disc (they were 0): listed once more. 3 (beta 57): songs with no picture on the server get an album lookup key: the saved list is listed once more. 4 (2 Nov): a song's artist is its own, not the album artist

    private fun writeJfState(cursor: String) {
        try {
            jfStateFile.writeText(JSONObject().put("cursor", cursor).put("url", prefs.jellyfinUrl.trimEnd('/')).put("user", jellyfinUserId ?: prefs.accountUserId)
                .put("count", jfSync.lastCountAt).put("v", STATE_VERSION).toString())
        } catch (_: Exception) {}
    }

    /** Restores the delta cursor if the saved state is for the server and user in use now; any other state is dropped (a full pass follows). */
    private fun restoreJfState() {
        try {
            if (jellyfinTracks.isEmpty()) return
            jfIndex.replaceAll(jellyfinTracks)   // shown at once; a state-less list (older version) is replaced by a full pass once it is complete
            if (!jfStateFile.exists()) return
            val o = JSONObject(jfStateFile.readText())
            if (o.optInt("v", 1) < STATE_VERSION) return   // an older list holds cover keys built from AlbumId (beta 52): a full pass replaces it
            val sameServer = o.optString("url") == prefs.jellyfinUrl.trimEnd('/') && prefs.jellyfinUrl.isNotBlank()
            val sameUser = prefs.accountUserId.isBlank() || o.optString("user") == prefs.accountUserId
            if (sameServer && sameUser && jfIndex.size > 0) { jfIndex.cursor = o.optString("cursor"); jfSync.lastCountAt = o.optLong("count", 0L) }
        } catch (_: Exception) {}
    }

    private fun resetJellyfin() {
        jfIndex.clear(); AudioFacts.clearJellyfin()
        try { jfStateFile.delete(); jfFactsFile.delete() } catch (_: Exception) {}
    }

    /**
     * Messages from Jellyfin's live socket (JellyfinConnect passes them on): a library change starts one delta pass instead of any polling (a burst of
     * scan messages becomes one pass), and what the server says it removed leaves the phone at once. Play counts and favourites (UserDataChanged) do not
     * touch the song list, so they start nothing. "SocketOpen" is JellyfinConnect's own: after a gap the phone catches up with one delta.
     */
    fun onServerMessage(type: String, data: JSONObject?) {
        val c = serverChange(type, data) ?: return
        if (c.removed.isNotEmpty()) jfSync.removed(c.removed)
        if (c.wantCount) jfSync.wantCount()
        if (c.sync && (!c.onlyIfStale || System.currentTimeMillis() - lastJfSyncAt > 2 * 60_000L)) syncJellyfinSoon()
    }

    /** Where Jellyfin has [gone] now, asked there and then: a file swapped for a better one comes back under another id before this phone has heard (4x1). */
    suspend fun newCopyOf(gone: Track): Track? = withContext(Dispatchers.IO) {
        val url = prefs.jellyfinUrl; val key = prefs.jellyfinApiKey
        if (url.isBlank() || key.isBlank()) return@withContext null
        try {
            val uid = jellyfinUserId ?: jellyfinUser(url, key) ?: return@withContext null
            com.ipodemu.playback.OtherCopy.swapped(gone, jellyfin.search(url, key, uid, gone.title))
        } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) { null }
    }

    /** A song's file was not there and this phone knows no other copy yet (a new download, a Hi-Res swap): Jellyfin's changes are fetched in a few seconds. */
    fun lookAgain() = syncJellyfinSoon()

    @Volatile private var lastJfSyncAt = 0L
    private var jfDebounceSince = 0L
    private fun syncJellyfinSoon() {
        val now = System.currentTimeMillis()
        val pending = jfDebounce?.isActive == true
        // a long scan sends a message every few seconds: wait for quiet, but never longer than 30 s from the first message
        if (pending && now - jfDebounceSince >= 30_000L) return
        if (!pending) jfDebounceSince = now
        jfDebounce?.cancel()
        jfDebounce = scope.launch { kotlinx.coroutines.delay(4_000); mergeJellyfin() }
    }

    /** Fallback when the socket is down: look for changes every 15 minutes (a delta is one small request). */
    private fun startJfPoll() {
        if (jfPoll?.isActive == true) return
        jfPoll = scope.launch { while (true) { kotlinx.coroutines.delay(15 * 60_000L); if (!socketUp()) mergeJellyfin() } }
    }

    /** What Settings > Cache shows: the saved covers, the saved song list (with its facts and cursor) and the audio kept for replay and ahead-of-play. */
    fun cacheBytes(streamBytes: Long = 0L): Long =
        art.sizeBytes() + listOf(remoteFile, mergedFile, jfStateFile, jfFactsFile).sumOf { if (it.exists()) it.length() else 0L } + streamBytes

    /**
     * Settings > Clear cache: every saved cover (and what the app remembered about them) goes, and the audio kept for replay. The song list, its stream
     * facts, the sign-in and the playlists stay: the list is what makes the next start instant, and it costs the server nothing to keep. Covers
     * come back one by one, only for what is on screen.
     */
    fun clearCache() {
        art.clearAll()
        notifyChange()
    }
    private val plex = PlexDirectClient()
    @Volatile private var plexSectionKey: String? = null
    // NAS songs get real tags (and embedded covers) read in the background; what was read is kept in nas-tags.bin
    private val nas = NasDirectClient(File(ctx.filesDir, "nas-tags.bin"), hasArt = { art.has(it) }, saveArt = { k, b -> art.save(k, b) })
    private val lidarr = LidarrClient()
    private val slskd = SlskdClient()
    private val fileMover = FileMoverClient()
    private val prefs = Prefs(ctx)
    private val downloader = DownloadCoordinator(prefs)
    private val webCover = WebCovers({ if (prefs.hasJellyfinAccount) prefs.flacieWebUrl else "" }, {
        mapOf("X-Emby-Token" to prefs.accountToken, "X-Jellyfin-Server" to prefs.accountServer.trimEnd('/'))
    }, WebCovers::get)
    private val webCoverSlots = kotlinx.coroutines.sync.Semaphore(6)

    init {
        // covers for streamed tracks are fetched the first time they are shown, then kept on disk like scanned ones
        // Jellyfin covers: fixed sizes, through the gate, once per picture (see ArtCache); the other sources below as before
        // F2: with FLACie Web connected every cover comes from its /art (phone and web show the same picture); the lookups below run only when it gives nothing
        art.jfFetch = { id, full, tag, etag, p ->
            webCoverSlots.withPermit { withContext(Dispatchers.IO) { webCover.fetch("jf$id", tag, full, etag) } }
                ?: if (prefs.jellyfinUrl.isBlank()) null else covers.fetch(prefs.jellyfinUrl, prefs.jellyfinApiKey, id, full, tag, etag, p)
        }
        art.fetcher = { key ->
            (if (fromWeb(key)) webCover.fetch(key, null, false, null)?.takeIf { it.code in 200..299 }?.body else null) ?: when {
                key.startsWith("px") && prefs.plexUrl.isNotBlank() ->
                    CoverLookup.bytes("${prefs.plexUrl.trimEnd('/')}/library/metadata/${key.substring(2)}/thumb", mapOf("X-Plex-Token" to prefs.plexToken))
                key.startsWith("it") -> CoverLookup.fetch(key)
                    // no catalog has it: the picture in the song's own file (5a3)
                    ?: CoverLookup.ownPicture(key)?.takeIf { prefs.jellyfinUrl.isNotBlank() }?.let { own ->
                        kotlinx.coroutines.runBlocking { covers.fetch(prefs.jellyfinUrl, prefs.jellyfinApiKey, own.substring(2), true, null, null, Priority.VISIBLE) }.takeIf { it.code in 200..299 }?.body }
                key.startsWith("nf") -> NasCover.fetch(key, prefs.nasUsername, prefs.nasPassword, prefs.nasDomain)
                else -> null
            }
        }
    }
    /** Jellyfin/Plex/NAS tracks -- each both folded into [tracks] (deduped against whatever else is
     * showing) and exposed here on its own, for a dedicated library section (like Playlists/Artists/
     * etc) separate from the blended view. Kept cached so re-merging (after a rescan, or switching
     * Sync devices) doesn't need a fresh network round trip. */
    @Volatile var jellyfinTracks: List<Track> = emptyList(); private set
    @Volatile var plexTracks: List<Track> = emptyList(); private set
    @Volatile var nasTracks: List<Track> = emptyList(); private set
    /** NAS files Jellyfin doesn't also serve -- what the NAS section lists, since the rest are the same files. */
    fun nasOnlyTracks(): List<Track> {
        val n = nasTracks; val j = jellyfinTracks
        nasOnlyCache?.let { if (it.first === n && it.second === j) return it.third }
        val files = j.mapNotNullTo(HashSet()) { it.fileKey }; val keys = SongIndex(j)
        return n.filter { it.fileKey !in files && !keys.has(it) }.also { nasOnlyCache = Triple(n, j, it) }
    }
    @Volatile private var nasOnlyCache: Triple<List<Track>, List<Track>, List<Track>>? = null

    /** Status of the in-flight "download this missing track" request, if any -- Settings > Lidarr's
     * search screen binds to this to show progress. Null once nothing has been requested this session. */
    @Volatile var downloadStatus: DownloadStatus? = null; private set

    /** Search's "Download" action: races Soulseek against Lidarr (see DownloadCoordinator). A
     * Soulseek win carries a ready-to-play Track straight in the DONE status -- added immediately,
     * no waiting on anything. A Lidarr win doesn't have that (Lidarr does its own import under its
     * own naming), so that path still relies on the scheduled re-merges noticing it via Jellyfin. */
    /** Called after a service connection is saved from its Settings screen, so the account copy gets updated. */
    var onServicesChanged: (() -> Unit)? = null

    /** Re-tries every configured service in the background (after the account restored connections). */
    fun reconnectAll() { jellyfinUserId = null; mergeJellyfin(); mergePlex(); mergeNas(); checkLidarr(); checkSlskd(); checkFileMover() }

    @Volatile private var keyCache: Pair<List<Track>, Map<String, Track>>? = null
    private fun byKey(): Map<String, Track> { val t = tracks; keyCache?.let { if (it.first === t) return it.second }; return t.oneCopyBy { dedupKey(it) }.also { keyCache = t to it } }
    @Volatile private var jfKeyCache: Pair<List<Track>, Map<String, Track>>? = null
    fun jellyfinByKey(): Map<String, Track> { val t = jellyfinTracks; jfKeyCache?.let { if (it.first === t) return it.second }; return t.associateBy { dedupKey(it) }.also { jfKeyCache = t to it } }
    private val jfItemRe = Regex("/Audio/([0-9a-fA-F]{32})/")
    @Volatile private var jfIdCache: Pair<List<Track>, Map<String, Track>>? = null
    /** The Jellyfin song for an item id (remote control and Jams send item ids). */
    fun jellyfinTrack(id: String): Track? {
        val t = jellyfinTracks
        val m = jfIdCache?.takeIf { it.first === t }?.second ?: t.mapNotNull { x -> jfItemRe.find(x.path)?.let { it.groupValues[1].lowercase() to x } }.toMap().also { jfIdCache = t to it }
        // with the server's fixes over it, as the lists have it: the song's own album and cover, never the compilation's (owner, 13 Dec, 1b3)
        return m[id.lowercase()]?.let { LibraryFixes.over(it) }
    }
    /** This track as a Jellyfin item id: its own stream, or the Jellyfin copy of the same song; null if Jellyfin has none. */
    fun jellyfinIdOf(t: Track): String? = jfItemRe.find(t.path)?.groupValues?.get(1) ?: jellyfinByKey()[dedupKey(t)]?.let { jfItemRe.find(it.path)?.groupValues?.get(1) }

    /** A playlist/favourite entry on this device: the exact file, or -- for an entry synced from another device --
     * this library's copy of the same song by title + artist. */
    fun resolve(path: String, meta: Pair<String, String>?): Track? =
        byPath()[path]
            // the same Jellyfin song saved under the server's older address (Wild Ones, owner 2 Nov): matched by its id
            ?: JellyfinPaths.idOf(path)?.let { jellyfinTrack(it) }
            ?: meta?.let { byKey()[matchKey(it.first, it.second)] } ?: jellyfinByPath()[path] ?: meta?.let { findLoose(it.first, it.second) }
            // an entry saved when the song still showed its file name (see TrackTitles): the cleaned song remembers that title
            ?: meta?.let { m -> jellyfinByOrigTitle()[normTitle(m.first)]?.takeIf { m.second.isBlank() || primaryArtist(m.second) == primaryArtist(it.artist) || primaryArtist(m.second) in setOf("unknown", "unknown artist") } }
            // a Jellyfin stream the library hasn't listed (yet): still playable from what the playlist recorded
            // (moved onto the server in use now: an older address may not be reachable any more)
            ?: if (meta != null && path.startsWith("http") && "/Audio/" in path) Track(
                path = JellyfinPaths.rebase(path, prefs.jellyfinUrl), title = meta.first, artist = meta.second, album = "", albumArtist = meta.second, genre = "", trackNo = 0, discNo = 0,
                durationMs = 0, year = 0, isMusic = true, artKey = jfItemRe.find(path)?.let { "jf" + it.groupValues[1] },
                mtime = 0, size = 0, source = TrackSource.JELLYFIN,
            ) else null

    private fun jellyfinByPath(): Map<String, Track> { val t = jellyfinTracks; jfPathCache?.let { if (it.first === t) return it.second }; return t.associateBy { it.path }.also { jfPathCache = t to it } }
    @Volatile private var jfPathCache: Pair<List<Track>, Map<String, Track>>? = null
    private fun jellyfinByOrigTitle(): Map<String, Track> {
        val t = jellyfinTracks
        jfOrigCache?.let { if (it.first === t) return it.second }
        return HashMap<String, Track>().also { h -> t.forEach { if (it.origTitle.isNotEmpty()) h.putIfAbsent(normTitle(it.origTitle), it) } }.also { jfOrigCache = t to it }
    }
    @Volatile private var jfOrigCache: Pair<List<Track>, Map<String, Track>>? = null

    /** The signed-in account's user when Jellyfin is the account's own server (its token can't list /Users). */
    private suspend fun jellyfinUser(url: String, key: String): String? =
        prefs.accountUserId.takeIf { it.isNotBlank() && prefs.accountServer.trimEnd('/') == url.trimEnd('/') } ?: jellyfin.firstUserId(url, key)

    /** Called on the main thread when a download finishes (App records it in UserData.downloads). */
    var onDownloaded: ((DownloadEntry) -> Unit)? = null

    /** Each request's latest status, by [songKey]/[albumKey], so every search row can show its own progress. */
    val downloads = java.util.concurrent.ConcurrentHashMap<String, DownloadStatus>()
    private val asked = java.util.concurrent.ConcurrentHashMap<String, WebCatalog.Song>()
    /** The songs being fetched right now, for Search: they are there at once, and play as they arrive. */
    fun songsComing(): List<WebCatalog.Song> = asked.filter { (k, s) -> downloads[k]?.stage != DownloadStage.FAILED && findSong(s.title, s.artist) == null }.values.toList()
    /** Downloads in progress on this phone (with their story so far) and the log of finished ones, for the Downloads screen. */
    val runningDownloads = java.util.concurrent.ConcurrentHashMap<String, RunningDownload>()
    val downloadLog = DownloadLog(ctx)
    /** What the status tags under songs say (running / recently finished / failed), see [DownloadTags]. */
    val tags = DownloadTagStore()
    private val web = FlacieWebClient(prefs)
    fun songKey(artist: String, title: String) = "s|" + matchKey(title, artist)
    fun albumKey(a: WebCatalog.Album) = "a|${a.id}"

    /**
     * Tap-to-ear: [requestDownload] as before, and when FLACie Web has a stream within [TapToEar.BUDGET_MS] the song plays from it at once ([play], on the main
     * thread) while the download runs. No stream, or a slow one: only the download, as before.
     */
    fun downloadAndStream(artist: String, title: String, album: String, durationMs: Long, artUrl: String?, noStream: ((DownloadStatus?) -> Unit)? = null, play: (Track) -> Unit) {
        if (title.isBlank()) { requestDownload(artist, title, album, durationMs, artUrl = artUrl); return }
        var streaming: Track? = null
        val landed = java.util.concurrent.atomic.AtomicBoolean(false)
        val known = TapToEar.readyFor(aheadKey(artist, title), System.currentTimeMillis())
        // its link was found while the row was on the screen: it plays now, and all else (the download, the row's words) comes after the sound was asked for (4r7)
        if (known != null) {
            pressWarm?.cancel()   // (what it holds of the song is let go for the player)
            val t = TapToEar.track(prefs.flacieWebUrl, artist, title, album, durationMs)
            TapToEar.remember(t, known); streaming = t; TapToEar.latestTapAtMs = System.currentTimeMillis()
            play(t)
        }
        // the lossless file landed: if its stream is still playing, the player lines them up and swaps (or leaves it, for another version)
        requestDownload(artist, title, album, durationMs, artUrl = artUrl) { file -> landed.set(true); streaming?.let { s -> TapToEar.swapper?.invoke(s, file) } }
        if (known != null) return
        val asked = System.currentTimeMillis()
        TapToEar.latestTapAtMs = asked
        scope.launch {
            val info = try { withContext(Dispatchers.IO) { web.hasStream(artist, title, durationMs) } } catch (_: Exception) { null }
            // the number the cold tap is judged by (9 Dec): near 0 when the row was asked ahead, the rest of the look-up when the finger went down first
            android.util.Log.i("FLACie", "Stream timing: phone link ${System.currentTimeMillis() - asked} ms for $artist - $title (${info?.source ?: "none"})")
            // no stream to play now: the caller says so (with the download's own news, e.g. "Downloads need FLACie Web"), so a tap never looks like
            // it did nothing (owner, 1 Nov; found again 11 Dec: the phone search walk's tap showed nothing at all)
            val now = System.currentTimeMillis()
            if (info == null || !(TapToEar.inTime(asked, now) || TapToEar.playLate(asked, now, TapToEar.latestTapAtMs, landed.get()))) { noStream?.let { cb -> withContext(Dispatchers.Main) { cb(downloads[songKey(artist, title)]) } }; return@launch }
            val t = TapToEar.track(prefs.flacieWebUrl, artist, title, album, durationMs)
            TapToEar.remember(t, info)
            streaming = t
            withContext(Dispatchers.Main) { play(t) }
        }
    }

    /**
     * A SoundCloud remix's Download (9 Dec): FLACie Web gets that exact upload into the library, and it plays at once from its own SoundCloud
     * link (MP3, or HLS joined into one file by FLACie Web) when one comes within the budget; else only the download, as before.
     */
    fun linkAndStream(url: String, artist: String, title: String, durationMs: Long, play: (Track) -> Unit, started: (Boolean) -> Unit) {
        val asked = System.currentTimeMillis()
        val known = TapToEar.readyFor(aheadKey(artist, title, url), asked)
        if (known != null) { pressWarm?.cancel(); TapToEar.track(prefs.flacieWebUrl, artist, title, "", durationMs, url).let { TapToEar.remember(it, known); play(it) } }   // (4r7, as [downloadAndStream])
        scope.launch {
            // the link asked for alongside the download's start, not after it (cold tap, 9 Dec): the start's round trip no longer comes first
            val link = if (known != null) null else async(Dispatchers.IO) { try { web.hasStream(artist, title, durationMs, url) } catch (_: Exception) { null } }
            val ok = withContext(Dispatchers.IO) { try { web.startLink(url); true } catch (_: Exception) { false } }
            withContext(Dispatchers.Main) { started(ok) }
            if (link == null) return@launch
            val info = link.await()
            android.util.Log.i("FLACie", "Stream timing: phone remix link ${System.currentTimeMillis() - asked} ms for $artist - $title (${info?.source ?: "none"})")
            if (info == null || !TapToEar.inTime(asked, System.currentTimeMillis())) return@launch
            val t = TapToEar.track(prefs.flacieWebUrl, artist, title, "", durationMs, url)
            TapToEar.remember(t, info)
            withContext(Dispatchers.Main) { play(t) }
        }
    }

    /** A search row a tap may come for: its song, and the exact upload for a SoundCloud remix. */
    data class StreamRow(val artist: String, val title: String, val durationMs: Long, val url: String = "") { val key: String get() = aheadKey(artist, title, url) }

    /** One section's ask-ahead (the catalog's songs, the remixes), each with its own three at a time, as each is its own list on the web. */
    private inner class AheadGroup {
        val rows = java.util.concurrent.ConcurrentHashMap<String, StreamRow>()
        val queue = AheadQueue(scope, 3) { k ->
            rows[k]?.let { r ->
                if (!findLink(r)) return@let
                linked += k
                // the player made ready too: the stream's first bytes into its cache (cancelled with the ask when the row scrolls away)
                if (TapWarm.wanted(k, lastSeen, k in pressed)) warmHead(r)
            }
        }
    }
    /** Rows whose link is known, and rows a finger went down on (their stream is warmed wherever they are). */
    private val linked = java.util.Collections.newSetFromMap(java.util.concurrent.ConcurrentHashMap<String, Boolean>())
    private val pressed = java.util.Collections.newSetFromMap(java.util.concurrent.ConcurrentHashMap<String, Boolean>())
    private var pressWarm: kotlinx.coroutines.Job? = null

    /** Asks FLACie Web for [r]'s link and keeps the answer for its tap; a connection for the song itself is opened meanwhile. */
    private suspend fun findLink(r: StreamRow): Boolean {
        val i = web.hasStreamOrStop(r.artist, r.title, r.durationMs, r.url) ?: return false
        TapToEar.found(r.key, i, System.currentTimeMillis()); JellyfinNet.spareWeb(prefs.flacieWebUrl)
        return true
    }

    /** One song made ready for its page's Play (4r7): its link, and its start where the line is free. Ends with the page. */
    suspend fun streamAhead(r: StreamRow) {
        if (web.available && (TapToEar.readyFor(r.key, System.currentTimeMillis()) != null || findLink(r)) && !TapWarm.paid()) warmHead(r)
    }

    private suspend fun warmHead(r: StreamRow) {
        val w = TapToEar.warm ?: return
        try { w(TapToEar.track(prefs.flacieWebUrl, r.artist, r.title, "", r.durationMs, r.url).path) }
        catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) { /* the tap fetches it as before */ }
    }
    private val aheadGroups = java.util.concurrent.ConcurrentHashMap<String, AheadGroup>()

    /**
     * Tap-to-ear ahead (cold tap, 9 Dec): these are the rows of a search section the library doesn't have. Their links are asked of FLACie Web while
     * each row is on screen ([streamSeen], three at a time per section, newest first) and at once on a finger going down on Download ([streamDown]);
     * the tap's own ask then joins the one on its way there, so it waits only for what is left of it, or nothing. Same as the web (StreamAhead.cs).
     */
    fun streamRows(section: String, rows: List<StreamRow>) {
        if (!web.available) return
        val g = aheadGroups.getOrPut(section) { AheadGroup() }
        val keys = rows.map { it.key }.toHashSet()
        g.rows.keys.retainAll(keys)
        rows.forEach { g.rows[it.key] = it }
        g.queue.retain(keys)
        // rows that showed before they were registered here (the list draws, then this runs): the screen as last seen counts for them
        // and before the screen has said anything of them, the first three: they are on it (4r7)
        g.queue.show(lastSeen.filter { g.rows.containsKey(it) }.ifEmpty { rows.take(3).map { it.key } })
    }

    @Volatile private var lastSeen: List<String> = emptyList()

    /** The ask-ahead rows on screen now, top to bottom (keys from [aheadKey]). */
    fun streamSeen(keys: List<String>) { lastSeen = keys; aheadGroups.values.forEach { g -> g.queue.show(keys.filter { g.rows.containsKey(it) }) } }

    /** A finger went down on this row's Download. */
    fun streamDown(key: String) {
        pressed += key
        aheadGroups.values.forEach { g ->
            if (!g.rows.containsKey(key)) return@forEach
            // its link came already (the ask is over): only the warm-up is left to do, one press at a time
            val r = g.rows[key]
            JellyfinNet.spareWeb(prefs.flacieWebUrl)
            if (key in linked && r != null) { if (!TapWarm.paid()) { pressWarm?.cancel(); pressWarm = scope.launch { warmHead(r) } } }
            else g.queue.now(key)
        }
    }

    /** Leaving Search: every ask ahead stops. */
    fun streamStop() { lastSeen = emptyList(); pressWarm?.cancel(); linked.clear(); pressed.clear(); aheadGroups.values.forEach { g -> g.queue.reset(); g.rows.clear() } }

    /** Search's per-song Download. Several can run at once; each reports under its own key. */
    fun requestDownload(artist: String, title: String, album: String, durationMs: Long = 0, hiRes: Boolean = false, fallbackToNormal: Boolean = true,
                        /** How many places down the queue the song will play (fetch ahead): 3 or more asks FLACie Web for Hi-Res straight away, fewer for the quickest copy. */
                        placesAhead: Int = 0,
                        /** The cover search showed it with: FLACie Web keeps it as its cover (owner, 6 Nov). */
                        artUrl: String? = null,
                        /** One of an opened album's missing songs: nobody waits for it, so it waits its turn on the server; pressed on its own, it goes at once (4x1). */
                        list: Boolean = false, then: ((Track) -> Unit)? = null) {
        @Suppress("NAME_SHADOWING") val title = fixMojibake(title); @Suppress("NAME_SHADOWING") val artist = fixMojibake(artist); @Suppress("NAME_SHADOWING") val album = fixMojibake(album)
        val key = songKey(artist, title)
        // what to do with the song once it is here (the car's "Download and play"), on the main thread
        if (then != null) thenPlay[key] = then
        // asked twice is fetched once: the first status can be seconds away (FLACie Web is asked before anything is reported), so the running
        // download is what counts (3s4, 24 Dec)
        runningDownloads[key]?.let { r ->
            // on its way as one of a list, and now somebody wants it: the server is told, and it goes before all the others
            if (r.listed && !list) { r.listed = false; scope.launch(Dispatchers.IO) { try { if (web.available) web.startDownload(artist, title, album, durationMs, SmartDownload.modeFor(0, false), artUrl) } catch (_: Exception) { } } }
            return
        }
        val label = "${title.ifBlank { album }} · $artist${if (hiRes) " (Hi-Res)" else ""}"
        if (title.isNotBlank()) asked[key] = WebCatalog.Song(artist, title, album, artUrl, durationMs, 0, 0)
        runningDownloads[key] = RunningDownload(java.util.UUID.randomUUID().toString(), label, if (list) "Playlist" else "Search", CoverLookup.key(artist, album, title)).also { it.listed = list }
        // the tag is there at once (before the job's first status): a row asked to download shows "Downloading · Starting..." immediately
        if (title.isNotBlank()) tags.onStatus(matchKey(title, artist), DownloadStatus(DownloadStage.REQUESTED, ""), System.currentTimeMillis())
        scope.launch {
            val report: (DownloadStatus) -> Unit = { status -> onStatus(key, status, DownloadEntry(artist, title.ifBlank { album }, album, "", 0, ""), tagKey = if (title.isBlank()) null else matchKey(title, artist), durationMs = durationMs) }
            // always ends DONE or FAILED with a reason, and is stopped after 3 minutes without news (DownloadGuard)
            DownloadGuard.run(report = report) { r ->
                // FLACie Web does it when it is set up, allows downloads and answers (it races the sources, picks the quickest copy and upgrades it to Hi-Res
                // later, and the progress and source label below are the server's); otherwise this phone's own code does, unless the quiet switch is off.
                // An explicit Hi-Res download that must not fall back to a normal copy stays on the phone: the server's Hi-Res mode would file a normal one.
                // A request with no song title (an album or artist from search) also stays here: the server downloads songs.
                val serverOk = web.available && serverAllowsDownloads()
                val tryServer = serverOk && title.isNotBlank() && (!hiRes || fallbackToNormal)
                val ask = SmartDownload.Ask(artist, title, album, durationMs, SmartDownload.modeFor(placesAhead, hiRes))
                val handled = tryServer && SmartDownload.run(ask, prefs.fileMoverUrl, { web.startDownload(artist, title, album, durationMs, ask.mode, artUrl, list) }, { web.downloadStatus(it) }, r,
                    // (a whole album follows its songs calmly, and for as long as their turns take)
                    pollMs = if (list) 5_000 else 1_000, maxMs = if (list) 6 * 60 * 60_000L else 30 * 60_000L)
                when (SmartDownload.choose(serverOk, handled, prefs.downloadOnPhone)) {
                    DownloadRoute.SERVER -> {}
                    DownloadRoute.OFF -> r(DownloadStatus(DownloadStage.FAILED, SmartDownload.OFF_MESSAGE))
                    DownloadRoute.PHONE -> if (hiRes) downloader.downloadHiRes(artist, title, album, durationMs, fallbackToNormal, r) else downloader.download(artist, title, album, durationMs, r)
                }
            }
        }
    }

    @Volatile private var serverDownloads: Pair<Long, Boolean>? = null
    /** Whether FLACie Web lets downloads happen (its settings say so; asked at most every five minutes). Unknown or unreachable counts as yes: the start call then finds out. */
    private suspend fun serverAllowsDownloads(): Boolean {
        val c = serverDownloads
        if (c != null && System.currentTimeMillis() - c.first < 300_000L) return c.second
        return try { withContext(Dispatchers.IO) { web.settings().downloads }.also { serverDownloads = System.currentTimeMillis() to it } } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) { true }
    }

    /** A whole album or EP from search. */
    fun requestAlbum(a: WebCatalog.Album) {
        val key = albumKey(a)
        if (runningDownloads.containsKey(key)) return
        runningDownloads[key] = RunningDownload(java.util.UUID.randomUUID().toString(), "${a.cleanTitle} · ${a.artist}", "Search", null)
        // the entry's empty path makes Recently Added list the album's songs
        scope.launch { DownloadGuard.run(report = { status -> onStatus(key, status, DownloadEntry(a.artist, a.cleanTitle, a.cleanTitle, "", 0, "")) }) { r -> downloader.downloadAlbum(a, r) } }
    }

    /** Keeps the download's story (each status, and what each source said) and writes it to the log when it ends. */
    private fun track(key: String, status: DownloadStatus) {
        val r = runningDownloads[key] ?: return
        if (!status.miss) { r.message = status.message; if (status.source != null) r.current = status.source }
        if (r.trail.lastOrNull()?.let { it.text == status.message && it.source == status.source } != true) r.trail += TrailStep(System.currentTimeMillis(), status.source, status.message, status.miss)
        if (status.stage == DownloadStage.DONE || status.stage == DownloadStage.FAILED) {
            runningDownloads.remove(key)
            val done = status.stage == DownloadStage.DONE
            val file = status.newTracks.firstOrNull()?.path?.substringAfter("/file?path=", "")?.takeIf { it.isNotEmpty() }?.let { java.net.URLDecoder.decode(it, "UTF-8") }
            downloadLog.add(DownloadRecord(r.id, r.label, r.kind, r.startedAt, System.currentTimeMillis(), done, if (done) status.source else null, status.message, file, r.artKey, r.trail.toList()))
        }
    }

    private fun onStatus(key: String, status: DownloadStatus, entry: DownloadEntry, tagKey: String? = null, durationMs: Long = 0) {
        downloadStatus = status
        track(key, status)
        downloads[key] = status
        tags.onStatus(tagKey, status, System.currentTimeMillis())
        addDownloadedTracks(status.newTracks)
        notifyChange()
        if (status.stage == DownloadStage.DONE) {
            reportToWeb(DownloadReport.itemsFor(entry.artist, if (tagKey == null) "" else entry.title, entry.album, durationMs, status, System.currentTimeMillis()))
            refreshAfterDownload()
            val t = status.newTracks.singleOrNull()
            val e = if (t != null) DownloadEntry(t.artist, t.title, t.album, t.path, System.currentTimeMillis(), status.source.orEmpty())
                else entry.copy(album = status.newTracks.firstOrNull()?.album ?: entry.album, time = System.currentTimeMillis(), source = status.source.orEmpty())
            main.post { onDownloaded?.invoke(e) }
            status.newTracks.firstOrNull()?.let { t -> thenPlay.remove(key)?.let { cb -> main.post { cb(t) } } }
        }
        if (status.stage == DownloadStage.FAILED) thenPlay.remove(key)
    }
    private val thenPlay = java.util.concurrent.ConcurrentHashMap<String, (Track) -> Unit>()

    /**
     * Tells FLACie Web (when this account has one configured) that these songs were downloaded, so it can show them as recently downloaded,
     * add them to the user's session and stop offering them again. Fire and forget on its own coroutine: one retry, nothing is shown, nothing
     * blocks the download or playback, and only the outcome (never a token or an address) is logged.
     */
    private fun reportToWeb(items: List<DownloadReport.Item>) {
        if (items.isEmpty() || !web.available) return
        scope.launch(Dispatchers.IO) {
            var ok = 0
            for (i in items) if (DownloadReport.deliver(i, { web.reportDownloaded(DownloadReport.json(it)) })) ok++
            android.util.Log.d("FLACie", "download report to FLACie Web: $ok of ${items.size} accepted")
        }
    }

    private fun refreshAfterDownload() {
        scope.launch { kotlinx.coroutines.delay(15_000L); mergeJellyfin(); mergePlex(); mergeNas() }
        scope.launch { kotlinx.coroutines.delay(40_000L); mergeJellyfin(); mergePlex(); mergeNas() }
    }

    @Volatile private var matchCache: Pair<List<Track>, Map<String, Track>>? = null
    @Volatile private var matchAll: Pair<List<Track>, Map<String, List<Track>>>? = null
    /** This library's copy of a song by title and artist, the one on [album] when there is one (the DJ's "Out of Space" from the album, not the live
     *  one of the same name, owner 9 Nov), else whichever release it is on; null if it has none. */
    fun findSong(title: String, artist: String, album: String = ""): Track? {
        val s = derive().songs
        if (album.isNotBlank()) {
            val all = matchAll?.takeIf { it.first === s }?.second ?: s.groupBy { it.matchKey }.also { matchAll = s to it }
            val want = album.lowercase().filter { it.isLetterOrDigit() }
            all[matchKey(title, artist)]?.firstOrNull { it.album.lowercase().filter { c -> c.isLetterOrDigit() } == want }?.let { return it }
        }
        return byMatch()[matchKey(title, artist)]
    }
    /** Every song by its [Track.matchKey], the album's copy over a best-of's; made once per library. */
    fun byMatch(): Map<String, Track> { val s = derive().songs; return matchCache?.takeIf { it.first === s }?.second ?: s.oneCopyBy { it.matchKey }.also { matchCache = s to it } }

    /**
     * Makes the ways a song is found by name, a moment after the library is shown and never on the main thread (4l1). They were made by whoever asked first:
     * one playlist song that is not here under its path, on Home or the Library page, cleaned every title of the library in the frame that drew it.
     */
    private fun readyToFind() { byMatch(); byKey(); jellyfinByOrigTitle(); findLoose("no song is called this", "nobody") }

    @Volatile private var copiesIndex: Pair<Any, Map<String, List<Track>>>? = null
    /** Every copy of a song in this library, the second copies the song lists hide included (Song info fills a file's missing tags from them, 3b6). */
    fun copiesOf(title: String, artist: String): List<Track> {
        val d = derive()
        val idx = copiesIndex?.takeIf { it.first === d }?.second ?: d.byPath.values.groupBy { it.matchKey }.also { copiesIndex = d to it }
        return idx[matchKey(title, artist)].orEmpty()
    }

    /** Whether anything can download here: FLACie Web (it does the downloading), Soulseek with the file mover on this phone, or Lidarr. */
    fun downloadsConfigured() = web.available ||(prefs.slskdUrl.isNotBlank() && prefs.fileMoverUrl.isNotBlank()) || prefs.lidarrUrl.isNotBlank() || (prefs.fileMoverUrl.isNotBlank() && prefs.fileMoverApiKey.isNotBlank())

    /** A song with this title whose credit is missing or the same artist spelled another way (a file with no artist tag), when the exact match finds nothing. */
    fun findLoose(title: String, artist: String): Track? {
        val nt = normTitle(title); val pa = primaryArtist(artist)
        // the songs grouped by their cleaned title once per library, not every song's title cleaned again for each lookup: a playlist with songs not
        // matched by path took 3 s to open (owner, 1 Nov)
        val d = derive()
        val byTitle = looseIndex?.takeIf { it.first === d }?.second ?: d.songs.groupBy { normTitle(it.title) }.also { looseIndex = d to it }
        val sameArtist = { t: Track -> primaryArtist(t.artist).let { a -> a.isEmpty() || a == "unknown artist" || a == "unknown" || (pa.isNotEmpty() && (a.contains(pa) || pa.contains(a) || folderArtist(t) == pa)) } }
        byTitle[nt].orEmpty().firstOrNull { t -> normTitle(t.title) == nt && sameArtist(t) }?.let { return it }
        // then the song's own name on both sides: Spotify's "More And More - Single Version" is the "More And More" downloaded for it (owner, 5 Nov:
        // shown as missing in the playlist); a remix keeps its word
        val bt = baseTitleKey(title)
        if (bt.isEmpty()) return null
        val byBase = baseIndex?.takeIf { it.first === d }?.second ?: d.songs.groupBy { baseTitleKey(it.title) }.also { baseIndex = d to it }
        return byBase[bt].orEmpty().firstOrNull(sameArtist)
    }

    @Volatile private var looseIndex: Pair<Any, Map<String, List<Track>>>? = null
    @Volatile private var baseIndex: Pair<Any, Map<String, List<Track>>>? = null

    /** Any track by file path (playlists and favourites store paths). */
    fun byPath(): Map<String, Track> = derive().byPath

    /** Albums with the newest files first. */
    fun recentAlbums(limit: Int = 24): List<Group> = derive().newestAlbums.take(limit)
    /** The songs added last, newest first. */
    fun recentSongs(limit: Int): List<Track> = derive().newestSongs.take(limit)

    val memos: List<Track> get() = derive().memos

    // Derived views are rebuilt (off the UI thread) whenever the track list changes.
    private class Derived(
        val src: List<Track>, val songs: List<Track>, val artists: List<Group>, val albums: List<Group>,
        val genres: List<Group>, val playlists: List<Group>, val byPath: Map<String, Track> = emptyMap(), val fixVer: Int = -1,
        val lists: Map<String, List<String>> = emptyMap(),
    ) {
        // sorted once per list and not each time a page opens: Search and Library sorted all songs again on the main thread at every opening (4l1)
        val newestSongs: List<Track> by lazy { songs.sortedByDescending { it.mtime } }
        val newestAlbums: List<Group> by lazy { albums.map { g -> g to g.tracks.maxOf { it.mtime } }.sortedByDescending { it.second }.map { it.first } }
        val memos: List<Track> by lazy { src.filter { !it.isMusic }.sortedByDescending { it.mtime } }
        fun ready() = apply { newestSongs; newestAlbums; memos }
    }
    @Volatile private var derived = Derived(emptyList(), emptyList(), emptyList(), emptyList(), emptyList(), emptyList())

    /** The list about to be shown, its views made already: whoever asks in the moment between the two assignments of [show] gets them. */
    @Volatile private var incoming: List<Track>? = null

    /**
     * Shows [list] as the library, its sorted views made first, on the thread this is called from (never the main one). The saved library used to be shown
     * without them, so on every start the main thread sorted all of it while Home was being drawn: about 0.3 s with 10,000 songs (3y8, 22 Dec).
     */
    private fun show(list: List<Track>) { val d = views(list, LibraryFixes.version).ready(); incoming = list; derived = d; tracks = list
        scope.launch { kotlinx.coroutines.delay(1_500); if (derived === d) readyToFind() } }

    /** The server's fixes were read, off the main thread: the views are made again with them, if they say anything new. */
    @Synchronized fun fixesCame() { if (tracks.isNotEmpty() && derived.fixVer != LibraryFixes.version) { show(tracks); notifyChange() } }

    private fun derive(): Derived {
        val src = tracks
        val d0 = derived
        val fv = LibraryFixes.version
        // new fixes from the server: the main thread keeps the views it has until [fixesCame] has made the new ones
        if ((d0.src === src || d0.src === incoming) && (d0.fixVer == fv || android.os.Looper.myLooper() === android.os.Looper.getMainLooper())) return d0
        return views(src, fv).also { derived = it }
    }

    /** How often the whole library was sorted into its views (for the test). */
    @Volatile internal var viewsMade = 0; private set

    private fun views(src: List<Track>, fv: Int): Derived {
        viewsMade++; val lists = m3uPlaylists
        val keys = SortKeys(); val trackOrder = keys.trackOrder; val albumOrder = keys.albumOrder
        // the server's fixes over the tags (version names, songs' own albums), and one copy of a recording in the song lists (LibraryFixes)
        val m = LibraryFixes.apply(src.filter { it.isMusic })
        val songs = m.filterNot { LibraryFixes.isHidden(it) }.sortedBy { keys.of(it.title) }
        // "Various Artists", "VA", "Unknown Artist" and blank are never an artist (owner, 11 Dec): a compilation's songs go under their own track
        // artist, a song with no real artist under none. Asked once per distinct name.
        val noName = HashMap<String, Boolean>()
        fun none(n: String) = noName.getOrPut(n) { noNameArtist(n) }
        val artists = m.mapNotNull { t -> (if (!none(t.albumArtist)) t.albumArtist else t.artist).takeUnless { none(it) }?.let { it to t } }
            .groupBy({ it.first }, { it.second }).map { (k, v) ->
            Group(k, v.sortedWith(albumOrder), v.firstNotNullOfOrNull { it.artKey })
        }.sortedBy { keys.of(it.name) }
        val albums = m.groupBy { it.albumKey }.map { (_, v) ->
            Group(v[0].album.ifBlank { "Unknown Album" }, v.sortedWith(trackOrder), CoverVetting.albumArt(v))
        }.sortedBy { keys.of(it.name) }
        // Genres differing only by case ("HoodTrap" / "hoodtrap") are one genre.
        val genres = m.filter { it.genre.isNotEmpty() }.groupBy { it.genre.lowercase() }.map { (_, v) ->
            Group(v.groupingBy { it.genre }.eachCount().maxByOrNull { it.value }!!.key, v.sortedWith(albumOrder), v.firstNotNullOfOrNull { it.artKey })
        }.sortedBy { keys.of(it.name) }
        return Derived(src, songs, artists, albums, genres, buildPlaylists(m), m.associateBy { it.path }, fv, lists)
    }

    /** Each top-level folder under Music/ is a playlist ("pop(FLAC)" -> "pop"); .m3u files add more.
     * Remote tracks (Jellyfin, folded in by [mergeJellyfin]) have no real folder structure in their
     * path, so they sit out of folder-derived playlists entirely -- they still show up in Songs/
     * Albums/Artists like any other track, just not grouped into a bogus one-track "playlist" here. */
    private fun buildPlaylists(music: List<Track>): List<Group> {
        val byFolder = LinkedHashMap<String, MutableList<Track>>()
        for (t in music) {
            if (t.path.startsWith("http:") || t.path.startsWith("https:")) continue
            val dirs = t.path.split('/').dropLast(1)
            val mi = dirs.indexOfLast { it.equals("Music", ignoreCase = true) }
            val folder = (if (mi >= 0) dirs.getOrNull(mi + 1) else dirs.lastOrNull()) ?: continue
            val name = folder.replace(QUALITY_TAG, "").trim().ifEmpty { folder }
            byFolder.getOrPut(name.lowercase() + "" + name) { ArrayList() }.add(t)
        }
        val out = ArrayList<Group>()
        val used = HashSet<String>()
        for ((k, v) in byFolder) {
            val name = k.substringAfter("")
            used.add(name.lowercase())
            val sorted = v.sortedWith(compareBy(String.CASE_INSENSITIVE_ORDER) { it.path })
            out.add(Group(name, sorted, sorted.firstNotNullOfOrNull { it.artKey }))
        }
        val by = music.associateBy { it.path }
        for ((name, paths) in m3uPlaylists) {
            val ts = paths.mapNotNull { by[it] }
            if (ts.isEmpty()) continue
            out.add(Group(if (name.lowercase() in used) "$name (playlist)" else name, ts, ts.firstNotNullOfOrNull { it.artKey }))
        }
        return out.sortedBy { sortKey(it.name) }
    }

    fun songs(): List<Track> = derive().songs
    fun artists(): List<Group> = derive().artists
    fun albums(): List<Group> = derive().albums
    fun genres(): List<Group> = derive().genres
    /** ipodsync's own named playlists in Sync mode; folder-/m3u-derived groups otherwise. */
    fun playlists(): List<Group> = if (source == Source.SYNC) syncGroups else derive().playlists


    // ConcurrentHashMap rejects null values (a "no cover found" miss used to crash the app), so a miss is stored as ""
    private val albumArtUrlCache = java.util.concurrent.ConcurrentHashMap<String, String>()

    /** Best-effort cover art for an OWNED track that has no local [Track.artKey] -- NAS scans (no
     * embedded-tag reading) and Cloud/Soulseek injections never set one. Reuses the same Lidarr
     * catalog lookup the "not yet owned" rows already use, so a Top Result card can show real art
     * instead of the generic note-glyph placeholder. Cached per artist+album so repeat searches for
     * the same song don't re-hit Lidarr. */
    suspend fun albumArtUrl(artist: String, album: String): String? {
        if (prefs.lidarrUrl.isBlank() || prefs.lidarrApiKey.isBlank()) return null
        val key = "${artist.trim().lowercase()}|${album.trim().lowercase()}"
        albumArtUrlCache[key]?.let { return it.ifEmpty { null } }
        val term = album.ifBlank { artist }
        val url = try {
            lidarr.lookupAlbum(prefs.lidarrUrl, prefs.lidarrApiKey, term)
                .firstOrNull { it.artistName.trim().equals(artist.trim(), true) }?.imageUrl
        } catch (_: Exception) { null }
        albumArtUrlCache[key] = url ?: ""
        return url
    }

    /** Load the cached local library, then rescan. Runs regardless of [source] (so switching back to
     * LOCAL later is instant/fresh); only mirrors into the visible [tracks] while LOCAL is active. */
    fun start() {
        if (scanning) return
        scanning = true; scanCount = 0
        job = scope.launch {
            try {
                if (!loaded) {
                    // F3: the saved library first, before any network (see LibraryOpen)
                    LibraryOpen.run(loadSaved = {
                        com.ipodemu.Boot.span("library load()") { load() }
                        // the server's names and albums before the first look at the library, or all of it was sorted a second time for them (4i2)
                        LibraryFixes.loadOnce(File(cacheFile.parentFile, "library-fixes.json"))
                        com.ipodemu.Boot.span("library showSavedLibrary()") { showSavedLibrary() }
                        com.ipodemu.Boot.span("library loadRemote()") { loadRemote() }; com.ipodemu.Boot.span("library rebuild()") { rebuild() }; loaded = true
                        com.ipodemu.Boot.mark("library loaded: ${tracks.size} songs, ${jellyfinTracks.size} jellyfin")
                    }, shown = { notifyChange() }, refresh = {}, gate = savedGate)   // Home waits for this before it works its shelves out again from the whole library
                }
                if (source == Source.LOCAL) { mergeJellyfin(); mergePlex(); mergeNas(); checkLidarr(); checkSlskd(); checkFileMover() }
                downloadLog.all()   // read here, off the main thread, so the Downloads page has it at once
                runScan()
            } catch (_: Exception) {
            } finally {
                scanning = false; notifyChange()
            }
        }
    }

    /**
     * The saved library loaded, starting it if nothing has yet: "What's this song?" from the tile runs with FLACie closed, and with no songs loaded
     * every answer was "Not in your library" and Carry on played nothing (review, 8 Dec). At most [timeoutMs].
     */
    suspend fun ready(timeoutMs: Long = 15_000) { if (!loaded) { start(); savedGate.waitForSaved(timeoutMs) } }

    /** Settings > Reload library: every song is read from the servers again (not only what changed), so a fix in how songs are read reaches the ones
     *  already on the phone (owner, 2 Nov: compilation songs kept a wrong cover until a full read). */
    fun rescan() { jfIndex.cursor = ""; start() }

    /** Look for a real iPod on the PC running ipodsync at `host` (e.g. "my-pc:5070"). */
    fun findSyncDevices(host: String) {
        if (discoveringDevices) return
        discoveringDevices = true; syncError = null; notifyChange()
        scope.launch {
            try { syncDevices = sync.devices(host); lastSyncSearch = host }
            catch (e: Exception) { syncDevices = emptyList(); syncError = e.message ?: "Connection failed"; lastSyncSearch = null }
            finally { discoveringDevices = false; notifyChange() }
        }
    }

    /** Switch to Sync mode: fetch a real iPod's tracks and real playlists from ipodsync. Read-only for now. */
    fun loadSync(host: String, deviceRoot: String) {
        if (syncing) return
        syncing = true; syncError = null; notifyChange()
        scope.launch {
            try {
                val lib = sync.library(host, deviceRoot)
                syncTracks = lib.tracks; syncGroups = lib.playlists; m3uPlaylists = emptyMap()
                source = Source.SYNC
                syncDeviceLabel = "$deviceRoot  ($host)"
                rebuild()
                mergeJellyfin(); mergePlex(); mergeNas(); checkLidarr(); checkSlskd(); checkFileMover()
            } catch (e: Exception) {
                syncError = e.message ?: "Connection failed"
            } finally {
                syncing = false; notifyChange()
            }
        }
    }

    /** Back to whatever the last local scan found -- instant, no rescan needed. */
    fun useLocal() {
        if (source == Source.LOCAL) return
        m3uPlaylists = localM3u
        syncGroups = emptyList(); syncDeviceLabel = null; syncError = null
        source = Source.LOCAL
        rebuild()
        mergeJellyfin(); mergePlex(); mergeNas(); checkLidarr(); checkSlskd(); checkFileMover()
    }

    private var jfFirst: kotlinx.coroutines.Job? = null; private var jfFirstFor: Pair<String, String>? = null
    /** The first load on this server went wrong and is being tried again ([FirstSongs]). */
    @Volatile var firstLoadFailed = false; private set
    /** When the first songs were asked for (elapsedRealtime; 0: not yet): Home counts from here, however often it is drawn again or left. */
    @Volatile var firstAskedAt = 0L; private set
    /** The server has sent this account's song list once (it may be an empty library). By the list itself: another account on this phone starts at no. */
    val jellyfinAnswered: Boolean get() = jfIndex.cursor.isNotEmpty()
    /** Home's "Try again" while there is not one song yet: the try that hangs or waits is dropped and the server asked at once. */
    fun tryFirstSongsAgain() {
        if (jfIndex.size > 0) return
        val old = jfFirst
        firstLoadFailed = false; firstAskedAt = android.os.SystemClock.elapsedRealtime(); notifyChange()
        scope.launch { old?.cancel(); old?.join(); mergeJellyfin() }
    }

    /**
     * The "General Music Player" behaviour: whatever's on screen (local files, or a Sync-mode
     * iPod) quietly also gets Jellyfin's tracks folded in when a Jellyfin server is configured --
     * same song in both places (by normalized title+artist) shows once, preferring the copy that
     * doesn't need network. Talks to Jellyfin directly (no PC/ipodsync in the loop at all), so
     * this works whether or not anything else is turned on. If Jellyfin can't be reached right
     * now (not configured, no network, server down), this fails silently and whatever was already
     * showing just stays as-is -- no error, no retry loop.
     */
    private fun mergeJellyfin() {
        val url = prefs.jellyfinUrl
        val key = prefs.jellyfinApiKey
        if (url.isBlank() || key.isBlank()) return
        startJfPoll()
        // with nothing to show yet one asker is enough: it goes on until the first songs are in
        if (jfIndex.size == 0) { if (jfFirst?.isActive == true && jfFirstFor == url to key) return; firstLoadFailed = false; firstAskedAt = android.os.SystemClock.elapsedRealtime() }
        jfFirstFor = url to key
        jfFirst = scope.launch {
            var failures = 0
            while (true) try {
                savedGate.waitForSaved()
                // the first pass on this server pages through everything (at Background priority); later ones ask only for what changed since
                jfSync.sync()
                // another pass was already asking, so this one came straight back: it is no answer yet, and that pass may still fail
                if (jfIndex.size == 0 && !jellyfinAnswered) { kotlinx.coroutines.delay(1_000); continue }
                lastJfSyncAt = System.currentTimeMillis()
                // reached the server: Connected, also when nothing had changed (Settings said "Not connected" over 11,680 songs, owner 2 Nov)
                if (!jellyfinConnected || firstLoadFailed) { jellyfinConnected = true; firstLoadFailed = false; notifyChange() }
                break
            } catch (e: kotlinx.coroutines.CancellationException) { throw e }
            catch (_: Exception) {
                // offline or unreachable: what is there stays on screen. With no song at all yet it is tried again soon (3w6), for this sign-in only
                if (jfIndex.size > 0) break
                if (!firstLoadFailed) { firstLoadFailed = true; notifyChange() }
                kotlinx.coroutines.delay(FirstSongs.retryMs(++failures))
                if (prefs.jellyfinUrl != url || prefs.jellyfinApiKey != key) break
            }
        }
    }

    /** Settings > Jellyfin's "Connect" button: tests the server, saves it, and does the first
     * fetch+merge right away rather than waiting for the next background attempt. */
    /** Guest mode starts empty: forgets every server and download service on this device (not on the servers or in any
     * account) and their songs; this device's own music stays. */
    fun forgetAllServices() {
        prefs.jellyfinUrl = ""; prefs.jellyfinApiKey = ""; prefs.plexUrl = ""; prefs.plexToken = ""
        prefs.nasHost = ""; prefs.nasShare = ""; prefs.nasFolder = ""; prefs.nasUsername = ""; prefs.nasPassword = ""; prefs.nasDomain = ""
        prefs.lidarrUrl = ""; prefs.lidarrApiKey = ""; prefs.slskdUrl = ""; prefs.slskdApiKey = ""; prefs.fileMoverUrl = ""; prefs.fileMoverApiKey = ""
        jellyfinUserId = null; jellyfinConnected = false; plexConnected = false; nasConnected = false; lidarrConnected = false
        jellyfinStatus = null
        resetJellyfin()
        jellyfinTracks = emptyList(); plexTracks = emptyList(); nasTracks = emptyList(); downloaded = emptyList()
        rebuild(); saveRemote()
    }

    /** Forgets the Jellyfin server and its songs (the account copy follows on the next sync). */
    fun disconnectJellyfin() {
        prefs.jellyfinUrl = ""; prefs.jellyfinApiKey = ""
        jellyfinUserId = null; jellyfinConnected = false; jellyfinStatus = null; jellyfinTracks = emptyList()
        resetJellyfin()
        onServicesChanged?.invoke()
        rebuild(); saveRemote()
    }

    fun connectJellyfin(url: String, apiKey: String) {
        if (jellyfinConnecting) return
        jellyfinConnecting = true; jellyfinStatus = null; notifyChange()
        scope.launch {
            try {
                val (ok, info) = jellyfin.testConnection(url, apiKey)
                if (!ok) { jellyfinStatus = "Could not connect: $info"; jellyfinConnected = false; return@launch }
                val userId = jellyfinUser(url, apiKey)
                if (userId == null) { jellyfinStatus = "Connected, but this server has no users."; jellyfinConnected = false; return@launch }
                // another server or user than the saved list belongs to: start that list from scratch
                if ((prefs.jellyfinUrl.isNotBlank() && prefs.jellyfinUrl.trimEnd('/') != url.trimEnd('/')) || (jellyfinUserId != null && jellyfinUserId != userId)) { resetJellyfin(); jellyfinTracks = emptyList() }
                jellyfinUserId = userId
                prefs.jellyfinUrl = url; prefs.jellyfinApiKey = apiKey
                onServicesChanged?.invoke()
                jellyfinConnected = true
                jellyfinStatus = info?.let { "Connected to $it" } ?: "Connected"
                notifyChange()
                startJfPoll()
                // the first songs go the one way that is tried again until they are there; an account that has songs only asks what changed
                if (jfIndex.size == 0) mergeJellyfin() else { jfSync.sync(); lastJfSyncAt = System.currentTimeMillis() }
            } catch (e: Exception) {
                jellyfinStatus = "Could not connect: ${e.message}"; jellyfinConnected = false
                if (jfIndex.size == 0) mergeJellyfin()   // signed in, but the first songs did not come: that is tried again
            } finally {
                jellyfinConnecting = false; notifyChange()
            }
        }
    }

    private fun applyJellyfinMerge() { rebuild(); saveRemote() }

    /** Same direct-connect pattern as Jellyfin, against a Plex Media Server's own REST API. */
    private fun mergePlex() {
        val url = prefs.plexUrl
        val token = prefs.plexToken
        if (url.isBlank() || token.isBlank()) return
        scope.launch {
            try {
                val key = plexSectionKey ?: plex.firstMusicSectionKey(url, token)?.also { plexSectionKey = it } ?: return@launch
                plexTracks = plex.allAudio(url, token, key)
                plexConnected = true
                applyPlexMerge()
            } catch (_: Exception) { /* offline or unreachable -- keep showing what's already there */ }
        }
    }

    /** Settings > Plex's "Connect" button: tests the server, saves it, and does the first fetch+merge right away. */
    fun connectPlex(url: String, token: String) {
        if (plexConnecting) return
        plexConnecting = true; plexStatus = null; notifyChange()
        scope.launch {
            try {
                val (ok, info) = plex.testConnection(url, token)
                if (!ok) { plexStatus = "Could not connect: $info"; plexConnected = false; return@launch }
                val key = plex.firstMusicSectionKey(url, token)
                if (key == null) { plexStatus = "Connected, but this server has no music library."; plexConnected = false; return@launch }
                plexSectionKey = key
                prefs.plexUrl = url; prefs.plexToken = token
                onServicesChanged?.invoke()
                plexTracks = plex.allAudio(url, token, key)
                plexConnected = true
                plexStatus = info?.let { "Connected to $it" } ?: "Connected"
                applyPlexMerge()
            } catch (e: Exception) {
                plexStatus = "Could not connect: ${e.message}"; plexConnected = false
            } finally {
                plexConnecting = false; notifyChange()
            }
        }
    }

    private fun applyPlexMerge() { rebuild(); saveRemote() }

    /** Same idea again, but for a plain SMB/CIFS network share instead of a media server's API --
     * see [NasDirectClient] for how titles/artists/albums get inferred with no metadata service. */
    private fun mergeNas() {
        val host = prefs.nasHost
        val share = prefs.nasShare
        if (host.isBlank() || share.isBlank()) return
        scope.launch {
            try {
                nasTracks = nas.scanTracks(host, share, prefs.nasFolder, prefs.nasUsername, prefs.nasPassword, prefs.nasDomain, onUpdate = ::nasTagsRead)
                nasConnected = true
                applyNasMerge()
            } catch (_: Exception) { /* offline or unreachable -- keep showing what's already there */ }
        }
    }

    /** A batch of NAS files had their tags read: the improved list replaces the name-guessed one and the library is rebuilt
     * (the stored copy is written once reading is done, not per batch). */
    private fun nasTagsRead(list: List<Track>) {
        if (prefs.nasHost.isBlank()) return
        nasTracks = list
        // a rebuild of the whole library (and the list redraws it causes) costs seconds of CPU and heaps of garbage on a big library, and batches arrive every
        // few seconds: at most one rebuild per 2 min while the scan runs (the last batch always gets one)
        val wait = 120_000 - (android.os.SystemClock.elapsedRealtime() - lastNasRebuild)
        if (wait <= 0) { lastNasRebuild = android.os.SystemClock.elapsedRealtime(); rebuild() }
        else if (nasRebuildJob?.isActive != true) nasRebuildJob = scope.launch { kotlinx.coroutines.delay(wait); lastNasRebuild = android.os.SystemClock.elapsedRealtime(); rebuild() }
        remoteSaveJob?.cancel()
        remoteSaveJob = scope.launch { kotlinx.coroutines.delay(6_000); saveRemote() }
    }
    private var lastNasRebuild = 0L
    private var nasRebuildJob: Job? = null
    private var remoteSaveJob: Job? = null

    /** Settings > NAS's "Connect" button: tests the share, saves it, and does the first scan+merge right away. */
    fun connectNas(host: String, share: String, folder: String, username: String, password: String, domain: String) {
        if (nasConnecting) return
        nasConnecting = true; nasStatus = null; notifyChange()
        scope.launch {
            try {
                val (ok, info) = nas.testConnection(host, share, folder, username, password, domain)
                if (!ok) { nasStatus = "Could not connect: $info"; nasConnected = false; return@launch }
                val found = nas.scanTracks(host, share, folder, username, password, domain, onUpdate = ::nasTagsRead)
                prefs.nasHost = host; prefs.nasShare = share; prefs.nasFolder = folder
                prefs.nasUsername = username; prefs.nasPassword = password; prefs.nasDomain = domain
                onServicesChanged?.invoke()
                nasTracks = found
                nasConnected = true
                nasStatus = "Connected: ${found.size} tracks found"
                applyNasMerge()
            } catch (e: Exception) {
                nasStatus = "Could not connect: ${e.message}"; nasConnected = false
            } finally {
                nasConnecting = false; notifyChange()
            }
        }
    }

    /** Lidarr/slskd aren't music sources to merge in -- just download targets -- so unlike
     * Jellyfin/Plex/NAS there's nothing to fetch on a rescan, just a lightweight reachability check
     * so Settings shows "Connected" again without the user re-entering anything. */
    private fun checkLidarr() {
        val url = prefs.lidarrUrl; val key = prefs.lidarrApiKey
        if (url.isBlank() || key.isBlank()) return
        scope.launch {
            try {
                val (ok, info) = lidarr.testConnection(url, key)
                lidarrConnected = ok
                if (ok) { lidarrStatus = info?.let { "Connected to $it" } ?: "Connected"; notifyChange() }
            } catch (_: Exception) { /* offline or unreachable -- keep showing what's already there */ }
        }
    }

    fun connectLidarr(url: String, apiKey: String) {
        if (lidarrConnecting) return
        lidarrConnecting = true; lidarrStatus = null; notifyChange()
        scope.launch {
            try {
                val (ok, info) = lidarr.testConnection(url, apiKey)
                if (!ok) { lidarrStatus = "Could not connect: $info"; lidarrConnected = false; return@launch }
                prefs.lidarrUrl = url; prefs.lidarrApiKey = apiKey
                onServicesChanged?.invoke()
                lidarrConnected = true
                lidarrStatus = info?.let { "Connected to $it" } ?: "Connected"
            } catch (e: Exception) {
                lidarrStatus = "Could not connect: ${e.message}"; lidarrConnected = false
            } finally {
                lidarrConnecting = false; notifyChange()
            }
        }
    }

    private fun checkSlskd() {
        val url = prefs.slskdUrl; val key = prefs.slskdApiKey
        if (url.isBlank() || key.isBlank()) return
        scope.launch {
            try {
                val (ok, info) = slskd.testConnection(url, key)
                slskdConnected = ok
                if (ok) { slskdStatus = info?.let { "Connected (slskd $it)" } ?: "Connected"; notifyChange() }
            } catch (_: Exception) { /* offline or unreachable -- keep showing what's already there */ }
        }
    }

    private fun checkFileMover() {
        val url = prefs.fileMoverUrl; val key = prefs.fileMoverApiKey
        if (url.isBlank() || key.isBlank()) return
        scope.launch {
            try {
                val (ok, _) = fileMover.testConnection(url, key)
                fileMoverConnected = ok
                if (ok) { fileMoverStatus = "Connected"; notifyChange() }
            } catch (_: Exception) { /* offline or unreachable -- keep showing what's already there */ }
        }
    }

    /** Soulseek is optional (Lidarr alone is a complete, working fallback), so this saves a blank
     * downloadPath as "not configured" rather than erroring. */
    fun connectSlskd(url: String, apiKey: String, downloadPath: String) {
        if (slskdConnecting) return
        slskdConnecting = true; slskdStatus = null; notifyChange()
        scope.launch {
            try {
                val (ok, info) = slskd.testConnection(url, apiKey)
                if (!ok) { slskdStatus = "Could not connect: $info"; slskdConnected = false; return@launch }
                prefs.slskdUrl = url; prefs.slskdApiKey = apiKey
                if (downloadPath.isNotBlank()) prefs.slskdDownloadPath = downloadPath
                onServicesChanged?.invoke()
                slskdConnected = true
                slskdStatus = info?.let { "Connected (slskd $it)" } ?: "Connected"
            } catch (e: Exception) {
                slskdStatus = "Could not connect: ${e.message}"; slskdConnected = false
            } finally {
                slskdConnecting = false; notifyChange()
            }
        }
    }

    /** Fallback for filing a Soulseek download when NAS/SMB isn't reachable (e.g. away from home) --
     * optional, same "leave it blank" pattern as the other integrations. */
    fun connectFileMover(url: String, apiKey: String) {
        if (fileMoverConnecting) return
        fileMoverConnecting = true; fileMoverStatus = null; notifyChange()
        scope.launch {
            try {
                val (ok, info) = fileMover.testConnection(url, apiKey)
                if (!ok) { fileMoverStatus = "Could not connect: $info"; fileMoverConnected = false; return@launch }
                prefs.fileMoverUrl = url; prefs.fileMoverApiKey = apiKey
                onServicesChanged?.invoke()
                fileMoverConnected = true
                fileMoverStatus = "Connected"
            } catch (e: Exception) {
                fileMoverStatus = "Could not connect: ${e.message}"; fileMoverConnected = false
            } finally {
                fileMoverConnecting = false; notifyChange()
            }
        }
    }

    private fun applyNasMerge() { rebuild(); saveRemote() }

    /** Folds [extraSource] into [tracks], dropping anything that's a title+artist match for a track
     * already showing -- whichever source got merged first (local/sync, then Jellyfin, then Plex,
     * then NAS, per the call order in [runScan]/[useLocal]) wins the dedup, same cross-source-only
     * rule ipodsync's ListenLibrary.Merge uses. */
    /** Adds a track this app just downloaded and filed itself straight into the merged library --
     * instant, no waiting on Jellyfin's own scan/API at all. Reuses the same title+artist dedup as
     * every other merge source, so once Jellyfin or NAS eventually also notices the same file, it's
     * recognized as already-present rather than duplicated. */
    fun addDownloadedTrack(t: Track) { addDownloadedTracks(listOf(t)) }
    /** Kept in remote.json too, so a fresh download is still there after a restart even if Jellyfin hasn't scanned it yet. */
    fun addDownloadedTracks(ts: List<Track>) { if (ts.isEmpty()) return; downloaded = downloaded.filter { d -> ts.none { it.path == d.path } } + ts; rebuild(); saveRemote() }
    @Volatile private var downloaded: List<Track> = emptyList()
    @Volatile private var syncTracks: List<Track> = emptyList()

    /**
     * The shown library, rebuilt from scratch: this device's files (or the iPod in Sync mode), then Jellyfin, Plex, the
     * NAS and fresh downloads, in that order. Rebuilding (instead of adding to whatever is there) means the result never
     * depends on which fetch finished first -- a local scan finishing used to wipe a Jellyfin merge that had landed before
     * it, so Jellyfin songs came and went until the next fetch.
     */
    @Synchronized private fun rebuild() {
        // built aside and swapped in once: assigning the base list first let a screen read an empty library mid-rebuild
        var acc = if (source == Source.SYNC) syncTracks else localTracks
        // a download is also a NAS file the moment it lands: the download (playable anywhere) hides that NAS row, and
        // Jellyfin's copy, once scanned, hides the download (same file, see fileKey)
        val dlFiles = downloaded.mapNotNullTo(HashSet()) { it.fileKey }
        // NAS rows are checked against every Jellyfin file (nasOnlyTracks), not just the Jellyfin rows that survived its own
        // de-dup: a NAS FLAC whose Jellyfin twin lost to a stray .m4a copy of the same song used to show up as a NAS extra
        for (s in listOf(jellyfinTracks, plexTracks, nasOnlyTracks().filterNot { it.fileKey in dlFiles }, downloaded)) acc = merged(acc, s)
        // the same songs as on screen (every start puts the library together three times, a sync once more): not sorted again, not saved again, and no page
        // works its rows out again for it. Told all the same: what was connected or fetched may have changed (4i2, 25 Dec)
        val d = derived
        if (d.src === tracks && d.fixVer == LibraryFixes.version && d.lists == m3uPlaylists && LibraryOpen.same(tracks, acc)) { notifyChange(); return }
        show(acc); notifyChange(); saveMergedSoon()
    }

    /** [base] plus the songs of [extraSource] it doesn't already have. */
    private fun merged(base: List<Track>, extraSource: List<Track>): List<Track> {
        if (extraSource.isEmpty()) return base
        var acc = base
        // Jellyfin and the NAS share are usually the same files (Jellyfin scans that share): the Jellyfin copy wins,
        // since it streams from anywhere while SMB only works at home -- drop NAS rows it duplicates before merging.
        if (extraSource.first().source == TrackSource.JELLYFIN) {
            val jf = extraSource.mapNotNullTo(HashSet()) { it.fileKey } to SongIndex(extraSource)
            acc = acc.filterNot { it.source == TrackSource.NAS && (it.fileKey in jf.first || jf.second.has(it)) }
        }
        val seen = SongIndex(acc)
        val seenFiles = acc.mapNotNullTo(HashSet()) { it.fileKey }
        // distinctBy first: two copies of one song inside the same batch (a NAS folder holding both a Soulseek file and a
        // Lidarr import) would otherwise both survive, since neither was "seen" when the other was checked.
        // The same song on two albums stays on both (an album page must not lose tracks); a copy of the same song on
        // the same album, however each source spells the credits and edition, collapses.
        val extra = extraSource.distinctBy { mergeKey(it) }.filter { !seen.has(it) && (it.fileKey == null || it.fileKey !in seenFiles) }
        return if (extra.isEmpty()) acc else acc + extra
    }

    /** Same song across sources, tolerant of how each one spells the credits (see [matchKey]). */
    private fun dedupKey(t: Track) = t.matchKey

    /** [matchKey] plus the album with editions and punctuation dropped ("Recovery [Deluxe Edition]" = "Recovery"). */
    private fun mergeKey(t: Track) = t.mergeKeyC
    private fun albumNorm(t: Track) = t.albumNormC

    /** Songs already present: the same song on the same album; a copy with no album tag counts as present when the song
     * is there on any album (a tagged album copy is never hidden by a loose untagged one, or album pages would lose it). */
    private inner class SongIndex(ts: List<Track>) {
        private val exact = HashSet<String>(); private val any = HashSet<String>()
        init { for (t in ts) { exact += mergeKey(t); any += t.matchKey } }
        fun has(t: Track) = mergeKey(t) in exact || (albumNorm(t).isEmpty() && t.matchKey in any)
    }

    private suspend fun runScan() {
        val existing = localTracks.associateBy { it.path }
        val res = scanner.scan(existing) { n, partial ->
            scanCount = n
            if (localTracks.isEmpty()) {
                localTracks = partial
                if (source == Source.LOCAL) rebuild()
            }
            notifyChange()
        }
        localTracks = res.tracks; localM3u = res.playlists
        if (source == Source.LOCAL) { m3uPlaylists = localM3u; rebuild() }
        art.forgetMisses()
        // (nothing new on the phone's own storage: the file says so already, 4i2)
        if (onFile != localTracks to localM3u) save()
        onFile = localTracks to localM3u
    }
    /** What library.json is known to hold; null when it was not read or written yet. */
    private var onFile: Pair<List<Track>, Map<String, List<String>>>? = null

    private fun load() {
        try {
            if (!cacheFile.exists()) return
            val root = JSONObject(cacheFile.readText())
            localTracks = root.getJSONArray("t").let { a -> List(a.length()) { fromJson(a.getJSONObject(it)) } }
            val pl = root.optJSONObject("p")
            localM3u = pl?.keys()?.asSequence()?.associateWith { k ->
                pl.getJSONArray(k).let { a -> List(a.length()) { a.getString(it) } }
            } ?: emptyMap()
            if (source == Source.LOCAL) m3uPlaylists = localM3u
            onFile = localTracks to localM3u
        } catch (_: Exception) { localTracks = emptyList() }
    }

    private val remoteFile = File(cacheFile.parentFile, "remote.json")

    /** Last fetched Jellyfin/Plex/NAS lists, so they show the moment the app opens instead of after a network round trip. */
    private suspend fun loadRemote() {
        try {
            if (!remoteFile.exists()) return
            // streamed straight into tracks: building a JSONObject tree for several MB of tracks took seconds on a phone
            val parsed = HashMap<String, List<Track>>()
            var cleanedWith = 0   // the title-cleaning rules the saved Jellyfin list was already cleaned with (see TrackTitles.RULES)
            com.ipodemu.Boot.mark("loadRemote: parse start")
            android.util.JsonReader(remoteFile.bufferedReader(Charsets.UTF_8, 1 shl 16)).use { r ->
                r.beginObject()
                while (r.hasNext()) {
                    val k = r.nextName()
                    if (k == "cv") cleanedWith = r.nextInt()
                    else if (k in REMOTE_KEYS) { val out = ArrayList<Track>(); r.beginArray(); while (r.hasNext()) out += readTrack(r); r.endArray(); parsed[k] = out } else r.skipValue()
                }
                r.endObject()
            }
            fun list(k: String) = parsed[k] ?: emptyList()
            com.ipodemu.Boot.mark("loadRemote: parsed")
            // the list was saved after cleaning: cleaning it again gives the same titles (about half a second of CPU for 10,000 songs), so only a list saved with older rules is cleaned
            if (jellyfinTracks.isEmpty()) jellyfinTracks = if (cleanedWith == TrackTitles.RULES) list("jf") else com.ipodemu.Boot.span("loadRemote: cleanAll") { TrackTitles.cleanAll(list("jf")) }
            // the covers are vetted AFTER the saved list is read: before, this ran on the still-empty list, so every start-up showed the unvetted covers until a
            // full sync (owner's phone, 2 Nov: Careless Whisper kept Sia's cover; the log showed Now Playing asking for the folder album's picture)
            val shown = tracks.associateBy { it.path }   // (the saved library is on screen already: the same songs, so the same objects)
            if (jellyfinTracks.isNotEmpty()) jellyfinTracks = com.ipodemu.Boot.span("loadRemote: vet covers") { LibraryOpen.reuse(CoverVetting.vet(jellyfinTracks), shown) }
            // a list from before the stamp (or from older rules) is saved again once, stamped, so the next launch skips the cleaning
            if (cleanedWith != TrackTitles.RULES && jellyfinTracks.isNotEmpty()) remoteSaveJob = scope.launch { kotlinx.coroutines.delay(8_000); saveRemote() }
            com.ipodemu.Boot.span("loadRemote: facts") { AudioFacts.loadJellyfin(jfFactsFile) }
            com.ipodemu.Boot.span("loadRemote: restoreJfState") { restoreJfState() }
            if (plexTracks.isEmpty()) plexTracks = LibraryOpen.reuse(list("px"), shown)
            if (nasTracks.isEmpty()) nasTracks = LibraryOpen.reuse(list("nas"), shown)
            val week2 = System.currentTimeMillis() - 14L * 86_400_000
            if (downloaded.isEmpty()) downloaded = list("dl").filter { it.mtime > week2 }
        } catch (_: Exception) {}
    }

    @Synchronized private fun saveRemote() {
        try {
            // streamed to the file: one JSON tree of every song (tens of thousands) ran the heap out of memory
            val tmp = File(remoteFile.path + ".tmp")
            android.util.JsonWriter(tmp.bufferedWriter(Charsets.UTF_8, 1 shl 16)).use { w ->
                w.beginObject().name("cv").value(TrackTitles.RULES.toLong())
                for ((k, ts) in listOf("jf" to jellyfinTracks, "px" to plexTracks, "nas" to nasTracks, "dl" to downloaded)) {
                    w.name(k).beginArray(); for (t in ts) writeTrack(w, t); w.endArray()
                }
                w.endObject()
            }
            tmp.renameTo(remoteFile)
        } catch (_: Exception) {}
    }

    private fun writeTrack(w: android.util.JsonWriter, t: Track) = TrackJson.write(w, t)

    private fun notifyChange() { main.post { onChange?.invoke(); for (o in observers) o() } }
    /** The phone fit check (3g6, a unit test): a made-up Jellyfin library, shown as a finished sync would show it. Never called by the app. */
    internal fun fitShow(list: List<Track>) { if (list.isEmpty()) loaded = true; jellyfinTracks = list; jellyfinConnected = true; rebuild(); notifyChange() }

    private fun save() {
        val root = JSONObject()
        root.put("t", JSONArray().also { a -> localTracks.forEach { a.put(toJson(it)) } })
        root.put("p", JSONObject().also { o -> localM3u.forEach { (k, v) -> o.put(k, JSONArray(v)) } })
        cacheFile.writeText(root.toString())
    }

    private fun toJson(t: Track) = JSONObject().put("p", t.path).put("ti", t.title).put("ar", t.artist)
        .put("al", t.album).put("aa", t.albumArtist).put("g", t.genre).put("tn", t.trackNo).put("dn", t.discNo)
        .put("d", t.durationMs).put("y", t.year).put("m", t.isMusic).put("k", t.artKey ?: "")
        .put("mt", t.mtime).put("s", t.size).put("src", t.source.name).put("fp", t.filePath).put("ot", t.origTitle).put("ph", t.pictureHash)

    private fun fromJson(o: JSONObject) = Track(
        o.getString("p"), fixMojibake(o.getString("ti")), fixMojibake(o.getString("ar")), fixMojibake(o.getString("al")), fixMojibake(o.getString("aa")),
        o.getString("g"), o.getInt("tn"), o.getInt("dn"), o.getLong("d"), o.getInt("y"), o.getBoolean("m"),
        o.getString("k").ifEmpty { null }, o.getLong("mt"), o.getLong("s"),
        source = o.optString("src").let { s -> TrackSource.entries.firstOrNull { it.name == s } } ?: TrackSource.LOCAL,
        filePath = o.optString("fp"), origTitle = o.optString("ot"), pictureHash = o.optString("ph"),
    )

    private val mergedFile = File(cacheFile.parentFile, "merged.json")
    private var mergedSave: Job? = null

    /** The blended library as it was last shown, so a cold start has songs on screen straight away; the full rebuild from the
     * per-source lists (and the network refresh) follows in the background and replaces it. */
    private fun showSavedLibrary() {
        try {
            if (source != Source.LOCAL || tracks.isNotEmpty() || !mergedFile.exists()) return
            val out = ArrayList<Track>()
            android.util.JsonReader(mergedFile.bufferedReader(Charsets.UTF_8, 1 shl 16)).use { r -> r.beginArray(); while (r.hasNext()) out += readTrack(r); r.endArray() }
            if (out.isEmpty()) return
            show(out); notifyChange()
        } catch (_: Exception) {}
    }

    private fun saveMergedSoon() {
        mergedSave?.cancel()
        mergedSave = scope.launch {
            kotlinx.coroutines.delay(4000)
            val all = tracks
            if (all.isEmpty() || source != Source.LOCAL) return@launch
            try {
                val tmp = File(mergedFile.path + ".tmp")
                android.util.JsonWriter(tmp.bufferedWriter(Charsets.UTF_8, 1 shl 16)).use { w ->
                    w.beginArray()
                    for (t in all) writeTrack(w, t)
                    w.endArray()
                }
                tmp.renameTo(mergedFile)
            } catch (_: Exception) {}
        }
    }

    private fun readTrack(r: android.util.JsonReader): Track = TrackJson.read(r)

    companion object {
        /** Covers FLACie Web holds for us: looked-up ones ("it") and a downloaded song's own from the web ("ex", which the phone never asked for: a blank note, 15 Dec). */
        fun fromWeb(key: String) = key.startsWith("it") || key.startsWith("ex")
        private val REMOTE_KEYS = setOf("jf", "px", "nas", "dl")
        private val QUALITY_TAG = Regex("\\s*[(\\[]\\s*(flac|mp3|wav|m4a|aac|ogg|opus|alac|lossless)\\s*[)\\]]\\s*$", RegexOption.IGNORE_CASE)
    }
}
