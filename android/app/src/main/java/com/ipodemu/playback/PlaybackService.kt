package com.ipodemu.playback

import android.app.PendingIntent
import android.content.Intent
import android.os.Bundle
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.CommandButton
import androidx.media3.session.DefaultMediaNotificationProvider
import androidx.media3.session.LibraryResult
import androidx.media3.session.MediaLibraryService
import androidx.media3.session.MediaSession
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionResult
import com.google.common.collect.ImmutableList
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import com.google.common.util.concurrent.SettableFuture
import com.ipodemu.App
import com.ipodemu.R
import com.ipodemu.ui.MainActivity
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * Makes the app a proper Android media player: a MediaSession (lock screen, quick-settings media card, Bluetooth and
 * headset buttons) plus a playback notification, kept alive as a foreground service while music plays. Tapping the notification reopens the iPod UI.
 * It is also a media LIBRARY: Android Auto, a head unit or a voice command can browse Recently played, Favourites, Playlists, Albums, Artists and Downloaded
 * ([BrowseTree], a few songs at a time) and play from there; covers reach them through [ArtProvider]. Custom buttons ride along: favourite (the heart follows the
 * song), shuffle, repeat and speed (taps cycle 1x, 1.25x ... 3x, 1x); while a car is connected the AI DJ's button takes Speed's place (on or off for this queue),
 * and a mic comes first to talk to the DJ from the car ([CarDjMic]).
 */
@UnstableApi
class PlaybackService : MediaLibraryService() {
    private var session: MediaLibrarySession? = null
    private var unobserve: (() -> Unit)? = null
    private var lastLayoutKey: String? = null
    /** Browsing reads the library: never on the main thread. */
    private val cars = CarLists()

    private val favCommand = SessionCommand(CMD_FAVORITE, Bundle.EMPTY)
    private val speedCommand = SessionCommand(CMD_SPEED, Bundle.EMPTY)
    private val shuffleCommand = SessionCommand(CMD_SHUFFLE, Bundle.EMPTY)
    private val repeatCommand = SessionCommand(CMD_REPEAT, Bundle.EMPTY)
    private val djCommand = SessionCommand(CMD_DJ, Bundle.EMPTY)
    private val talkCommand = SessionCommand(CMD_TALK, Bundle.EMPTY)
    private val radioCommand = SessionCommand(CMD_RADIO, Bundle.EMPTY)
    private val nextStationCommand = SessionCommand(CMD_NEXT_STATION, Bundle.EMPTY)
    private val saveStationCommand = SessionCommand(CMD_SAVE_STATION, Bundle.EMPTY)

