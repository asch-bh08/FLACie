package com.ipodemu

import android.app.Application
import android.content.Context
import com.ipodemu.library.ArtCache
import com.ipodemu.library.Library
import com.ipodemu.playback.PlayerController
import java.io.File
import kotlinx.coroutines.launch

open class App : Application() {
    lateinit var prefs: Prefs; private set
    lateinit var art: ArtCache; private set
    lateinit var library: Library; private set
    lateinit var player: PlayerController; private set
    lateinit var ui: UiState; private set
    /** Every Shuffle button: flips it. No message: the lit icon says it, as in other players (owner, 26 Nov). */
    fun shuffleTap() { if (stationOrder) ui.say("The station picks the order") else player.pressShuffle() }
    /** A station plays, FLACie's own or DAB: it picks the order, so Shuffle and Repeat are faint and a tap says why (4l0). */
    val stationOrder: Boolean get() = stations.on || player.current?.let { com.ipodemu.library.LiveRadio.isLive(it) } == true
    /** Home's shelves as the last run left them (see HomeSnapshot): what the first frame draws before the library has loaded. */
    @Volatile var homeSnapshot: com.ipodemu.library.HomeSnapshot.Data? = null; private set
    lateinit var userData: com.ipodemu.library.UserData; private set
    /** Who made the playlists others share with you (4k5). */
    lateinit var listMakers: com.ipodemu.library.ListMakers; private set
    lateinit var offline: com.ipodemu.library.offline.OfflineManager; private set
    lateinit var mb: com.ipodemu.library.mb.MbService; private set
    lateinit var account: com.ipodemu.library.AccountSync; private set
    lateinit var connect: com.ipodemu.library.JellyfinConnect; private set
    lateinit var jam: com.ipodemu.library.Jam; private set
    lateinit var stations: com.ipodemu.library.StationPlayer; private set
    /** Invites coming in (2c6), see InviteLine. */
    lateinit var invites: com.ipodemu.ui.InviteLine; private set
    lateinit var lyrics: com.ipodemu.library.LyricsProvider; private set
    lateinit var autoplay: com.ipodemu.library.Autoplay; private set
    lateinit var plays: com.ipodemu.library.PlaysReporter; private set
    /** What was heard, liked and thumbed down, waiting to reach the account's listening log (the server's recommendations learn from it). */
    // one per account, read on first use off the main thread (a phone offline for weeks has a big file)
    @Volatile private var listenQ: com.ipodemu.library.ListenQueue? = null
    private fun listens(owner: String): com.ipodemu.library.ListenQueue = synchronized(this) {
        listenQ?.takeIf { listenOwner == owner } ?: com.ipodemu.library.ListenQueue(filesDir, owner).also { listenQ = it; listenOwner = owner }
    }
    private var listenOwner = ""

    /** Sign-out or a different account: the waiting events are dropped and any send in progress stops, so none go out under the new sign-in. */
    fun forgetListens() {
        listenJob?.cancel()
        // only the open queue is let go: each account's unsent listens stay in its own file and go up when it signs in again, so signing out
        // never loses listening history (owner, 12 Dec, queue 0y: "…")
        listenWriter.launch { synchronized(this@App) { listenQ = null; listenOwner = "" } }
    }
    private val bg = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.SupervisorJob() + kotlinx.coroutines.Dispatchers.IO)

    /** FLACie speaks English whatever the phone does, so its numbers do too, as on the website: on a phone set to Arabic "3:05" came in other digits, with a comma for the
     *  dot "1.00 kHz" read "1, kHz" (4s8). Names of days and months still follow the phone. Android sets both again when the phone's language changes. */
    private fun sameNumbers() = java.util.Locale.setDefault(java.util.Locale.Category.FORMAT, java.util.Locale.US)
    override fun onConfigurationChanged(newConfig: android.content.res.Configuration) { super.onConfigurationChanged(newConfig); sameNumbers() }

    override fun onCreate() {
        super.onCreate()
        // the error page runs on its own, so it still shows when the app itself has just gone down
        if (com.ipodemu.ui.CrashActivity.isItsProcess()) return
        com.ipodemu.ui.CrashActivity.watch(this)
        sameNumbers()
        Boot.mark("Application.onCreate start")
        prefs = Prefs(this)
        // the saved files the first screen stands on, read side by side while this thread builds the library and the player (24 Dec, 4i2): each is asked for
        // below where it was read before, and waited for there, so nothing is ever shown without them
        val files = filesDir
        val dataAhead = Ahead("start-data") { com.ipodemu.library.UserData(files) }
        val queueAhead = Ahead("start-queue") { com.ipodemu.playback.QueueStore.read(File(files, "queue.json")) }
        val offlineAhead = Ahead("start-offline") { com.ipodemu.library.offline.OfflineManager.readIndex(files) }
        com.ipodemu.player.Looks.off = prefs.oldLooks.filter { com.ipodemu.player.Looks.known(it) }.toSet()
        // the old cover folder (covers changed in Jellyfin showed stale): covers are fetched again, into a new one; deleted off the main thread
        bg.launch { File(filesDir, "art").deleteRecursively() }
        art = ArtCache(File(filesDir, "art2"))
        // row thumbnails: a 44 dp row is 66 px at 240 dpi, so 80 px (1/4 of the 320 px file) is plenty and decodes in about half the time
        art.thumbSample = if (resources.displayMetrics.density <= 1.6f) 4 else 3
        // Jellyfin row covers are 240 px files: half size is sharp on ordinary screens, full size on dense ones
        art.jfThumbSample = if (resources.displayMetrics.density <= 2.0f) 2 else 1
        art.start()
        com.ipodemu.library.JellyfinNet.startLogging()
        library = Boot.span("Library()") { Library(this, art) }
        // the first screen's songs and covers come from this small file and the cover cache, not from the whole saved library
        // (once the library has told the cover cache where covers come from; its covers start coming off the disk while the player is made)
        // (the covers a person chose are known first, or the one they replaced is what is kept in memory; MbService puts its own in place of this below)
        art.pins = com.ipodemu.library.mb.CoverPins(File(files, "art-pins"))
        val homeAhead = Ahead("start-home") { com.ipodemu.library.HomeSnapshot.read(File(files, "home.json"))?.also { art.warm(com.ipodemu.library.HomeSnapshot.coverKeys(it)) } }
        player = Boot.span("PlayerController()") { PlayerController(this, prefs) }
        homeSnapshot = Boot.span("home snapshot read") { homeAhead.get() }
        ui = UiState(prefs)
        // the player asks the offline library which songs are on the phone while it rebuilds the queue: it must exist first
        offline = com.ipodemu.library.offline.OfflineManager(this, prefs) { offlineAhead.get() }
        // downloads give way while a streamed song is coming in, and a finished one plays from the phone wherever it waits in the queue
        offline.yieldTo = { player.streamNeedsLine }
        offline.onDone = { path ->
            android.os.Handler(android.os.Looper.getMainLooper()).post { player.downloadLanded(path) }
            // its Song info comes with it, for when there is no signal (owner, 16 Dec, 1p3)
            bg.launch { library.byPath()[path]?.let { com.ipodemu.library.SongTagsStore.get(this@App, it) } }
        }
        offline.onAllSaved = { words -> android.os.Handler(android.os.Looper.getMainLooper()).post { ui.say(words) } }
        mb = com.ipodemu.library.mb.MbService(this, prefs, art)
        Boot.span("restoreQueue") { player.restoreQueue(queueAhead, session = false); player.restoreSleepTimer() }
        userData = Boot.span("playlists and history read") { dataAhead.get() }
        listMakers = com.ipodemu.library.ListMakers(File(filesDir, "list-makers.json"))
        userData.say = { text, undo -> ui.say(text, "Undo") { undo() } }
        // favourites kept offline follow the favourites list (a pause first, so a run of taps is one change)
        userData.onFavoritesChanged = { offlineSyncSoon() }
        userData.onRated = { t, stars -> rateOnJellyfin(t, stars) }
        prefs.favouritesOfflineOnce()
        bg.launch { kotlinx.coroutines.delay(30_000); offlineSyncSoon() }
        // one-off: on-device playlists that never reached the account stay out of Playlists; new ones always show
        if (!prefs.playlistsMigrated) { prefs.hiddenPlaylists = userData.playlists.filter { it.jfId == null && it.paths.isNotEmpty() }.mapTo(HashSet()) { it.id }; prefs.playlistsMigrated = true }
        // installs from before the login screen go straight in, as whatever they were already using
        if (prefs.loginMode.isEmpty()) prefs.loginMode = when {
            prefs.accountToken.isNotBlank() || prefs.jellyfinUrl.isNotBlank() || prefs.plexUrl.isNotBlank() -> "account"
            prefs.nasHost.isNotBlank() -> "account"
            else -> ""
        }
        ui.setLogin(prefs.loginMode)
        lyrics = com.ipodemu.library.LyricsProvider(this)
        // fetch lyrics as each song starts, so they are ready (and cached) before Now Playing asks. A private session keeps songs out of Recently played too (3v2, 22 Dec)
        player.onTrackStarted = { t -> userData.meta.putIfAbsent(t.path, t.title to t.artist); if (!com.ipodemu.playback.PrivateSession.on(prefs.privateUntil)) userData.recordPlay(t.path); warmAroundCurrent(); bg.launch { lyrics.get(t) }; plays.started(t, bg); ui.permissions?.playbackStarted() }
        // the seek bar's exact shape, measured from the sound as each song is heard (screen on or off)
        bg.launch { try { com.ipodemu.player.WaveAnalyzer.hear(this@App) } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) { } }
        account = com.ipodemu.library.AccountSync(this)
        connect = com.ipodemu.library.JellyfinConnect(this)
        connect.attach(); connect.refresh()
        // Jellyfin's live socket tells the library about changes (a delta pass instead of polling); with the socket down the library looks every 15 minutes
        library.socketUp = { connect.connected }
        connect.listeners.add { type, data -> library.onServerMessage(type, data) }
        jam = com.ipodemu.library.Jam(this)
        stations = com.ipodemu.library.StationPlayer(this)
        invites = com.ipodemu.ui.InviteLine(this); invites.start()
        userData.onChanged = { account.schedulePush(); offlineSyncSoon() }
        library.onServicesChanged = { account.schedulePush() }
        library.onHearts = { account.heardHearts(it) }
        autoplay = com.ipodemu.library.Autoplay(this)
        plays = com.ipodemu.library.PlaysReporter(prefs, player, bg)
        com.ipodemu.library.WhereReporter(this, bg)   // Devices, "Where you were": where this phone is, for the server's day of states (owner, 25 Nov)
        player.onQueueLow = { autoplay.queueLow() }
        // home-screen widgets (owner, 6 Dec: "widgets"): they follow the song, play/pause and Up next; the updater ignores the player's other events
        player.observe { com.ipodemu.ui.widget.WidgetUpdater.playerChanged(this) }
        // another copy of a song the server lost: never the lost one itself (the phone's library can still list it: Moves Like Jagger, 2 Nov), else any song of that title
        offline.relocate = { e ->
            fun other(t: com.ipodemu.library.Track?) = t?.takeIf { com.ipodemu.library.offline.OfflineMath.keyOf(it.path) != e.key && it.path.startsWith("http") }
            other(library.findSong(e.title, e.artist)) ?: other(library.findLoose(e.title, e.artist))
                ?: library.songs().firstOrNull { it.title.equals(e.title, ignoreCase = true) && other(it) != null }
        }
        player.onPlayEnded = { t, heard -> if (t.isMusic && !com.ipodemu.playback.PrivateSession.on(prefs.privateUntil)) userData.recordHeard(com.ipodemu.library.matchKey(t.title, t.artist), heard, t.durationMs / 1000.0); listened(com.ipodemu.library.ListenKind.PLAY, t, heard) }
        userData.onListen = { kind, path, playlist -> library.resolve(path, userData.meta[path])?.let { listened(kind, it, context = playlist) } }
        listenWriter.launch { sendListensSoon() }
        // playback problems go to FLACie Web once a minute when there are any (kept while there is no signal)
        listenWriter.launch {
            val web = com.ipodemu.library.FlacieWebClient(prefs)
            while (true) {
                kotlinx.coroutines.delay(60_000)
                if (prefs.flacieWebUrl.isBlank()) continue
                while (true) { val (body, events) = com.ipodemu.playback.Diag.take() ?: break; try { web.diag(body) } catch (_: Exception) { com.ipodemu.playback.Diag.giveBack(events); break } }
            }
        }
        library.onDownloaded = { userData.recordDownload(it); autoplay.downloaded(it) }
        // downloads finished within the last hour (before a restart) keep their "Recently downloaded" tag
        library.tags.seed(userData.downloads.map { Triple(it.title, it.artist, it.time) }, System.currentTimeMillis())
        // pick up changes made on other devices (playlists, newly added services) every launch
        account.sync(background = true)
        // never later than this: opened by the widget, a tile or a car there is no first frame to wait for
        android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({ firstFrameDrawn() }, 2500)
        Boot.mark("Application.onCreate end")
    }

    /** In the background and next in line to be closed: a smaller app is closed later, and one that is still there opens at once (24 Dec, 4i2). */
    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        if (level >= android.content.ComponentCallbacks2.TRIM_MEMORY_BACKGROUND && ::art.isInitialized) art.trimMemory()
    }

    private var settled = false
    /**
     * The first frame is on screen (MainActivity), or none is coming: what it had to wait for and does not show. The media session of last time's queue: making
     * it stood before the first frame, and the service loads the whole library as it starts, which MainActivity holds back until that frame for a reason
     * (24 Dec, 4i2). Playing something, a media button or a car starts the service at once, as before.
     */
    fun firstFrameDrawn() { if (settled) return; settled = true; Boot.mark("first frame drawn: the media session"); player.startSession() }

    /** A rating is also written to Jellyfin as the item's own rating (0 to 10); the newer endpoint first, the older one when the server does not have it. Best effort. */
    private fun rateOnJellyfin(t: com.ipodemu.library.Track, stars: Int) {
        val id = Regex("/Audio/([0-9a-fA-F]{32})/").find(t.path)?.groupValues?.get(1) ?: return
        val server = prefs.accountServer.ifBlank { prefs.jellyfinUrl }.trimEnd('/'); val token = prefs.accountToken.ifBlank { prefs.jellyfinApiKey }
        val userId = prefs.accountUserId
        if (server.isBlank() || token.isBlank() || userId.isBlank()) return
        bg.launch {
            val body = org.json.JSONObject().put("Rating", com.ipodemu.library.RatingStore.toJellyfin(stars)).toString().toByteArray()
            for (path in com.ipodemu.library.RatingStore.jellyfinPaths(userId, id)) {
                try {
                    val r = com.ipodemu.library.JellyfinNet.send("POST", server + path, mapOf("Authorization" to com.ipodemu.library.JellyfinAuth.header(token)), body, "application/json", com.ipodemu.library.Priority.BACKGROUND, "rating")
                    if (r.ok) return@launch
                } catch (_: Exception) { }
            }
        }
    }

    /** Where the queue came from, for the listening log and the saved queue: its playlist, else where it was started, else its name. */
    fun queueFrom(): String? = player.contextName?.let { n -> userData.playlists.firstOrNull { it.name == n }?.let { it.jfId ?: it.id } } ?: player.listenFrom
        // Favourites, an album, a queue from the car: two thirds of the car's plays said nothing, so Autoplay learnt nothing from them (16 Dec)
        ?: player.contextName?.takeIf { it.isNotBlank() }?.let { "list:$it" }

    /**
     * Keeps one listening event and sends what is waiting. A Play's context is the playlist it came from, "autoplay" for Autoplay's songs, else
     * where the queue was started ("search", "home"). Nothing here can stop or slow playback: a failure only leaves the event in the file for later.
     */
    fun listened(kind: Int, t: com.ipodemu.library.Track, heard: Double = 0.0, context: String? = null) {
        if (!t.isMusic) return
        if (com.ipodemu.playback.PrivateSession.keepsOut(kind) && com.ipodemu.playback.PrivateSession.on(prefs.privateUntil)) return
        try {
            val ctx = context ?: if (kind != com.ipodemu.library.ListenKind.PLAY) null else if (autoplay.isAutoplay(t) || player.addedByAutoplay(t.path)) "autoplay" else queueFrom()
            val e = com.ipodemu.library.ListenEventJson.of(kind, t, heard, ctx, surface = if (player.carControllers > 0) "car" else "phone")
            val owner = prefs.accountUserId
            if (owner.isBlank()) return
            // the file is written off the main thread, one event at a time so they stay in order
            listenWriter.launch { try { listens(owner).add(e) } catch (x: Exception) { android.util.Log.w("FLACie", "listen event not kept: ${x.message}") }; sendListensSoon() }
        } catch (e: Exception) { android.util.Log.w("FLACie", "listen event not kept: ${e.message}") }
    }
    @OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
    private val listenWriter = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.SupervisorJob() + kotlinx.coroutines.Dispatchers.IO.limitedParallelism(1))

    @Volatile private var listenJob: kotlinx.coroutines.Job? = null
    /** Sends the waiting events, trying again until the server takes them (a phone offline for days sends them all once it is back). */
    fun sendListensSoon() {
        if (listenJob?.isActive == true) return
        val web = com.ipodemu.library.FlacieWebClient(prefs)
        val owner = prefs.accountUserId
        if (!web.available || owner.isBlank()) return
        val q = listens(owner)
        if (q.pending().isEmpty()) return
        listenJob = bg.launch {
            // the client reads the sign-in as it sends: if the account changed meanwhile, this account's events wait for its next sign-in
            try { com.ipodemu.library.SyncRetry.attempt(listOf(10_000L, 60_000L, 300_000L), thenEvery = 900_000L) { q.flush { if (prefs.accountUserId != owner) throw kotlinx.coroutines.CancellationException("account changed"); web.listen(com.ipodemu.library.ListenQueue.body(it)) } } }
            catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) { }
        }
    }

    /** The favourites as songs of this library (the newest hearted first, so with a limit those come down first). */
    fun favouriteTracks(): List<com.ipodemu.library.Track> = userData.favouritesNewestFirst().mapNotNull { library.resolve(it, userData.meta[it]) }

    private var offlineSyncJob: kotlinx.coroutines.Job? = null
    /** Brings the offline favourites and the playlists kept offline in line with the lists they follow (each only when it is switched on). */
    fun offlineSyncSoon() {
        val kept = offline.keptPlaylists
        if (!prefs.offlineAutoFavorites && kept.isEmpty()) return
        offlineSyncJob?.cancel()
        offlineSyncJob = bg.launch {
            kotlinx.coroutines.delay(2_000)
            val favs = favouriteTracks()
            offline.syncFavorites(favs)
            if (kept.isNotEmpty() && library.loaded) {   // before the library has loaded, no song resolves: that must not look like emptied playlists
                val lists = kept.map { id ->
                    if (id.startsWith("folder:")) library.playlists().firstOrNull { it.name == id.removePrefix("folder:") }?.tracks.orEmpty()
                    else userData.visiblePaths(id).mapNotNull { library.resolve(it, userData.meta[it]) }
                }
                offline.syncPlaylists(lists, if (prefs.offlineAutoFavorites) favs.mapTo(HashSet()) { com.ipodemu.library.offline.OfflineMath.keyOf(it.path) } else emptySet())
            }
        }
    }

    /** The covers of the songs about to play (and the one just before) are made ready, so skipping shows the cover at once. */
    private fun warmAroundCurrent() {
        val q = player.queue; val i = player.queueIndex
        val keys = q.map { it.artKey }; art.warmAround(com.ipodemu.library.WarmPlan.rows(keys, i), com.ipodemu.library.WarmPlan.large(keys, i))
    }

    /** Settings > Cache: covers, the saved song list and facts, and the audio kept for replay. */
    fun cacheBytes(): Long = library.cacheBytes(com.ipodemu.playback.StreamSupport.sizeBytes(this))

    /** Settings > Clear cache (see [Library.clearCache]). */
    fun clearCaches() { library.clearCache(); com.ipodemu.playback.StreamSupport.clear(this) }

    companion object {
        fun of(ctx: Context) = ctx.applicationContext as App
    }
}