    /** "Talk to the DJ" from the car: the phone's recogniser (made on the main thread, where this all runs), the player, and the DJ's voice. */
    private val carMic: CarDjMic by lazy {
        val app = App.of(this)
        var rec: android.speech.SpeechRecognizer? = null
        var giveUp: Runnable? = null
        val timing = MicTiming()
        var partial: String? = null   // the words so far, for a turn that ends without any
        var hearing: ((String?) -> Unit)? = null
        fun drop() { giveUp?.let { main.removeCallbacks(it) }; giveUp = null; rec?.let { try { it.stopListening(); it.destroy() } catch (_: Exception) { }; com.ipodemu.player.MicSpeech.recycle(this) }; rec = null }
        CarDjMic(
            ears = object : CarDjMic.Ears {
                override fun listen(waitMs: Long, onHeard: (String?) -> Unit): Boolean {
                    drop()
                    timing.press()
                    val r = com.ipodemu.player.MicSpeech.create(this@PlaybackService) ?: return false
                    rec = r; partial = null; hearing = onHeard
                    r.setRecognitionListener(object : android.speech.RecognitionListener {
                        override fun onResults(results: Bundle?) { drop(); onHeard(MicTurn.words(results?.getStringArrayList(android.speech.SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull(), partial)) }
                        override fun onError(error: Int) {
                            android.util.Log.w("FLACie", "car mic: recogniser error $error")
                            // the on-device recogniser failed at once: the same turn again with the online one, not "sorry"
                            if (!com.ipodemu.player.MicSpeech.onDeviceBroken && com.ipodemu.player.MicSpeech.retryOnline(error)) { com.ipodemu.player.MicSpeech.useOnline(this@PlaybackService); drop(); listen(waitMs, onHeard); return }
                            drop(); onHeard(MicTurn.words(null, partial))
                        }
                        override fun onReadyForSpeech(params: Bundle?) { timing.listening(); com.ipodemu.player.MicSpeech.beep() }
                        override fun onBeginningOfSpeech() { giveUp?.let { main.removeCallbacks(it) }; giveUp = null }
                        override fun onRmsChanged(rmsdB: Float) {}
                        override fun onBufferReceived(buffer: ByteArray?) {}
                        override fun onEndOfSpeech() {}
                        override fun onPartialResults(partialResults: Bundle?) { partialResults?.getStringArrayList(android.speech.SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.takeIf { it.isNotBlank() }?.let { partial = it } }
                        override fun onEvent(eventType: Int, params: Bundle?) {}
                    })
                    r.startListening(com.ipodemu.player.MicSpeech.intent(this@PlaybackService))
                    timing.recogniserReady()
                    // nobody began speaking in the follow-up window: it lets go quietly (the conversation ends)
                    if (waitMs > 0) Runnable { if (rec === r) { drop(); onHeard(null) } }.also { giveUp = it; main.postDelayed(it, waitMs) }
                    return true
                }
                // the listening limit: stop now and hand over what was heard (onResults follows)
                override fun finish() {
                    val r = rec
                    try { r?.stopListening() } catch (_: Exception) { }
                    // the recogniser hands nothing over (a weak line): what it had written down is used, just before the turn gives up
                    if (r != null) main.postDelayed({ if (rec === r) MicTurn.words(null, partial)?.let { drop(); hearing?.invoke(it) } }, MicTurn.RESULT_GRACE_MS - 500)
                }
                override fun stop() = drop()
            },
            music = object : CarDjMic.Music {
                override val playing get() = app.player.isPlaying
                override fun pause() = app.player.pause()
                override fun resume() = app.player.resume()
            },
            ask = { text, done -> app.player.askDj(text) { done(it) } },
            djTalking = { app.player.djTalking },
            later = { ms, run -> main.postDelayed(run, ms) },
            say = { app.player.djSay(it) },
            micAllowed = { androidx.core.content.ContextCompat.checkSelfPermission(this, android.Manifest.permission.RECORD_AUDIO) == android.content.pm.PackageManager.PERMISSION_GRANTED },
            cancelAsk = { app.player.cancelAsk() },
            hold = { app.player.holdForMic(it) },
            // each stage on the car's screen, in the artist line (owner, 25 Nov: "…")
            show = { app.player.micLine = it },
        ).also { it.onChange = { refreshLayout(force = true) } }
    }

    /** Off the main thread, once the library is there (the car may just have started FLACie), on the threads for the list [id] ([CarLists.lane]). */
    private fun <T> async(id: String, block: () -> T): ListenableFuture<T> {
        val f = SettableFuture.create<T>()
        cars.lane(id, App.of(this).library.loaded).execute { try { f.set(block()) } catch (e: Throwable) { f.setException(e) } }
        return f
    }

    private fun nodeItem(n: BrowseNode): MediaItem {
        // a folder drawn as a cover (album, playlist, artist, even one with no picture yet) is only opened, not played straight off: Android Auto draws a grid of covers only for folders that
        // can't be played, and showed albums and playlists as plain lists before. Its songs still play (and queue the rest) from inside it; voice still plays it whole
        val md = MediaMetadata.Builder().setTitle(CarText.cut(n.title)).setIsBrowsable(n.browsable).setIsPlayable(n.playable && !(n.browsable && (n.grid || n.cover)))
            .setMediaType(if (n.browsable) MediaMetadata.MEDIA_TYPE_FOLDER_MIXED else MediaMetadata.MEDIA_TYPE_MUSIC)
        n.subtitle?.let(CarText::cut)?.let { md.setSubtitle(it); if (!n.browsable) md.setArtist(it) }
        (CarArt.uri(n.artKey) ?: n.icon?.let { android.net.Uri.parse("android.resource://$packageName/drawable/$it") })?.let { md.setArtworkUri(it) }
        // what the car draws: this folder's contents as big covers or a list, the heading a row sits under, and a tick on a song kept on the phone
        val extras = Bundle()
        if (n.browsable) { extras.putInt(STYLE_BROWSABLE, if (n.grid) STYLE_GRID else STYLE_LIST); extras.putInt(STYLE_PLAYABLE, if (n.playGrid) STYLE_GRID else STYLE_LIST) }
        n.group?.let { extras.putString(STYLE_GROUP, it) }
        if (n.cover) extras.putInt(STYLE_SINGLE, STYLE_GRID)
        if (n.offline) extras.putLong(DOWNLOAD_STATUS, 2L)
        CarActions.rowActions(n.id).takeIf { it.isNotEmpty() }?.let { extras.putStringArrayList(ROW_ACTIONS, ArrayList(it)) }
        md.setExtras(extras)
        return MediaItem.Builder().setMediaId(n.id).setMediaMetadata(md.build()).build()
    }

    /** For the whole tree: songs as a list with covers, folders as a list unless they say otherwise, and search on. */
    private fun rootParams(): LibraryParams = LibraryParams.Builder().setExtras(Bundle().apply {
        // without CONTENT_STYLE_SUPPORTED the car ignores every hint (albums and playlists came out as plain lists)
        // folders as covers by default (the car took no notice of the hint on the Albums and Playlists tabs themselves); Home asks for a list on its own item
        putBoolean(STYLE_SUPPORTED, true); putInt(STYLE_BROWSABLE, STYLE_GRID); putInt(STYLE_PLAYABLE, STYLE_LIST); putBoolean(SEARCH_SUPPORTED, true)
        putParcelableArrayList(ROOT_ACTIONS, ArrayList(listOf(CarActions.PLAY_NEXT to R.drawable.ic_car_queue_next, CarActions.ADD_TO_QUEUE to R.drawable.ic_car_queue_add).map { (id, icon) -> Bundle().apply {
            putString(ACTION_KEY + "ID", id); putString(ACTION_KEY + "LABEL", CarActions.rowActionName(id))
            putString(ACTION_KEY + "ICON_URI", "android.resource://$packageName/drawable/" + resources.getResourceEntryName(icon))
        } }))
    }).build()

    private val library = object : MediaLibrarySession.Callback {
        override fun onConnect(session: MediaSession, controller: MediaSession.ControllerInfo): MediaSession.ConnectionResult {
            val commands = MediaSession.ConnectionResult.DEFAULT_SESSION_AND_LIBRARY_COMMANDS.buildUpon().add(favCommand).add(speedCommand).add(shuffleCommand).add(repeatCommand).add(djCommand).add(talkCommand)
                .add(radioCommand).add(nextStationCommand).add(saveStationCommand)
                .add(SessionCommand(CarActions.PLAY_NEXT, Bundle.EMPTY)).add(SessionCommand(CarActions.ADD_TO_QUEUE, Bundle.EMPTY)).build()
            // Android Auto connected: the DJ's "Where" is now the car, and its button goes on the car's screen (see layout)
            if (isCar(session, controller)) main.post { countCars(); refreshLayout(force = true) }
            return MediaSession.ConnectionResult.AcceptedResultBuilder(session).setAvailableSessionCommands(commands).setCustomLayout(layout()).build()
        }

        override fun onDisconnected(session: MediaSession, controller: MediaSession.ControllerInfo) {
            if (isCar(session, controller)) main.post { countCars(); refreshLayout(force = true) }
        }

        override fun onCustomCommand(session: MediaSession, controller: MediaSession.ControllerInfo, customCommand: SessionCommand, args: Bundle): ListenableFuture<SessionResult> {
            val app = App.of(this@PlaybackService)
            if (customCommand.customAction == CarActions.PLAY_NEXT || customCommand.customAction == CarActions.ADD_TO_QUEUE)
                return rowAction(customCommand.customAction, args.getString(ACTION_KEY + "MEDIA_ITEM_ID") ?: customCommand.customExtras.getString(ACTION_KEY + "MEDIA_ITEM_ID").orEmpty())
            // the player's own thread is the main thread, where this runs
            // a button that can't do its job says so on the car's screen instead of doing nothing (owner, 25 Nov: "…")
            val ok = try {
                when (customCommand.customAction) {
                    CMD_FAVORITE -> app.player.current?.let { app.userData.toggleFavorite(it); app.player.carNote(CarActions.favouriteName(isFavorite(app))); true } ?: false.also { app.player.carNote(CarActions.nothingToLike) }
                    CMD_SPEED -> { app.player.setSpeed(SpeedPolicy.cycle(app.player.speed)); true }
                    CMD_SHUFFLE -> { app.player.pressShuffle(); app.player.carNote(CarActions.shuffleName(app.prefs.shuffle)); true }
                    CMD_REPEAT -> { app.prefs.repeat = RepeatCycle.next(app.prefs.repeat); app.player.applyModes(); app.player.carNote(CarActions.repeatName(app.prefs.repeat)); true }
                    CMD_DJ -> if (!app.player.djAvailable) false.also { app.player.carNote("The DJ needs FLACie Web: sign in on the phone") }
                        else { val on = app.player.flipDj(); app.player.carNote(CarActions.djName(on)); true }
                    CMD_TALK -> { carMic.press(); true }
                    // the song plays on and a mix of its artist follows it (owner, 13 Dec, queue 1d0)
                    CMD_RADIO -> app.player.current?.takeIf { !com.ipodemu.library.LiveRadio.isLive(it) }?.let { t ->
                        app.player.carNote("Starting radio from “${t.title}”…")
                        cars.radio.execute { CarRadio.startFrom(app, t) }; true
                    } ?: if (app.player.current?.let { com.ipodemu.library.LiveRadio.isLive(it) } == true) {
                        // on a live station the Radio button moves on to the next station, rather than a note the car barely shows (owner, 14 Dec: "…")
                        app.player.carNote("Next station…"); app.player.next(); true
                    } else false.also { app.player.carNote("Play a song first, then start radio from it") }
                    CMD_NEXT_STATION -> { app.player.next(); true }
                    CMD_SAVE_STATION -> app.player.current?.let(com.ipodemu.library.LiveRadio::stationOf)?.let { st ->
                        val on = CarRadio.toggleSaved(app, st); app.player.carNote(if (on) "${st.name} saved to Your stations" else "${st.name} taken off Your stations"); true
                    } ?: false.also { app.player.carNote("Couldn't tell which station this is") }
                    else -> false
                }
            } catch (e: Exception) {
                Diag.add("error", "car button ${customCommand.customAction.substringAfterLast('.')}: ${e.message ?: e.javaClass.simpleName}")
                app.player.carNote("Couldn't do that just now. Try again."); false
            }
            refreshLayout(force = true)
            return Futures.immediateFuture(SessionResult(if (ok) SessionResult.RESULT_SUCCESS else SessionResult.RESULT_ERROR_UNKNOWN))
        }

        override fun onGetLibraryRoot(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, params: LibraryParams?): ListenableFuture<LibraryResult<MediaItem>> =
            Futures.immediateFuture(LibraryResult.ofItem(nodeItem(BrowseNode(BrowseTree.ROOT, "FLACie", null, browsable = true, playable = false, artKey = null)), rootParams()))

        override fun onGetChildren(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, parentId: String, page: Int, pageSize: Int, params: LibraryParams?): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> =
            // the tabs themselves are always the same four: never behind anything
            if (parentId == BrowseTree.ROOT) Futures.immediateFuture(LibraryResult.ofItemList(ImmutableList.copyOf(BrowseTree.page(BrowseTree.root(), page, pageSize).map(::nodeItem)), params))
            else async(parentId) {
                val app = App.of(this@PlaybackService); val t0 = android.os.SystemClock.elapsedRealtime()
                // the car keeps its first answer (telling it to look again did not refresh an open playlist): wait for the library rather than answer "No items"
                CoverWait.until({ app.library.loaded }, 20_000)
                cars.opens(parentId)   // before it is made: a station list that came in meanwhile was told to nobody
                val all = cars.tree(parentId, AppBrowseSource(app))
                val nodes = BrowseTree.answer(parentId, all, page, pageSize)
                cars.gave(parentId, all)
                // the covers of this page are fetched in the background, so the next look finds them
                // (a station's logo from the web comes through ArtProvider's own fetch, not the library's covers)
                // (to the phone's storage only, which is where the car reads them: a hundred of them opened in memory pushed out the covers on the phone's screen)
                for (n in nodes) n.artKey?.takeIf { k -> !k.startsWith("http", ignoreCase = true) }?.let { app.art.prefetch(it) }
                val answer = LibraryResult.ofItemList(ImmutableList.copyOf(nodes.map(::nodeItem)), params)
                // how long the driver waited, so a slow list can be found (the log on the phone gets the ones over a second)
                val ms = android.os.SystemClock.elapsedRealtime() - t0
                android.util.Log.d("FLACieCar", "list $parentId page $page: ${nodes.size} of ${all.size} in $ms ms")
                if (ms > 1000) Diag.add("car", "list ${parentId.take(24)} took $ms ms (${all.size} rows)")
                answer
            }

        override fun onGetItem(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, mediaId: String): ListenableFuture<LibraryResult<MediaItem>> =
            async(mediaId) {
                val app = App.of(this@PlaybackService)
                CoverWait.until({ app.library.loaded }, 20_000)
                val node = BrowseTree.item(mediaId, AppBrowseSource(app))
                if (node == null) LibraryResult.ofError(LibraryResult.RESULT_ERROR_BAD_VALUE) else LibraryResult.ofItem(nodeItem(node), null)
            }

        /**
         * The car follows a list it opened, to be told when it changes. Left to itself Media3 asks [onGetItem] first and stops following when that isn't a
         * folder: only the four tabs were, so an album, a playlist, Liked songs or Recently played kept what it first showed, empty or old, for the whole drive
         * (3r9, 25 Dec).
         */
        override fun onSubscribe(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, parentId: String, params: LibraryParams?): ListenableFuture<LibraryResult<Void>> {
            if (!BrowseTree.isFolder(parentId)) return Futures.immediateFuture(LibraryResult.ofError(LibraryResult.RESULT_ERROR_BAD_VALUE))
            // a browser of Media3's own reads the list when it is told of it (the car's older kind reads it by itself)
            if (browser.controllerVersion != MediaSession.ControllerInfo.LEGACY_CONTROLLER_VERSION) session.notifyChildrenChanged(browser, parentId, Int.MAX_VALUE, params)
            return Futures.immediateFuture(LibraryResult.ofVoid())
        }

        // the car waits for "results ready" before it asks for them: without it the search spun for ever
        override fun onSearch(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, query: String, params: LibraryParams?): ListenableFuture<LibraryResult<Void>> =
            async("search:$query") {
                val app = App.of(this@PlaybackService)
                CoverWait.until({ app.library.loaded }, 20_000)
                val n = found(app, query).size
                session.notifySearchResultChanged(browser, query, n, params)
                LibraryResult.ofVoid()
            }

        override fun onGetSearchResult(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, query: String, page: Int, pageSize: Int, params: LibraryParams?): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> =
            async("search:$query") { LibraryResult.ofItemList(ImmutableList.copyOf(BrowseTree.answer("search:" + query.trim(), found(App.of(this@PlaybackService), query), page, pageSize).map(::nodeItem)), params) }
        /** The search is done once: it used to be done again, the web's part too, for the answer itself. */
        private fun found(app: App, query: String) = cars.all("search:" + query.trim()) { BrowseTree.searchAll(query, AppBrowseSource(app)) }

        /** A request to play something: a browse id (handled by the player, see PlayerController.sessionPlayer) or a voice request ("play X"), which becomes the first matching song. */
        /** Play pressed on the car's (or a Bluetooth stereo's) FLACie card before anything was picked: the queue of last time carries on. The card's
         * play button was greyed out ("Tap to open") without this. */
        override fun onPlaybackResumption(mediaSession: MediaSession, controller: MediaSession.ControllerInfo): ListenableFuture<MediaSession.MediaItemsWithStartPosition> =
            if (App.of(this@PlaybackService).player.hasSavedQueue())
                Futures.immediateFuture(MediaSession.MediaItemsWithStartPosition(listOf(MediaItem.Builder().setMediaId(BrowseTree.RESUME).build()), 0, androidx.media3.common.C.TIME_UNSET))
            else Futures.immediateFailedFuture(UnsupportedOperationException("nothing to carry on with"))

        override fun onSetMediaItems(mediaSession: MediaSession, controller: MediaSession.ControllerInfo, mediaItems: MutableList<MediaItem>, startIndex: Int, startPositionMs: Long): ListenableFuture<MediaSession.MediaItemsWithStartPosition> {
            val turn = cars.asks.begin()
            // a tap on a row goes straight to the player, which finds its songs: it stood in line behind the lists being made
            if (mediaItems.none { it.mediaId.isEmpty() }) return Futures.immediateFuture(MediaSession.MediaItemsWithStartPosition(mediaItems, startIndex, startPositionMs))
            val f = SettableFuture.create<MediaSession.MediaItemsWithStartPosition>()
            cars.waiting.execute { try {
                val app = App.of(this@PlaybackService); val src = AppBrowseSource(app)
                val out = mediaItems.map { item ->
                    val q = item.requestMetadata.searchQuery
                    // "play music on FLACie", with no words of what: something plays (Android asks this of every app); nothing did
                    if (item.mediaId.isEmpty() && q != null && q.isBlank()) return@map item.buildUpon().setMediaId(if (app.player.carryOnSong() != null) BrowseTree.RESUME else BrowseTree.SHUFFLE).build()
                    if (item.mediaId.isEmpty() && !q.isNullOrBlank() && !app.player.djAvailable) CoverWait.until({ app.library.loaded }, 20_000)
                    if (item.mediaId.isEmpty() && !q.isNullOrBlank() && App.of(this@PlaybackService).player.djAvailable) item.buildUpon().setMediaId(BrowseTree.askId(q)).build()
                    else if (item.mediaId.isEmpty() && !q.isNullOrBlank()) {
                        val first = BrowseTree.searchPlay(q, src)?.let { r -> r.tracks[r.index] }
                        if (first != null) item.buildUpon().setMediaId(BrowseTree.voiceId(q, first.path)).build() else item
                    } else item
                }
                // (given on the main thread, where the taps come in: something picked since is never played over)
                main.post { if (cars.asks.newest(turn)) f.set(MediaSession.MediaItemsWithStartPosition(out, startIndex, startPositionMs)) else f.setException(IllegalStateException("something else was picked since")) }
            } catch (e: Throwable) { f.setException(e) } }
            return f
        }
    }

    /** Play next or Add to queue on a song's row in the car. */
    private fun rowAction(action: String, mediaId: String): ListenableFuture<SessionResult> {
        val app = App.of(this); val f = SettableFuture.create<SessionResult>()
        cars.lane(mediaId, app.library.loaded).execute {
            CoverWait.until({ app.library.loaded }, 20_000)
            val t = try { BrowseTree.songOf(mediaId, AppBrowseSource(app)) } catch (_: Exception) { null }
            main.post {
                val ok = try { if (t == null) false else { if (action == CarActions.PLAY_NEXT) app.player.addNext(t) else app.player.addToQueue(t); true } } catch (e: Exception) {
                    Diag.add("error", "car row ${action.substringAfterLast('.')}: ${e.message ?: e.javaClass.simpleName}"); false }
                f.set(SessionResult(if (ok) SessionResult.RESULT_SUCCESS else SessionResult.RESULT_ERROR_UNKNOWN,
                    Bundle().apply { putString(ACTION_KEY + "RESULT_MESSAGE", CarActions.rowActionSaid(action, t?.title?.takeIf { ok })) }))
            }
        }
        return f
    }

    override fun onCreate() {
        super.onCreate()
        val open = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val app = App.of(this)
        session = MediaLibrarySession.Builder(this, app.player.sessionPlayer, library).setSessionActivity(open)
            // the car keeps the skip previous and next places even when a song can't skip, so the buttons never move
            .setExtras(Bundle().apply { CarActions.SLOT_RESERVATION_KEYS.forEach { putBoolean(it, true) } }).build()
        // Register the session so the notification manager tracks the player even with no external controller bound.
        addSession(session!!)
        setMediaNotificationProvider(DefaultMediaNotificationProvider(this).apply { setSmallIcon(R.drawable.ic_stat_flacie) })
        // the heart and the speed label follow the song and the speed
        unobserve = app.player.observe { refreshLayout(force = false) }
        refreshLayout(force = true)
        // the car keeps the lists it was first given: when the library or the account's lists change (loaded after the car connected, a sync, a new favourite) it is
        // told to look again, at most once a second (a library load changes it many times)
        val unLib = app.library.observe { listsChanged() }
        // only the phone's screens used to load the library: a car that woke FLACie on its own had nothing to show. It loads here too (a second start while
        // it is loading does nothing)
        app.library.start()
        // a station list that came after the car was answered
        CarRadio.onNews = { main.post { if (BrowseTree.RADIO in cars.opened()) session?.notifyChildrenChanged(BrowseTree.RADIO, BrowseTree.MAX_PAGE, null) } }
        val revs = scope.launch { androidx.compose.runtime.snapshotFlow { app.userData.rev }.collect { listsChanged() } }
        val unPlayer = unobserve
        unobserve = { unPlayer?.invoke(); unLib(); revs.cancel() }
    }

    private val scope = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.SupervisorJob() + kotlinx.coroutines.Dispatchers.Main)
    private val main = android.os.Handler(android.os.Looper.getMainLooper())
    private val tellCar = Runnable {
        val s = session ?: return@Runnable
        val src = AppBrowseSource(App.of(this))
        // the tabs, and every list the car has opened: a playlist opened while the library was still loading showed "No items" and kept it
        // (not a list nobody has opened: with no car at all, every heart and every song started had the whole library's lists made again. Not Radio either: it isn't
        // from the library, and it says so itself when its lists have changed)
        cars.telling()
        // (and only the ones it still follows: one it has left is read afresh when it is opened again)
        val ids = cars.opened().filter { it != BrowseTree.RADIO && s.getSubscribedControllers(it).isNotEmpty() }
        cars.lookAgain(ids) { id ->
            val all = try { cars.tree(id, src) } catch (_: Exception) { return@lookAgain }
            // only what really changed: a heart used to send the car back to every list it had ever opened
            if (cars.differs(id, all)) { android.util.Log.d("FLACieCar", "changed $id"); s.notifyChildrenChanged(id, all.size.coerceAtMost(BrowseTree.MAX_PAGE), null) }
        }
    }
    private fun listsChanged() { cars.changed(); main.removeCallbacks(tellCar); main.postDelayed(tellCar, cars.tellIn()) }

    /**
     * Android Auto on the phone (or a car's own Android), by Media3's checks and by its package (the car connects through the older browser API).
     * Media3 1.4 sends a layout set for one controller only to Media3 controllers, never to that older API (it shares one set of buttons with the
     * notification), so the car's DJ button is in the one layout while a car is connected; the phone shows it too then, being in the car.
     */
    private fun isCar(s: MediaSession, c: MediaSession.ControllerInfo) =
        c.packageName == GEARHEAD || try { s.isAutoCompanionController(c) || s.isAutomotiveController(c) } catch (_: Exception) { false }

    /** How many car controllers are connected now (asked of the session, so a missed goodbye can't leave the phone thinking it is in the car). */
    private fun countCars() {
        val s = session ?: return
        val cars = s.connectedControllers.count { isCar(s, it) }
        App.of(this).player.carControllers = cars
        // the car session starts: the speech recogniser is made ready, so the mic button listens at once
        if (cars > 0 && !micWarm) { micWarm = true; com.ipodemu.player.MicSpeech.arm(this) }
        else if (cars == 0 && micWarm) { micWarm = false; com.ipodemu.player.MicSpeech.disarm() }
    }
    private var micWarm = false

    private fun layout(): ImmutableList<CommandButton> {
        val app = App.of(this)
        val fav = isFavorite(app)
        val speed = app.player.speed
        val car = app.player.carControllers > 0
        val carDj = car && app.player.djAvailable
        // only for audiobooks, podcasts and long items (or to get back to 1x): a stray tap on it in a pocket left songs at 1.75x (owner, 1 Nov)
        val speedButton = app.player.current?.let { SpeedPolicy.speedButton(it.genre, it.durationMs, speed) } == true
        val live = app.player.liveNow
        fun button(name: String, icon: Int, cmd: SessionCommand) = CommandButton.Builder().setDisplayName(name).setIconResId(icon).setSessionCommand(cmd).build()
        // by R, not by looking the name up, so the shrinker keeps every one
        fun drawable(name: String) = when (name) {
            "ic_car_heart_on" -> R.drawable.ic_car_heart_on; "ic_car_heart" -> R.drawable.ic_car_heart
            "ic_car_shuffle_on" -> R.drawable.ic_car_shuffle_on; "ic_car_shuffle_off" -> R.drawable.ic_car_shuffle_off
            "ic_car_repeat" -> R.drawable.ic_car_repeat; "ic_car_repeat_one" -> R.drawable.ic_car_repeat_one; "ic_car_repeat_off" -> R.drawable.ic_car_repeat_off
            "ic_car_dj_on" -> R.drawable.ic_car_dj_on; "ic_car_star_on" -> R.drawable.ic_car_star_on; "ic_car_star" -> R.drawable.ic_car_star; else -> R.drawable.ic_car_dj_off
        }
        // in the car: large simple icons that change with the state, and names that say it ("Shuffle: on"), the most used first ([CarActions]; owner, 26 Nov)
        val buttons = CarActions.order(car, carDj, speedButton, live).map { id ->
            when (id) {
                CarActions.Id.TALK -> carMic.let { m ->
                    button(when { m.state == CarDjMic.State.LISTENING -> "Listening… tap to stop"; m.state == CarDjMic.State.THINKING -> "Working… tap to cancel"; m.conversing -> "Talking with the DJ"; else -> "Talk to the DJ" },
                        if (m.conversing) R.drawable.ic_car_mic_on else R.drawable.ic_car_mic, talkCommand)
                }
                CarActions.Id.FAVORITE -> button(CarActions.favouriteName(fav), if (car) drawable(CarActions.favouriteIcon(fav)) else (if (fav) R.drawable.ic_fav_on else R.drawable.ic_fav), favCommand)
                CarActions.Id.SHUFFLE -> app.prefs.shuffle.let { on -> button(CarActions.shuffleName(on), if (car) drawable(CarActions.shuffleIcon(on)) else (if (on) R.drawable.ic_car_shuffle else R.drawable.ic_shuffle_off), shuffleCommand) }
                CarActions.Id.DJ -> app.player.djOn.let { on -> button(CarActions.djName(on), drawable(CarActions.djIcon(on)), djCommand) }
                // repeat: dimmed when off, a 1 for repeat one
                CarActions.Id.REPEAT -> app.prefs.repeat.let { r -> button(CarActions.repeatName(r), if (car) drawable(CarActions.repeatIcon(r))
                    else when (r) { RepeatCycle.ALL -> R.drawable.ic_repeat; RepeatCycle.ONE -> R.drawable.ic_repeat_one; else -> R.drawable.ic_repeat_off }, repeatCommand) }
                CarActions.Id.SPEED -> button("Speed " + SpeedPolicy.label(speed), R.drawable.ic_speed, speedCommand)
                CarActions.Id.RADIO -> button(CarActions.RADIO_NAME, R.drawable.ic_car_radio, radioCommand)
                CarActions.Id.NEXT_STATION -> button(CarActions.NEXT_STATION_NAME, R.drawable.ic_car_next_station, nextStationCommand)
                CarActions.Id.SAVE_STATION -> CarRadio.isSaved(app).let { on -> button(CarActions.saveStationName(on), drawable(if (on) "ic_car_star_on" else "ic_car_star"), saveStationCommand) }
            }
        }
        return ImmutableList.copyOf(buttons)
    }

    /** The service can start (to hold the restored queue) before the favourites are loaded: until then, not a favourite. */
    private fun isFavorite(app: App): Boolean = try { app.player.current?.let { app.userData.isFavorite(it) } == true } catch (_: UninitializedPropertyAccessException) { false }

    /** Sets the custom buttons again when what they show (the heart, the speed) has changed. */
    private fun refreshLayout(force: Boolean) {
        val s = session ?: return
        val app = App.of(this)
        val key = (app.player.current?.path ?: "") + "|" + isFavorite(app) + "|" + app.player.speed + "|" + app.prefs.shuffle + "|" + app.prefs.repeat +
            "|" + app.player.carControllers + "|" + app.player.liveNow + "|" + CarRadio.isSaved(app) + "|" + app.player.djAvailable + "|" + app.player.djOn + "|" + (if (app.player.carControllers > 0) carMic.state.name + carMic.conversing else "")
        if (!force && key == lastLayoutKey) return
        lastLayoutKey = key
        s.setCustomLayout(layout())
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaLibrarySession? = session

    /** Swiping the app away from recents stops the music, clears the notification and ends the service. */
    override fun onTaskRemoved(rootIntent: Intent?) {
        App.of(this).player.persistNow()   // the swipe-away stops the music, but the queue comes back (paused) next time
        App.of(this).player.djStop()
        App.of(this).player.playOver()   // before the queue is cleared: the song heard so far is kept (3w8)
        val p = App.of(this).player.exo
        p.pause()
        p.stop()
        p.clearMediaItems()
        stopSelf()
    }

    override fun onDestroy() {
        unobserve?.invoke(); unobserve = null
        main.removeCallbacks(tellCar); scope.cancel(); CarRadio.onNews = null
        App.of(this).player.let { it.carControllers = 0; it.djRelease() }
        if (micWarm) { micWarm = false; com.ipodemu.player.MicSpeech.disarm() }
        session?.release()
        session = null
        cars.close()
        super.onDestroy()
    }

    companion object {
        const val CMD_FAVORITE = "com.ipodemu.FAVORITE"
        const val CMD_SPEED = "com.ipodemu.SPEED"
        const val CMD_SHUFFLE = "com.ipodemu.SHUFFLE"
        const val CMD_REPEAT = "com.ipodemu.REPEAT"
        const val CMD_DJ = "com.ipodemu.DJ"
        const val CMD_TALK = "com.ipodemu.TALK"
        const val CMD_RADIO = "com.ipodemu.RADIO"
        const val CMD_NEXT_STATION = "com.ipodemu.NEXT_STATION"
        const val CMD_SAVE_STATION = "com.ipodemu.SAVE_STATION"
        /** Android Auto's package: its media browser is the car. */
        private const val GEARHEAD = "com.google.android.projection.gearhead"
        // Android Auto's content-style hints (the keys of androidx.media.utils.MediaConstants)
        private const val STYLE_BROWSABLE = "android.media.browse.CONTENT_STYLE_BROWSABLE_HINT"
        private const val STYLE_PLAYABLE = "android.media.browse.CONTENT_STYLE_PLAYABLE_HINT"
        private const val STYLE_GROUP = "android.media.browse.CONTENT_STYLE_GROUP_TITLE_HINT"
        private const val STYLE_SUPPORTED = "android.media.browse.CONTENT_STYLE_SUPPORTED"
        private const val STYLE_SINGLE = "android.media.browse.CONTENT_STYLE_SINGLE_ITEM_HINT"
        private const val STYLE_LIST = 1; private const val STYLE_GRID = 2
        private const val SEARCH_SUPPORTED = "android.media.browse.SEARCH_SUPPORTED"
        // Android Auto's custom browse actions (androidx.media3.session.legacy.MediaConstants)
        private const val ROOT_ACTIONS = "androidx.media.utils.extras.CUSTOM_BROWSER_ACTION_ROOT_LIST"
        private const val ROW_ACTIONS = "androidx.media.utils.extras.CUSTOM_BROWSER_ACTION_ID_LIST"
        private const val ACTION_KEY = "androidx.media.utils.extras.KEY_CUSTOM_BROWSER_ACTION_"
        private const val DOWNLOAD_STATUS = "android.media.extra.DOWNLOAD_STATUS"
    }
}
