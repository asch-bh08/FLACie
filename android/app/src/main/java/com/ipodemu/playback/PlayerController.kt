package com.ipodemu.playback

import com.ipodemu.library.LiveRadio

import android.content.Context
import android.content.Intent
import android.media.audiofx.Equalizer
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.provider.OpenableColumns
import android.os.Handler
import android.os.Looper
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.datasource.TransferListener
import androidx.media3.datasource.cache.CacheDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import com.ipodemu.App
import com.ipodemu.Prefs
import com.ipodemu.library.AudioFacts
import com.ipodemu.library.NasSmb
import com.ipodemu.library.Track
import com.ipodemu.library.matchKey
import kotlinx.coroutines.launch
import java.io.File
import kotlin.math.abs
import kotlin.math.ln

/** Handles the two kinds of playback DefaultDataSource can't do on its own: an smb:// NAS file
 * (opened via jcifs-ng, no HTTP involved) or an http(s) request to the configured Jellyfin/Plex
 * server, which needs its auth token attached as a real header -- never in the URL itself. A plain
 * HTML &lt;audio src&gt; has no way to set a header, which is why ipodsync's own web player puts
 * keys in the query string instead; ExoPlayer has no such limitation, so there's no reason to
 * accept that exposure here. DefaultDataSource (see below) only ever hands this factory http(s)
 * and smb URIs -- file:/content:/asset: local tracks are handled by Android's own readers first. */
@OptIn(UnstableApi::class)
internal class MultiServerDataSource(private val prefs: Prefs, private val priority: com.ipodemu.library.Priority) : DataSource {
    // a seek over Tailscale can take a few seconds to answer (the default 8 s gave up mid-seek, so these were 15 and 20 s); on a weak line a dead
    // connection then hung for 20 s before the loader tried again (owner, 9 Dec: "infinite load"). Shorter, and the loader retries (NetPatience).
    private val plain = DefaultHttpDataSource.Factory().setConnectTimeoutMs(StreamTimeouts.CONNECT_MS).setReadTimeoutMs(StreamTimeouts.READ_MS)
        .setAllowCrossProtocolRedirects(true).createDataSource()
    /** Songs from Jellyfin take the connection that stands ready ([com.ipodemu.library.JellyfinNet.spare]); all else (radio, Plex, clips) as before. */
    private val ready = androidx.media3.datasource.okhttp.OkHttpDataSource.Factory(com.ipodemu.library.JellyfinNet.streams).createDataSource()
    /** A service's song, which comes through FLACie Web, takes one too: a song cut off by the next tap ends its connection, and the next made a new secure one first (4r7). */
    private val readyWeb = androidx.media3.datasource.okhttp.OkHttpDataSource.Factory(com.ipodemu.library.JellyfinNet.webStreams).createDataSource()
    private var http: androidx.media3.datasource.HttpDataSource = plain
    private var smbStream: jcifs.smb.SmbRandomAccessFile? = null
    private var smbUri: Uri? = null
    private var usingSmb = false

    override fun open(dataSpec: DataSpec): Long {
        usingSmb = dataSpec.uri.scheme == "smb"
        if (usingSmb) {
            val nasCtx = NasSmb.context(prefs.nasUsername, prefs.nasPassword, prefs.nasDomain)
            val file = jcifs.smb.SmbFile(dataSpec.uri.toString(), nasCtx)
            // random access: a seek (FLAC seeking reopens several times) jumps straight to the byte instead of reading
            // and discarding everything before it over the network, which stalled and then broke playback
            val stream = jcifs.smb.SmbRandomAccessFile(file, "r")
            if (dataSpec.position > 0) stream.seek(dataSpec.position)
            smbStream = stream
            smbUri = dataSpec.uri
            val remaining = file.length() - dataSpec.position
            return if (dataSpec.length != C.LENGTH_UNSET.toLong()) dataSpec.length else remaining
        }
        val uriStr = dataSpec.uri.toString()
        val jfUrl = prefs.jellyfinUrl.trimEnd('/')
        val plexUrl = prefs.plexUrl.trimEnd('/')
        val moverUrl = prefs.fileMoverUrl.trimEnd('/')
        // every open of a Jellyfin stream takes a slot at the one gate for as long as the connection is being made (not for the whole song), so a skip burst
        // or a prefetch can never flood the server; the playing song goes first, a prefetch waits behind everything and while the server is slow
        val acct = prefs.accountServer.trimEnd('/')
        val jellyfin = ServerUrl.under(uriStr, jfUrl) || ServerUrl.under(uriStr, acct)
        val web = prefs.flacieWebUrl.trimEnd('/'); val service = web.isNotEmpty() && uriStr.startsWith("$web/api/stream?")
        http = if (service) readyWeb else if (jellyfin) ready else plain
        http.clearAllRequestProperties()
        when {
            // FLACie Web first: its address can share a host with the file mover (the DJ's clips were sent the file mover's key: owner, 6 Nov)
            ServerUrl.under(uriStr, prefs.flacieWebUrl.trimEnd('/') + "/api") -> {
                http.setRequestProperty("X-Emby-Token", prefs.accountToken); http.setRequestProperty("X-Jellyfin-Server", prefs.accountServer.trimEnd('/'))
            }
            ServerUrl.under(uriStr, jfUrl) -> http.setRequestProperty("Authorization", com.ipodemu.library.JellyfinAuth.header(prefs.jellyfinApiKey))
            ServerUrl.under(uriStr, plexUrl) -> http.setRequestProperty("X-Plex-Token", prefs.plexToken)
            ServerUrl.under(uriStr, moverUrl) -> http.setRequestProperty("X-Api-Key", prefs.fileMoverApiKey)
        }
        if (service) return http.open(dataSpec).also { com.ipodemu.library.JellyfinNet.spareWeb(web) }
        if (!jellyfin) return http.open(if (LiveRadio.idOf(uriStr) == null) dataSpec else dataSpec.buildUpon().setUri(LiveRadio.streamFrom(uriStr, StreamSupport.liveAtMs, StreamSupport.nextLine(), StreamSupport.liveOf, StreamSupport.liveKeep())).build())
        return com.ipodemu.library.JellyfinNet.gate.withPermitBlocking(priority, "stream", { e ->
            (e as? androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException)?.responseCode ?: 0
        }) { http.open(dataSpec) }.also { com.ipodemu.library.JellyfinNet.spare(if (ServerUrl.under(uriStr, jfUrl)) jfUrl else acct) }
    }

    override fun read(buffer: ByteArray, offset: Int, length: Int): Int =
        if (usingSmb) (smbStream?.read(buffer, offset, length) ?: -1) else http.read(buffer, offset, length)

    override fun addTransferListener(transferListener: TransferListener) { plain.addTransferListener(transferListener); ready.addTransferListener(transferListener); readyWeb.addTransferListener(transferListener) }
    override fun getUri() = if (usingSmb) smbUri else http.uri
    override fun getResponseHeaders(): Map<String, List<String>> = if (usingSmb) emptyMap() else http.responseHeaders
    override fun close() {
        if (usingSmb) { try { smbStream?.close() } catch (_: Exception) {}; smbStream = null } else http.close()
    }
}

@OptIn(UnstableApi::class)
private class MultiServerDataSourceFactory(private val prefs: Prefs, private val priority: com.ipodemu.library.Priority = com.ipodemu.library.Priority.PLAYING) : DataSource.Factory {
    override fun createDataSource(): DataSource = MultiServerDataSource(prefs, priority)
}

class PlayerController(private val ctx: Context, private val prefs: Prefs) {
    // DefaultDataSource routes file:/content:/asset: URIs to Android's own local-file readers and only
    // hands http(s)/smb requests to our factory below -- otherwise every local track tries to open through
    // an HTTP-only data source and fails silently. Streamed songs also go through the on-disk cache (StreamSupport).
    /** What the streams just downloaded say about the line (bits per second); [reviewQuality] reads it between songs. */
    @OptIn(UnstableApi::class)
    private val bandwidth = androidx.media3.exoplayer.upstream.DefaultBandwidthMeter.Builder(ctx).build()
    @OptIn(UnstableApi::class)
    private val lineMeter = LineMeter(bandwidth)
    @OptIn(UnstableApi::class)
    private val upstream = DefaultDataSource.Factory(ctx, MultiServerDataSourceFactory(prefs)).setTransferListener(object : androidx.media3.datasource.TransferListener {
        override fun onTransferInitializing(source: androidx.media3.datasource.DataSource, dataSpec: androidx.media3.datasource.DataSpec, isNetwork: Boolean) { if (isNetwork) tapStep(TapClock.Step.OPEN, true); lineMeter.onTransferInitializing(source, dataSpec, isNetwork) }
        override fun onTransferStart(source: androidx.media3.datasource.DataSource, dataSpec: androidx.media3.datasource.DataSpec, isNetwork: Boolean) { if (isNetwork) tapStep(TapClock.Step.ANSWER, true); lineMeter.onTransferStart(source, dataSpec, isNetwork) }
        override fun onBytesTransferred(source: androidx.media3.datasource.DataSource, dataSpec: androidx.media3.datasource.DataSpec, isNetwork: Boolean, bytesTransferred: Int) {
            if (isNetwork) { if (lineMeter.measures(source)) measuredBytes.addAndGet(bytesTransferred.toLong()); signalMeter.bytes(); tapStep(TapClock.Step.BYTES, true) }
            lineMeter.onBytesTransferred(source, dataSpec, isNetwork, bytesTransferred)
        }
        override fun onTransferEnd(source: androidx.media3.datasource.DataSource, dataSpec: androidx.media3.datasource.DataSpec, isNetwork: Boolean) = lineMeter.onTransferEnd(source, dataSpec, isNetwork)
    })
    /** Where the time from a press to the sound goes ([TapClock]): in logcat, and for FLACie Web beside the playback problems, as the phone plays
     *  straight from Jellyfin and the server never sees its presses (4w9). */
    val tapClock = TapClock { android.util.Log.i("FLACieTap", it); Diag.add("tap", it) }
    private fun tapStep(s: TapClock.Step, net: Boolean = false) = tapClock.step(s, android.os.SystemClock.uptimeMillis(), net)
    /** Bytes streamed so far: until there are enough, the meter's figure is a guess, not the line ([StreamQuality.MIN_MEASURED_BYTES]). */
    private val measuredBytes = java.util.concurrent.atomic.AtomicLong()
    @OptIn(UnstableApi::class)
    // the cache is written in 512 KB pieces (not the default 5 MB), so the seek bar's frame-size shape (WaveAnalyzer) can follow the download closely
    private val cacheSource = CacheDataSource.Factory().setCache(StreamSupport.cache(ctx)).setUpstreamDataSourceFactory(upstream)
        .setCacheWriteDataSinkFactory(androidx.media3.datasource.cache.CacheDataSink.Factory().setCache(StreamSupport.cache(ctx)).setFragmentSize(512L * 1024))
        .setFlags(CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR)

    /** The prefetcher's own source: the same cache, but its Jellyfin opens wait at Background priority (behind the playing song and the visible rows).
     *  It waits for a stretch of a song the player is already fetching (FLAG_BLOCK_ON_CACHE) instead of fetching the same bytes again beside it: without
     *  that, the player's read-ahead of the next song and the prefetcher downloaded it twice at once, halving the line on a weak signal. */
    @OptIn(UnstableApi::class)
    private val prefetchSource = CacheDataSource.Factory().setCache(StreamSupport.cache(ctx))
        .setCacheWriteDataSinkFactory(androidx.media3.datasource.cache.CacheDataSink.Factory().setCache(StreamSupport.cache(ctx)).setFragmentSize(512L * 1024))
        .setUpstreamDataSourceFactory(DefaultDataSource.Factory(ctx, MultiServerDataSourceFactory(prefs, com.ipodemu.library.Priority.BACKGROUND)))
        .setFlags(CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR or CacheDataSource.FLAG_BLOCK_ON_CACHE)

    /** Search's warm-up of a tapped song's first bytes ([HeadWarm]): the same cache, its own plain source (not counted by the signal meter). */
    @OptIn(UnstableApi::class)
    private val warmSource = CacheDataSource.Factory().setCache(StreamSupport.cache(ctx))
        .setCacheWriteDataSinkFactory(androidx.media3.datasource.cache.CacheDataSink.Factory().setCache(StreamSupport.cache(ctx)).setFragmentSize(512L * 1024))
        .setUpstreamDataSourceFactory(DefaultDataSource.Factory(ctx, MultiServerDataSourceFactory(prefs)))
        .setFlags(CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR or CacheDataSource.FLAG_BLOCK_ON_CACHE)

    /** The songs in view, made ready ([RowsReady]): in line with the covers in view. Behind everything, as the prefetcher, they waited 20 s whenever the server's lists were slow (S10, 27 Dec). */
    @OptIn(UnstableApi::class)
    private val rowsSource = CacheDataSource.Factory().setCache(StreamSupport.cache(ctx))
        .setCacheWriteDataSinkFactory(androidx.media3.datasource.cache.CacheDataSink.Factory().setCache(StreamSupport.cache(ctx)).setFragmentSize(512L * 1024))
        .setUpstreamDataSourceFactory(DefaultDataSource.Factory(ctx, MultiServerDataSourceFactory(prefs, com.ipodemu.library.Priority.VISIBLE)))
        .setFlags(CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR or CacheDataSource.FLAG_BLOCK_ON_CACHE)

    /** The line's bits a second, 0 while that is only the meter's guess (it guesses low, and good Wi-Fi would jump for nothing). */
    private fun lineBps(): Long = if (measuredBytes.get() >= StreamQuality.MIN_MEASURED_BYTES || !line.wifi) bandwidth.bitrateEstimate else 0L
    private val fillScope = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.SupervisorJob() + kotlinx.coroutines.Dispatchers.IO)
    private val filling = ArrayDeque<kotlinx.coroutines.Job>()
    /** The part of [url] that was jumped over, fetched once its music has been going for a moment. Two at most (the song and the next one): skipping through songs leaves none behind. */
    @OptIn(UnstableApi::class)
    private fun fillFront(url: String, end: Long) {
        filling.removeAll { it.isCompleted }; while (filling.size >= 2) filling.removeFirst().cancel()
        filling += fillScope.launch { kotlinx.coroutines.delay(FRONT_AFTER_MS); HeadWarm.cache(prefetchSource.createDataSource(), url, end) }
    }

    @OptIn(UnstableApi::class)
    val live = LiveAudio()
    @OptIn(UnstableApi::class)
    private val versionSound = VersionSound()
    @OptIn(UnstableApi::class)
    val exo: ExoPlayer = ExoPlayer.Builder(ctx)
        // the sound passes through a tap that only reads it, for the live graphs on the Info tab
        .setRenderersFactory(object : androidx.media3.exoplayer.DefaultRenderersFactory(ctx) {
            override fun buildAudioSink(context: Context, enableFloatOutput: Boolean, enableAudioTrackPlaybackParams: Boolean): androidx.media3.exoplayer.audio.AudioSink =
                androidx.media3.exoplayer.audio.DefaultAudioSink.Builder(context).setEnableFloatOutput(enableFloatOutput).setEnableAudioTrackPlaybackParams(enableAudioTrackPlaybackParams)
                    .setAudioProcessorChain(androidx.media3.exoplayer.audio.DefaultAudioSink.DefaultAudioProcessorChain(versionSound, androidx.media3.exoplayer.audio.TeeAudioProcessor(live))).build()
        })
        .setMediaSourceFactory(
            DefaultMediaSourceFactory(DataSource.Factory { RoutingDataSource(cacheSource.createDataSource(), upstream.createDataSource()) },
                // the cover in front of a FLAC's music comes after the first sound, not before it: the file is still kept whole (its shape, no signal)
                CoverSkip.Factory(androidx.media3.extractor.DefaultExtractorsFactory(), ::lineBps, { uri, end -> StreamSupport.cacheable(uri) && try { StreamSupport.cache(ctx).isCached(uri.toString(), end, RowsReady.FRONT) } catch (_: Exception) { false } }) { uri, end -> if (StreamSupport.cacheable(uri)) handler.post { fillFront(uri.toString(), end) } })
                // a failed read is tried again and again (every 1-5 s, for over two minutes: NetPatience) while what is buffered plays on, so a dead zone
                // in the car is a pause at worst and the song carries on from the same place; six tries (about 15 s) gave up inside an ordinary dead zone
                .setLoadErrorHandlingPolicy(PatientLoadErrorPolicy({ serverAwayAt = android.os.SystemClock.elapsedRealtime() }, { netWatch.online }) { signalMeter.failed(); handler.post { refreshSignal() } }),
        )
        .setLoadControl(StreamSupport.loadControl())
        .setAudioAttributes(
            AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(), true
        )
        .setHandleAudioBecomingNoisy(true)
        // holds the CPU and the Wi-Fi radio awake while playing: with the screen off Android otherwise slows or parks the network, which
        // is what starved the stream around locking and unlocking the phone
        .setWakeMode(C.WAKE_MODE_NETWORK)
        .build()
    /** What the media session (media buttons, notification, Bluetooth) controls: Next and Previous go through the skip-burst handling too. */
    /**
     * "Hey Google, play ... on FLACie" (MainActivity, MEDIA_PLAY_FROM_SEARCH): [words] from [VoicePlay] go to the DJ, and when FLACie
     * Web can't be reached the first song that matches plays, as with the car's voice search. Null ("play music on FLACie"): the queue of last time
     * carries on, or the library is shuffled when there is none.
     */
    fun playFromVoice(words: String?) {
        if (words == null) {
            if (!hasQueue) restoreQueue()
            if (hasQueue) resume() else App.of(ctx).library.songs().takeIf { it.isNotEmpty() }?.let { shuffleAll(it) }
            return
        }
        // (4q8: "add this to a playlist" and an answer to what the DJ asked went out as "play add this to a playlist")
        askDj(BrowseTree.askWords(words, answering = android.os.SystemClock.elapsedRealtime() < answerUntil)) { a ->
            if (a === DjAskAnswer.SORRY || a.say == "Sorry, I didn't catch that.") browseExec.execute {
                val r = try { BrowseTree.searchPlay(words.removePrefix("play ").trim(), AppBrowseSource(App.of(ctx))) } catch (_: Exception) { null }
                if (r != null) handler.post { play(r.tracks, r.index, from = "search") }
            }
        }
    }

    /** Resolving a browse id (a car or a voice request asks to play an album, a playlist, a song of a list) reads the library: off the main thread. */
    private val browseExec = java.util.concurrent.Executors.newSingleThreadExecutor { r -> Thread(r, "browse-play").also { it.isDaemon = true } }
    /** What was tapped in the car has threads of its own: it stood behind every playlist's cover being fetched as the car connected, and one slow radio (3r9). */
    private val carExec = java.util.concurrent.Executors.newFixedThreadPool(3) { r -> Thread(r, "car-play").also { it.isDaemon = true } }
    private val picks = CarPicks()
    /** The Play the car sends right behind a pick whose songs are still being found ([CarPicks.takesPlay]). */
    internal fun pickTakesPlay() = picks.takesPlay()
    private fun isBrowseId(id: String) = BrowseTree.isPlayId(id) || BrowseTree.parseAsk(id) != null
    /** A controller (Android Auto, a head unit, a voice command) asked to play browse items: the songs of the list they come from are queued here with the normal player, so the queue, history and everything else behave as if it was played in the app. */
    /** [done]: called once the new queue is in the player (or nothing will be), so the car is told about the new queue only when it is there. */
    internal fun playBrowse(items: List<MediaItem>, done: () -> Unit = {}): Boolean {
        val id = items.firstOrNull()?.mediaId ?: return false.also { done() }
        // a car pick still loading when something else is picked (or after a long wait with no signal) is dropped, not played out of nowhere minutes
        // later over the song that was picked since (owner, 14 Dec: "…")
        // (and of two taps the newest one plays, whichever loads first)
        val asked = plays; val askedAt = android.os.SystemClock.elapsedRealtime(); val pick = picks.begin()
        // words asked for before this are dropped now, not when this one is loaded: their answer came in between, played, and this pick was then thrown away
        cancelAsk()
        fun stillWanted() = picks.newest(pick) && plays == asked && android.os.SystemClock.elapsedRealtime() - askedAt < 45_000
        // the queue of last time, put back paused; the play that follows carries on with it
        if (id == BrowseTree.RESUME) { restoreQueue(); if (!hasQueue) carNote("Nothing to carry on with yet"); done(); return true }
        // a car voice request: the DJ understands it; when FLACie Web can't be reached, the first song that matches, as before
        BrowseTree.parseAsk(id)?.let { q ->
            picks.loads(pick)
            fun ask() = askDj(BrowseTree.askWords(q, answering = android.os.SystemClock.elapsedRealtime() < answerUntil)) { a ->
                picks.ended(pick)
                if (a === DjAskAnswer.SORRY || a.say == "Sorry, I didn't catch that.") carExec.execute {
                    val r = try { BrowseTree.searchPlay(q, AppBrowseSource(App.of(ctx))) } catch (_: Exception) { null }
                    if (r != null) handler.post { if (stillWanted()) play(r.tracks, r.index) }
                }
            }
            // a car that started FLACie with the words: with no songs loaded nothing it asked for was found
            if (App.of(ctx).library.loaded) ask() else carExec.execute {
                CoverWait.until({ App.of(ctx).library.loaded || !picks.newest(pick) }, 20_000)
                handler.post { if (stillWanted()) ask() }
            }
            done()
            return true
        }
        // a song the car's search found in the online catalog: downloaded the normal way, and played the moment it lands
        BrowseTree.parseDownload(id)?.let { c ->
            App.of(ctx).library.requestDownload(c.artist, c.title, c.album, c.durationMs) { t ->
                // landed while another song plays (it can take minutes on a weak line): it goes next rather than cut that one off (owner, 15 Dec)
                if (plays != asked) return@requestDownload
                if (isPlaying) { addNext(t); carNote("Got ${t.title}: it plays next") } else play(listOf(t), 0, from = "search")
            }
            done()
            return true
        }
        if (!isBrowseId(id)) return false.also { done() }
        picks.loads(pick)
        carExec.execute {
            // a car that started FLACie cold: wait for the library (as its lists do) before turning a playlist into songs. Asked at once, only the
            // songs a playlist had saved enough about survived: Shuffle on a 54-song playlist queued 20 (owner, 2 Nov)
            CarReady.list(App.of(ctx), id) { picks.newest(pick) }
            if (!picks.newest(pick)) { handler.post { done() }; return@execute }
            val src = AppBrowseSource(App.of(ctx))
            val r = try { BrowseTree.resolve(id, src) } catch (_: Exception) { null }
            // the list's name, so the DJ can say "Shuffling Pop" over its first song as it does for a list started on the phone
            val name = try { BrowseTree.listName(id, src) } catch (_: Exception) { null }
            // a playlist picked in the car keeps its DJ switch (the key is the Jellyfin playlist id when it has one, as on the phone's own screens)
            val key = BrowseTree.playlistOf(id)?.let { pl -> try { App.of(ctx).userData.playlists.toList().firstOrNull { it.id == pl }?.let { it.jfId ?: it.id } } catch (_: Exception) { null } }
            Diag.add("queue", "car: ${id.take(60)} -> ${r?.tracks?.size ?: 0} songs (library ${if (App.of(ctx).library.loaded) "loaded" else "as last saved"})")
            handler.post {
                picks.ended(pick)
                if (r != null && r.tracks.isNotEmpty() && !stillWanted()) { if (plays == asked && picks.newest(pick)) carNote("That took too long to load, so it didn't start") }
                else if (r != null && r.tracks.isNotEmpty()) play(r.tracks, r.index, shuffle = BrowseTree.shuffleFor(id), context = name, contextId = key, from = BrowseTree.listenFrom(id))
                // nothing to play: said on the car's screen, not silence (owner, 25 Nov: the car's buttons "…")
                else if (picks.newest(pick)) carNote(if (!online()) "No signal, and nothing there is downloaded" else "Nothing to play there yet")
                done()
            }
        }
        return true
    }
    /** What the system media session (media buttons, notification, Bluetooth, Android Auto) controls: a window of the queue, commands sent here (see [SessionPlayer]). */
    @OptIn(UnstableApi::class)
    val sessionPlayer: Player by lazy {
        SessionPlayer(this, prefs, { t -> try { App.of(ctx).lyrics.let { l -> l.cached(t)?.let { own -> l.shown(t, own) } } } catch (_: UninitializedPropertyAccessException) { null } },
            labelOf = { t -> BrowseTree.songLine(t, AppBrowseSource(App.of(ctx))) })
    }
    @OptIn(UnstableApi::class)
    private val prefetcher = Prefetcher(ctx) { prefetchSource.createDataSource() as CacheDataSource }
    private val netWatch = NetworkWatch(ctx, { Handler(Looper.getMainLooper()).post { nudge() } }, { Handler(Looper.getMainLooper()).post { lineAt = 0L; refreshSignal() } })

    var onChange: (() -> Unit)? = null
    private val observers = java.util.concurrent.CopyOnWriteArrayList<() -> Unit>()
    /** Extra listeners (Compose UI); returns a function that removes the listener. */
    fun observe(fn: () -> Unit): () -> Unit { observers.add(fn); return { observers.remove(fn) } }
    private fun fire() { nowSong = try { if (hasQueue) exo.currentMediaItem?.localConfiguration?.tag as? Track else null } catch (_: Exception) { null }; onChange?.invoke(); for (o in observers) o() }
    /** Invoked when a new track starts (for recently played). */
    var onTrackStarted: ((Track) -> Unit)? = null
    var queue: List<Track> = emptyList(); private set
    /** Counts every change of the queue's songs or order (also a reorder that leaves the count and the current song alone), so the UI can refresh its list. */
    var queueRev = 0; private set

    private val handler = Handler(Looper.getMainLooper())
    private var equalizer: Equalizer? = null

    /** Minutes until playback pauses; 0 = off. */
    var sleepMinutes = 0; private set
    /** When the sleep timer fires (uptime clock), 0 = off; [sleepRemainingMs] is what the UI counts down. */
    var sleepEndsAt = 0L; private set
    /** What the sleep timer waits for (see [SleepPlan]); MINUTES uses [sleepEndsAt]. */
    var sleepMode = SleepMode.OFF; private set
    private var sleepArmedPath: String? = null
    private val sleepRunnable = Runnable { sleepTick() }
    /** Time left until the timer fires (real time, so a faster speed shortens what is left of a song); null when off or not known (a song of unknown length). */
    val sleepRemainingOrNull: Long? get() = when (sleepMode) {
        SleepMode.OFF -> null
        SleepMode.MINUTES -> (sleepEndsAt - android.os.SystemClock.elapsedRealtime()).coerceAtLeast(0L)
        SleepMode.END_OF_TRACK -> SleepPlan.trackRemaining(exo.currentPosition, durationMs)?.let { (it / speed).toLong() }
        SleepMode.END_OF_ALBUM -> SleepPlan.albumRemaining(queue, queueIndex, exo.currentPosition)?.let { (it / speed).toLong() }
    }
    val sleepRemainingMs: Long get() = sleepRemainingOrNull ?: 0L
    private fun sleepFired() {
        exo.pause(); djVoice?.stop(); sleepMode = SleepMode.OFF; sleepMinutes = 0; sleepEndsAt = 0L; sleepArmedPath = null; prefs.sleepEndsAtWall = 0L
        fade = 1f; applyOutputVolume(); stopShake(); handler.removeCallbacks(sleepRunnable); fire()
    }
    private fun sleepTick() {
        if (sleepMode == SleepMode.OFF) return
        val left = sleepRemainingOrNull
        // "end of this song": a different song has started (a skip, or the end came before the tick): the moment has passed
        if (sleepMode == SleepMode.END_OF_TRACK && sleepArmedPath != null && current?.path != sleepArmedPath) { sleepFired(); return }
        if (left != null && left <= (if (sleepMode == SleepMode.MINUTES) 0L else 250L)) { sleepFired(); return }
        val g = if (left == null) 1f else SleepPlan.fadeGain(left)
        if (g != fade) { fade = g; applyOutputVolume() }
        if (SleepPlan.canExtend(sleepMode, left)) startShake() else stopShake()
        handler.postDelayed(sleepRunnable, if (left != null && left <= SleepPlan.FADE_MS + 1_000L) 250L else 1_000L)
    }
    private fun armSleep(mode: SleepMode) {
        handler.removeCallbacks(sleepRunnable)
        sleepMode = mode; sleepArmedPath = if (mode == SleepMode.END_OF_TRACK) current?.path else null
        if (mode != SleepMode.MINUTES) { sleepMinutes = 0; sleepEndsAt = 0L; prefs.sleepEndsAtWall = 0L }
        if (mode == SleepMode.OFF) { fade = 1f; applyOutputVolume(); stopShake() } else handler.post(sleepRunnable)
        fire()
    }
    /** "End of this song" / "End of this album": playback pauses (after a fade-out) when it ends. */
    fun setSleepEndOfTrack() = armSleep(SleepMode.END_OF_TRACK)
    fun setSleepEndOfAlbum() = armSleep(SleepMode.END_OF_ALBUM)
    /** Adds [SleepPlan.EXTEND_MIN] minutes to what is left (a song-or-album timer becomes a minutes timer). */
    fun extendSleep() {
        if (sleepMode == SleepMode.OFF) return
        val left = sleepRemainingOrNull ?: 0L
        val now = android.os.SystemClock.elapsedRealtime()
        sleepEndsAt = SleepPlan.extend(now + left, now); sleepMinutes = ((sleepEndsAt - now + 59_999L) / 60_000L).toInt()
        prefs.sleepEndsAtWall = System.currentTimeMillis() + (sleepEndsAt - now)
        fade = 1f; applyOutputVolume()
        handler.removeCallbacks(sleepRunnable); sleepMode = SleepMode.MINUTES; sleepArmedPath = null; handler.post(sleepRunnable); fire()
    }

    // shaking the phone in the last stretch of the timer extends it
    private val shake = ShakeDetector {
        handler.post { extendSleep(); App.of(ctx).ui.sayAnywhere(ctx, "Sleep timer +" + SleepPlan.EXTEND_MIN + " min", glyph = com.ipodemu.player.Glyph.MOON) }
    }
    private var shaking = false
    private val shakeListener = object : android.hardware.SensorEventListener {
        override fun onSensorChanged(e: android.hardware.SensorEvent) { shake.onSample(e.values[0], e.values[1], e.values[2], android.os.SystemClock.elapsedRealtime()) }
        override fun onAccuracyChanged(s: android.hardware.Sensor?, a: Int) {}
    }
    private fun startShake() {
        if (shaking) return
        try {
            val sm = ctx.getSystemService(Context.SENSOR_SERVICE) as android.hardware.SensorManager
            sm.getDefaultSensor(android.hardware.Sensor.TYPE_ACCELEROMETER)?.let { shaking = sm.registerListener(shakeListener, it, android.hardware.SensorManager.SENSOR_DELAY_UI) }
        } catch (_: Exception) {}
    }
    private fun stopShake() {
        if (!shaking) return
        shaking = false
        try { (ctx.getSystemService(Context.SENSOR_SERVICE) as android.hardware.SensorManager).unregisterListener(shakeListener) } catch (_: Exception) {}
    }

    // (stands before init: the volume set there asks which song is on; made further down it was still null and the app stopped at its start, 29 Dec)
    private val burst = SkipBurst(BURST_MS)
    val current: Track? get() = ((if (burstTarget in 0 until exo.mediaItemCount) exo.getMediaItemAt(burstTarget) else exo.currentMediaItem)?.localConfiguration?.tag as? Track)?.let(::fresh)
    private var coverNoted: String? = null
    private fun coverNote(t: Track, inLib: Track?) { if (coverNoted != t.path) { coverNoted = t.path; android.util.Log.i("FLACieCover", "queued \"${t.title}\" key=${t.artKey?.take(48)} library=${if (inLib == null) "not found" else inLib.artKey?.take(48)}") } }
    /** A queued song with the cover key the library has for it now (a queue saved or built before the library loaded kept an unvetted key). */
    private fun fresh(t: Track): Track {
        if (t.source != com.ipodemu.library.TrackSource.JELLYFIN) return t
        val lib = App.of(ctx).library
        if (!lib.loaded) return t
        val inLib = com.ipodemu.library.JellyfinPaths.idOf(t.path)?.let { lib.jellyfinTrack(it) }
        if (inLib == null || inLib.artKey != t.artKey) coverNote(t, inLib)
        return com.ipodemu.library.CoverVetting.fresh(t, inLib)
    }
    val isPlaying: Boolean get() = exo.isPlaying
    /** Playing, or about to (loading after a seek, reconnecting): what the Play/Pause button shows and toggles. Showing Play
     * while it was only loading made a tap pause the reload instead of resuming. */
    val wantsToPlay: Boolean get() = exo.playWhenReady && exo.mediaItemCount > 0 && (exo.playerError != null || liveRejoin != null ||   // between two tries it still means to play: a pause pressed then was lost (4j6, 25 Dec)
        exo.playbackState != Player.STATE_IDLE && exo.playbackState != Player.STATE_ENDED)
    /** Paused, by a person, a call, or because the server was away: not merely silent or at its end. */
    val heldStill: Boolean get() = !exo.playWhenReady
    /** Paused because it was silent too long ([ServerAway]): only a press on this phone goes on. A Jam that comes back tells every phone to play (4j6, 25 Dec). */
    var waitsForPlay = false; private set
    fun playAsked() { waitsForPlay = false }
    val hasQueue: Boolean get() = exo.mediaItemCount > 0
    val positionMs: Long get() = if (burstTarget >= 0) 0L else exo.currentPosition.coerceAtLeast(0)
    val durationMs: Long get() = current?.durationMs?.takeIf { it > 0 } ?: exo.duration.takeIf { it > 0 } ?: 0L
    val queueIndex: Int get() = if (burstTarget >= 0) burstTarget else exo.currentMediaItemIndex

    var volume: Float
        get() = prefs.volume.coerceAtMost(prefs.volumeLimit / 100f)
        set(v) { prefs.volume = v.coerceIn(0f, prefs.volumeLimit / 100f); applyOutputVolume(); fire() }

    /** The sleep timer's fade-out scales the volume; 1 = untouched. */
    private var fade = 1f
    /** The levelling factor of the song that plays (see [Loudness]); 1 when the setting is off or the server gave no gain. */
    private var loud = 1f
    /** Tap-to-ear's swap: [swapFade] dips the sound for ~50 ms around the switch; [swapGain] keeps the lossless file as loud as the stream it took over from. */
    private var swapFade = 1f
    private var swapGain = 1f
    private var swappedPath: String? = null
    /** Back to a station after its adverts: the song goes on until the station is heard (4t6). */
    private var goesOnLoud = 1f
    @OptIn(UnstableApi::class)
    private val songGoesOn: SongGoesOn by lazy { SongGoesOn(ctx, exo, { DefaultMediaSourceFactory(DataSource.Factory { RoutingDataSource(cacheSource.createDataSource(), upstream.createDataSource()) }) },
        { Loudness.output(volume, fade * duck * micHold, goesOnLoud) }, { applyOutputVolume() }) }
    private fun applyOutputVolume() { exo.volume = Loudness.output(volume, fade * xfade * duck * micHold * swapFade * swapGain * songGoesOn.station, loud); quietLift() }
    /** A quiet song near full volume gets the rest from the phone's loudness effect (4x9): made the first time one needs it, off again for the others. */
    private var lift: android.media.audiofx.LoudnessEnhancer? = null
    private var liftOf = 0
    private var liftMb = 0
    private fun quietLift() {
        val session = exo.audioSessionId; val mb = if (exo.mediaItemCount > 0 && current?.let(LiveRadio::isLive) == true) 0 else Loudness.liftMb(volume, loud)
        if (mb == liftMb && (session == liftOf || mb == 0) || session <= 0) return
        try {
            if (session != liftOf) { lift?.release(); lift = null; liftOf = session }
            if (mb > 0) (lift ?: android.media.audiofx.LoudnessEnhancer(session).also { lift = it }).let { it.setTargetGain(mb); it.enabled = true } else lift?.enabled = false
        } catch (_: Exception) { lift = null }
        liftMb = mb
    }
    /** 0 while the mic listens and the DJ works on a request (owner, 25 Nov: "…"): the music is
     *  paused then too, and this keeps it silent even if something starts it (a car's play, a stream retry). Let go by itself after a minute. */
    private var micHold = 1f
    private val micUnhold = Runnable { holdForMic(false) }
    fun holdForMic(on: Boolean) {
        handler.removeCallbacks(micUnhold)
        if (on) handler.postDelayed(micUnhold, 60_000L)
        val v = if (on) 0f else 1f
        if (v != micHold) { micHold = v; applyOutputVolume() }
    }
    /** The car's line for a request ([MicTurn]: Listening…, Heard: "…" · Working…, the answer), shown in place of the artist; null when none. */
    var micLine: String? = null
        set(v) { if (field != v) { field = v; fire() } }
    private var note: String? = null
    private val clearNote = Runnable { if (micLine == note) micLine = null }
    /** A short message in the car's artist line for [MicTurn.RESULT_SHOW_MS] (a request that could not be done): the car has no other place for it. */
    fun carNote(text: String) { handler.removeCallbacks(clearNote); note = text; micLine = text; handler.postDelayed(clearNote, MicTurn.RESULT_SHOW_MS) }
    /** The fade between songs (see [FadeBetween]): 1 in the middle of a song. */
    private var xfade = 1f
    /** The music's level while the DJ speaks over it (see [DuckRamp], ticked by [DjPlayer]): 1 = untouched. */
    private var duck = 1f
    private val xfadeTick = object : Runnable {
        override fun run() {
            val secs = prefs.fadeSecs
            if (secs <= 0 || !exo.isPlaying) { if (xfade != 1f) { xfade = 1f; applyOutputVolume() }; return }
            val i = exo.currentMediaItemIndex; val q = queue
            // the neighbours in PLAY order (a shuffled queue is not played in list order)
            val flags = FadeBetween.flags(exo.previousMediaItemIndex.takeIf { it >= 0 }?.let { q.getOrNull(it) }, q.getOrNull(i), exo.nextMediaItemIndex.takeIf { it >= 0 }?.let { q.getOrNull(it) })
            val g = FadeBetween.gain(exo.currentPosition, durationMs, secs * 1000L, flags)
            if (Math.abs(g - xfade) > 0.01f || (g == 1f && xfade != 1f)) { xfade = g; applyOutputVolume() }
            handler.postDelayed(this, 150L)
        }
    }
    /** The setting was changed, or playback started: runs (or stops) the fade ticker. */
    fun applyFade() { handler.removeCallbacks(xfadeTick); if (prefs.fadeSecs > 0 && exo.isPlaying) handler.post(xfadeTick) else if (xfade != 1f) { xfade = 1f; applyOutputVolume() } }
    private fun levelFor(t: Track?): Float = Loudness.factor(t?.let { com.ipodemu.library.AudioFacts.of(it)?.gainDb } ?: Float.NaN, prefs.levelVolume)
    /** The setting was switched: the song that plays follows at once. */
    fun applyLeveling() { loud = levelFor(current); applyOutputVolume() }

    // ---- the AI DJ (docs/spec/ai-dj.md) -------------------------------------------------------------------------------------------
    // As a song starts, FLACie Web is asked about the song after it (POST /api/dj/next); a cue it sends is held for that song and said over its start
    // when the player gets there by itself (not a skip). The decisions are [DjCoordinator] (unit-tested), the voice is [DjPlayer]: a second player that is
    // never in the queue and never takes audio focus, ducking the music while it speaks. Needs FLACie Web and a Jellyfin sign-in; otherwise it is off.

    val dj = DjCoordinator()
    private var djVoice: DjPlayer? = null
    @OptIn(UnstableApi::class)
    private fun voice(): DjPlayer = djVoice ?: DjPlayer(ctx, upstream, prefs, onLevel = { level -> duck = level; applyOutputVolume() },
        // a song held back under a long line (DjTiming) starts again from its beginning; one the listener has moved on in is left alone
        // (only while it is still the held song: owner, 5 Nov, a bounce back to the song before)
        onRestart = { held, path -> if (DeferredSeek.stillMeant(path, current?.path) && exo.currentPosition < held + 3_000L) selfSeekTo(exo.currentMediaItemIndex, 0L) }, settings = { djSettings },
        onCaption = { c -> if (c != djCaption) { djCaption = c; com.ipodemu.player.DjStatus.now.speaks(c); fire() } }, songPath = { current?.path }).also { djVoice = it }
    /** The DJ is saying something now (a line or an answer): a conversation waits for it before listening again. */
    val djTalking: Boolean get() = djVoice?.speaking == true
    /** The DJ's words showing now (Settings → DJ → Captions), or null. */
    var djCaption: String? = null; private set
    private val djExec = java.util.concurrent.Executors.newSingleThreadExecutor { r -> Thread(r, "dj").also { it.isDaemon = true } }
    private val djWeb by lazy { com.ipodemu.library.FlacieWebClient(prefs) }
    /** The playlist the queue came from, as the DJ's playlist switch knows it (the Jellyfin playlist id, else the app's own); null when not a playlist. */
    var contextId: String? = null; private set
    /** Android Auto (or a car's own system) connected to the media session, counted by PlaybackService: the DJ's "Where" is then Android Auto. */
    var carControllers = 0
        set(v) { if (field != v) { val first = field == 0 && v > 0; field = v; if (v > 0) refreshDjSettingsSoon(); if (first) warmCarCovers(); djAsk(); fire() } }
    /** A car connected: the playlist tiles' covers are fetched now, so they are on the phone before the car asks (it waits 5 s for a picture, then keeps a
     *  placeholder, and the owner's playlists showed as grey squares). */
    private fun warmCarCovers() = kotlin.concurrent.thread(name = "car-covers", isDaemon = true, priority = Thread.MIN_PRIORITY) {
        try {
            val app = App.of(ctx)
            CarReady.covers(app) { k -> kotlinx.coroutines.runBlocking { app.art.load(k, priority = com.ipodemu.library.Priority.BACKGROUND) } }
        } catch (_: Exception) { }
    }
    val djSurface: DjSurface get() = if (carControllers > 0) DjSurface.AUTO else DjSurface.PHONE
    /** The server knows the account by its Jellyfin token: without FLACie Web and a Jellyfin sign-in the DJ is simply off. */
    val djAvailable: Boolean get() = prefs.flacieWebUrl.isNotBlank() && prefs.hasJellyfinAccount
    private var djCacheText: String? = null
    private var djCache = DjSettings()
    /** The DJ settings as the server last sent them (kept in Prefs); the defaults (off) before they were ever loaded. */
    val djSettings: DjSettings get() { val t = prefs.djSettings; if (t != djCacheText) { djCacheText = t; djCache = DjSettings.parseOrDefault(t) }; return djCache }
    /** Whether the DJ is on for this queue, here (car or phone): the state of the Now Playing and car buttons. */
    val djOn: Boolean get() = djAvailable && DjRules.effectiveOn(djSettings, djSurface, contextId, dj.queueDj)
    /** The DJ button (Now Playing, the car): on or off for this queue only, until something else is started. Returns the new state. */
    fun flipDj(): Boolean {
        val on = dj.flip(djOn)
        if (!on) djVoice?.clear()
        djAsk(); fire()
        return on
    }
    /** New settings from the server (this phone's Settings screen, or a fetch): the buttons follow and the next song is asked about again. */
    fun djSettingsChanged(s: DjSettings) {
        prefs.djSettings = s.toJson().toString()
        dj.forget(); djVoice?.ready(null, false)
        if (!djOn) djVoice?.clear()
        djAsk(); fire()
    }
    /** The person's DJ choice for a song (always introduce it, never talk over it, null: the usual rules): shown at once, saved on the server, and put
     *  back with [onFail]'s message when it can't be saved. */
    fun setDjSong(title: String, artist: String, choice: Boolean?, onFail: (String) -> Unit = {}) {
        val was = djSettings
        djSettingsChanged(DjRules.withSong(was, title, artist, choice))
        djExec.execute {
            val s = try { djWeb.saveDjSettings(DjRules.songPatch(title, artist, choice)) } catch (e: Exception) { handler.post { djSettingsChanged(was); onFail(e.message ?: "Couldn't reach FLACie Web") }; null } ?: return@execute
            handler.post { djSettingsFetched(s) }
        }
    }
    @Volatile private var djFetchedAt = 0L
    /** The cached settings are fetched again (in the background) when a queue starts and they are a few minutes old: they may have been changed on the web. */
    private fun refreshDjSettingsSoon() {
        val now = System.currentTimeMillis()
        if (!djAvailable || now - prefs.djSettingsAt < DJ_SETTINGS_FRESH_MS || now - djFetchedAt < DJ_SETTINGS_FRESH_MS) return
        djFetchedAt = now
        djExec.execute {
            val s = try { djWeb.djSettings() } catch (_: Exception) { null } ?: return@execute
            handler.post { djSettingsFetched(s) }
        }
    }
    /** Settings read from the server (a screen opened): kept, and acted on only when they differ from the cached ones. */
    fun djSettingsFetched(s: DjSettings) { if (s != djSettings) djSettingsChanged(s) else prefs.djSettings = s.toJson().toString() }
    /** A playlist made here got its Jellyfin id and its DJ switch moved to it ([s], AccountSync): a queue playing from it follows. */
    fun djPlaylistMoved(from: String, to: String, s: DjSettings) {
        if (contextId == from) { contextId = to; djSettingsChanged(s) } else djSettingsFetched(s)
    }
    /** How far into the song the last change of song left it (from the position discontinuity that comes just before the transition). */
    private var djLeftAt = -1L
    /** The song playing is being left with Next (here, in the car, on a headset or by the DJ): the one thing that counts as a skip (5a0). */
    private var leftByNext = false
    private var djLastPath: String? = null

    /** Asks the server about the song after the current one, unless it was asked already or the DJ is off here. Never blocks: the answer comes later. */
    /**
     * "Talk to the DJ" (the mic button, the car's voice search): only the recognised words go to FLACie Web, which understands them for this account;
     * the answer is carried out here and said in the DJ's one voice at the DJ volume ([DjPlayer.say]). [done] gets it on the main thread to show as a
     * toast (always: the voice may fail). A song being downloaded for it is played once it lands (asked every 5 s for 10 minutes).
     */
    /** Says [text] in the phone's own voice over whatever plays (the car's mic button telling what it needs: the car has no screen of the app's for it). */
    fun djSay(text: String) { try { voice().say(DjCue(text, text, null, true)) } catch (_: Exception) { } }

    /** One spoken request at a time, answered once and at once ([DjAskGate]); late or superseded answers are dropped (owner, 25 Nov). */
    private val askGate = DjAskGate()
    /** The requests go on threads of their own: on the DJ's one thread they queued behind its song lines (each up to 15 s on a weak signal). */
    private val askExec = java.util.concurrent.Executors.newCachedThreadPool { r -> Thread(r, "dj-ask").also { it.isDaemon = true } }
    /** True while an answer is carried out: its own new queue is not "the person started something else". */
    private var carryingOut = false
    /** The person moved on (pressed the mic again, gave up waiting): the request still waiting is dropped, and a song fetched for it is not played. */
    fun cancelAsk() { askGate.cancel() }

    fun askDj(text: String, search: Boolean = false, done: (DjAskAnswer) -> Unit = {}) {
        // on a live station its presenter takes requests: a skip, a song, more or less of something; anything else is the DJ's as ever
        if (onStation && !search) App.of(ctx).stations.ask(text) { said ->
            if (said == null) askOwnDj(text, false, done) else { djSay(said); done(DjAskAnswer(DjAskDo.NONE, said)) }
        } else askOwnDj(text, search, done)
    }
    private fun askOwnDj(text: String, search: Boolean, done: (DjAskAnswer) -> Unit) {
        val cur = current
        // the songs played lately, oldest first, so "more like this" and moods go by more than the one song (as the web sends)
        val recent = App.of(ctx).userData.recents.take(20).reversed()
        val body = DjAskAnswer.body(text, cur?.title, cur?.artist, djSurface, java.time.LocalDateTime.now().hour, search, recent, if (search) null else djScene())
        val ticket = askGate.begin()
        val askedAt = android.os.SystemClock.elapsedRealtime()
        fun carryOut(answer: DjAskAnswer, from: String) {
            val a = DjAskRunner.honest(askPlayer, answer)
            // named songs the library here has not heard of yet: looked for now, not at the next sync
            if (a !== answer) App.of(ctx).library.lookAgain()
            if (a.say.isNotBlank()) askGate.answerSaid()
            Diag.add("heard", "\"${text.take(120)}\" -> ${a.say.take(120)} ($from, ${android.os.SystemClock.elapsedRealtime() - askedAt} ms)")
            askedQuestion = null
            answerUntil = if (a.wantsReply) android.os.SystemClock.elapsedRealtime() + 60_000 else 0
            carryingOut = true
            val before = if (DjUndo.counts(a.allSteps)) djBefore(a.allSteps) else null
            try { DjAskRunner.run(askPlayer, a) } finally { carryingOut = false }
            if (before != null) djKeep(before)
            val phoneVoice = a.intent == OfflineAsk.INTENT
            if (a.say.isNotBlank() && (a.clip != null || a.deviceVoice || phoneVoice || a !== answer)) try { voice().say(DjCue(a.say, a.say, a.clip, a.deviceVoice || phoneVoice || a !== answer)) } catch (_: Exception) { }
            // an ask step's question the line did not already say: said in the phone's voice
            askedQuestion?.takeIf { !it.trim().equals(a.say.trim(), ignoreCase = true) }?.let { djSay(it) }
            done(a)
        }
        // FLACie Web can't be asked (no signal, or no answer in time): the phone understands "play X" itself, from its downloads when there is no signal
        fun onPhone(why: OfflineAsk.Why) = askExec.execute {
            val a = try { OfflineAsk.answer(text, why, offlineLib(), cur) } catch (e: Exception) { DjAskAnswer(DjAskDo.NONE, if (why == OfflineAsk.Why.NO_SIGNAL) "No signal." else "I couldn't reach the server.", intent = OfflineAsk.INTENT) }
            // in the search box's mic, words that play nothing fill the search
            val out = if (search && a.doThis == DjAskDo.NONE) DjAskAnswer(DjAskDo.SEARCH, "", intent = OfflineAsk.INTENT) else a
            handler.post { if (askGate.age(ticket) != null) carryOut(out, "phone, ${why.name.lowercase()}") else Diag.add("heard", "\"${text.take(60)}\": the phone's answer dropped (something else was asked)") }
        }
        if (!online()) { if (askGate.timedOut(ticket)) onPhone(OfflineAsk.Why.NO_SIGNAL); return }
        // the server has [DjAskGate.deadlineMs] (longer on a weak line); after that the phone answers and the server's answer is dropped when it comes
        val deadline = DjAskGate.deadlineMs(signal())
        fun why() = when (signal()) { SignalState.OFFLINE -> OfflineAsk.Why.NO_SIGNAL; SignalState.WEAK -> OfflineAsk.Why.WEAK_SIGNAL; SignalState.ONLINE -> OfflineAsk.Why.NO_SERVER }
        handler.postDelayed({
            if (askGate.timedOut(ticket)) {
                Diag.add("heard", "\"${text.take(60)}\": no answer from FLACie Web in ${deadline / 1000} s, the phone answers")
                onPhone(why())
            }
        }, deadline)
        askExec.execute {
            val a = try { djWeb.djAsk(body, deadline) } catch (e: Exception) { if (SignalMeter.lineFailure(e)) signalMeter.failed(); null }
            handler.post {
                when {
                    a == null -> if (askGate.timedOut(ticket)) onPhone(why())
                    askGate.answer(ticket) -> { carryOut(a, "server"); waitForFetch(a, ticket, done) }
                    else -> Diag.add("heard", "\"${text.take(60)}\": FLACie Web's answer came after ${android.os.SystemClock.elapsedRealtime() - askedAt} ms, too late, dropped")
                }
            }
        }
    }

    /** The phone's own lists, for [OfflineAsk] (read on a background thread). */
    private fun offlineLib(): OfflineAsk.Lib {
        val app = App.of(ctx); val src = AppBrowseSource(app)
        return object : OfflineAsk.Lib {
            override fun songs() = app.library.songs()
            override fun playlists() = src.playlists().map { (id, name) -> name to src.playlistTracks(id) }
            override fun favourites() = src.favorites()
            override fun isDownloaded(path: String) = app.offline.isDownloaded(path)
        }
    }

    /** A song the server is fetching for request [ticket]: played once it lands, at once when that is soon, else up next ([DjAskGate.landed]); not at all
     *  once something else was asked for or started. Asked every 5 s for 10 minutes, on its own thread. */
    private fun waitForFetch(a: DjAskAnswer, ticket: Int, done: (DjAskAnswer) -> Unit) {
        val artist = a.waitArtist ?: return; val title = a.waitTitle ?: return
        Thread({
            for (i in 0 until 120) {
                try { Thread.sleep(5_000) } catch (_: InterruptedException) { return@Thread }
                if (askGate.landed(ticket) == DjAskGate.Landed.DROP && a.waitAddTo == null) { Diag.add("heard", "\"$title\": no longer waited for (something else was asked or played)"); return@Thread }
                val landed = try { djWeb.djLanded(artist, title) } catch (_: Exception) { false }
                if (landed) {
                    // the phone's library learns of the song at its next sync; by title until then nothing is played
                    val t = App.of(ctx).library.let { it.findSong(title, artist) ?: it.findLoose(title, artist) }
                    // here on the server but not on the phone yet: Jellyfin's changes are fetched now, not at the next sync (owner, 12 Nov: the DJ said
                    // "…", then "…" a song later, and never played it)
                    if (t == null) App.of(ctx).library.lookAgain()
                    if (t != null) {
                        handler.post {
                            val how = askGate.landed(ticket)
                            if (how == DjAskGate.Landed.DROP) {
                                // something else plays by now: left alone, but the playlist it was asked into still gets it (4i7)
                                a.waitAddTo?.let { com.ipodemu.library.DjPlaylistEdits(App.of(ctx).userData).add(it, listOf(t.path)); done(DjAskAnswer(DjAskDo.NONE, "${t.title} is here. It's in $it.")) }
                                return@post
                            }
                            // "... and add it to pop (and shuffle pop)": added now it is here, then that playlist shuffled with it first
                            val list = a.waitAddTo
                            var order = listOf(t)
                            if (list != null) {
                                val ud = App.of(ctx).userData
                                com.ipodemu.library.DjPlaylistEdits(ud).add(list, listOf(t.path))
                                val lib = App.of(ctx).library.byPath()
                                val paths = ud.playlists.firstOrNull { it.name.trim().equals(list.trim(), ignoreCase = true) }?.paths.orEmpty()
                                order = DjAskRunner.landedOrder(t.path, paths, a.waitShuffle).mapNotNull { lib[it] }.ifEmpty { listOf(t) }
                            }
                            // a song that took a while is put up next, not cut in over whatever plays by then (owner, 25 Nov: "…")
                            val now = how == DjAskGate.Landed.PLAY_NOW || !hasQueue
                            carryingOut = true
                            try { if (now) play(order, 0, shuffle = false, context = if (list != null && a.waitShuffle) list else null) else addNext(t) } finally { carryingOut = false }
                            val msg = (if (now) "Here it is: ${t.title}, by ${t.artist}." else "${t.title} is here. It's up next.") + if (list != null) " It's in $list." else ""
                            // in the car the conversation is over by now: said, as nothing on a screen would be seen
                            if (carControllers > 0) djSay(msg)
                            done(DjAskAnswer(DjAskDo.NONE, msg))
                        }
                        return@Thread
                    }
                }
            }
            // ten minutes and still not here: said, rather than the DJ going quiet about it
            handler.post { if (askGate.landed(ticket) != DjAskGate.Landed.DROP) done(DjAskAnswer(DjAskDo.NONE, "Couldn't get $title in time, sorry. If it comes in later it'll be in your library.")) }
        }, "dj-ask-wait").apply { isDaemon = true }.start()
    }

    private val askPlayer = object : DjAskPlayer<Track> {
        override fun find(s: DjAskSong): Track? {
            val lib = App.of(ctx).library
            return DjAskRunner.resolve(s, { lib.byPath()[it] }, { f -> lib.songs().firstOrNull { it.filePath == f } }, { t, a, al -> lib.findSong(t, a, al) })
        }
        override fun play(list: List<Track>, title: String, shuffle: Boolean) = this@PlayerController.play(list, 0, shuffle = shuffle, context = title.ifBlank { null })
        // "more like this" / "less like this" send replace: what was up next goes, these take its place (the DJ agent, 25 Nov: the phone only added)
        override fun upNext(list: List<Track>, replace: Boolean) {
            // (on shuffle the songs still to come are not the ones after it in the list: 4i7)
            if (replace) clearUpNext()
            addNext(list)
        }
        override fun next() = this@PlayerController.next()
        override fun pause() = this@PlayerController.pause()
        override fun resume() = this@PlayerController.resume()
        override fun nudgeVolume(delta: Float) { volume = (volume + delta).coerceIn(0f, 1f) }
        override fun setDj(on: Boolean) { if (djAvailable && djOn != on) flipDj() }
        // the playlist steps go through the phone's own playlists, so they sync to FLACie Web as any edit does
        private fun edits() = com.ipodemu.library.DjPlaylistEdits(App.of(ctx).userData)
        override fun addToPlaylist(name: String, list: List<Track>) = edits().add(name, list.map { it.path })
        override fun removeFromPlaylist(name: String, list: List<Track>) = edits().remove(name, list.map { it.path })
        override fun createPlaylist(name: String, list: List<Track>) = edits().create(name, list.map { it.path })
        override fun renamePlaylist(name: String, to: String) = edits().rename(name, to)
        override fun ask(question: String) { askedQuestion = question }
        // by path, so a hundred hearts don't bring up a hundred messages: the DJ says it once
        override fun favourite(list: List<Track>, on: Boolean) {
            val ud = App.of(ctx).userData
            DjAskRunner.hearts(list, on, { ud.isFavorite(it) }) { ud.flipFavoriteQuietly(it) }
        }
        override fun station(kind: String, id: String, name: String) {
            val app = App.of(ctx)
            if (kind == "live") { app.stations.join(id); return }
            Thread({
                val web = com.ipodemu.library.FlacieWebClient(app.prefs)
                val (list, title) = if (kind == "dab") {
                    // your stations after it, so Next changes station as it does from the Radio page
                    val mine = try { web.radioSaved() } catch (_: Exception) { emptyList() }
                    val st = mine.firstOrNull { it.id == id } ?: try { web.radioLive(null, null, name).let { f -> f.firstOrNull { it.id == id } ?: f.firstOrNull { it.name.equals(name, true) } } } catch (_: Exception) { null }
                    (if (st == null) emptyList() else listOf(st) + mine.filter { it.id != st.id }).map { LiveRadio.asTrack(it, app.prefs.flacieWebUrl) } to "DAB radio"
                } else CarRadio.mixTracks(app, id) to CarText.mixName(id)
                handler.post { if (list.isEmpty()) app.ui.say("Couldn't start ${name.ifBlank { id }}. Try again in a minute.", warn = true) else this@PlayerController.play(list, 0, context = title) }
            }, "dj-station").apply { isDaemon = true }.start()
        }
        override fun control(what: String, arg: String): String? = djControl(what, arg)
        override fun control(step: DjAskStep): String? = djNamed(step)
        override fun setRepeat(mode: String) { prefs.repeat = when (mode) { "one" -> RepeatCycle.ONE; "off" -> RepeatCycle.OFF; else -> RepeatCycle.ALL }; applyModes() }
        override fun setShuffle(on: Boolean) { if (prefs.shuffle != on) { prefs.shuffle = on; applyModes() } }
        override fun reshuffle(fromStart: Boolean) = this@PlayerController.reshuffle(fromStart)
    }

    /** What is coming up, the page open and whether it is paused, for the DJ (4q8, the web's PlayerState.SceneNow). */
    private fun djScene(): DjPhoneScene {
        val app = App.of(ctx)
        val next = if (interceptor != null) emptyList() else upNext(DjPhoneScene.MOST).mapNotNull { app.library.jellyfinIdOf(it.second) }
        return DjPhoneScene(next, try { app.ui.pageNow?.invoke() } catch (_: Exception) { null }, current != null && !wantsToPlay)
    }

    /** The controls about one song coming up or one page by its name; any other is [djControl]'s. */
    private fun djNamed(step: DjAskStep): String? {
        val app = App.of(ctx); val song = step.songs.firstOrNull()?.let(askPlayer::find)
        when (step.title) {
            "queueremove", "queuemove" -> {
                if (!canEditQueue) return "I can't change this queue from here."
                val coming = upNext(exo.mediaItemCount)
                val at = song?.let { s -> coming.firstOrNull { it.second.path == s.path } ?: coming.firstOrNull { it.second.matchKey == s.matchKey } }?.first ?: return "That one isn't coming up any more."
                if (step.title == "queueremove") removeAt(at)
                else moveUpNext(at, when (step.playlist.substringBefore(' ')) { "top" -> QueueEdit.Step.TOP; "up" -> QueueEdit.Step.UP; "down" -> QueueEdit.Step.DOWN; else -> QueueEdit.Step.LAST })
                return null
            }
            "open" -> if ('/' in step.playlist) {
                val page = step.playlist.substringBefore('/'); val name = Uri.decode(step.playlist.substringAfter('/'))
                val id = when (page) {
                    "playlist" -> app.userData.playlists.firstOrNull { it.name.trim().equals(step.say.trim(), true) }?.id ?: return "That playlist isn't on this phone yet."
                    "album" -> song?.albumKey ?: return "That album isn't on this phone yet."
                    "artist" -> song?.let { t -> t.albumArtist.ifEmpty { t.artist } } ?: name
                    "genre" -> app.library.genres().firstOrNull { it.name.equals(name, true) }?.name ?: name
                    "search" -> name
                    else -> return "I can't do that one here."
                }
                app.ui.djPage = "$page/$id"
                return null
            }
        }
        return djControl(step.title, step.playlist)
    }

    // ---- "undo that" (4q8, the web's PlayerUndo) -------------------------------------------------------------------------------------------
    // The player, the playlists and the hearts as they were before the DJ's last answers: this phone only, the last few, nothing written down.
    private class DjBefore(val steps: List<DjAskStep>, val dials: DjDials, val queue: DjQueueWas<String>, val tracks: List<Track>, val dj: Boolean, val captions: Boolean,
                           val lists: Map<String, com.ipodemu.library.DjPlaylistEdits.Was>, val hearts: List<Pair<Track, Boolean>>, val stars: Pair<Track, Int>?) {
        var dialsAfter: DjDials = dials; var queueAfter: DjQueueWas<String> = queue; var listsAfter: Map<String, com.ipodemu.library.DjPlaylistEdits.Was> = lists
        fun did(vararg what: DjAskDo) = steps.any { it.doThis in what }
        fun did(vararg control: String) = steps.any { it.doThis == DjAskDo.CONTROL && it.title in control }
        val editsLists get() = did(DjAskDo.ADDTOPLAYLIST, DjAskDo.REMOVEFROMPLAYLIST, DjAskDo.CREATEPLAYLIST, DjAskDo.RENAMEPLAYLIST) || did("deleteplaylist")
    }
    private val djDone = ArrayList<DjBefore>()
    private fun djDials() = DjDials(prefs.repeat, volume, speed, prefs.autoplay, prefs.levelVolume, prefs.privateUntil, prefs.fadeSecs, sleepMode, sleepEndsAt, prefs.eq, prefs.eqBands)
    private fun djQueueNow(tracks: List<Track> = queueTracks()) = DjQueueWas(tracks.map { it.path }, playOrderNow().toList(), queueIndex, positionMs, wantsToPlay, prefs.shuffle, onStation || liveNow, contextName, contextId)

    private fun djBefore(steps: List<DjAskStep>): DjBefore {
        val ud = App.of(ctx).userData; val tracks = queueTracks()
        val hearted = steps.filter { it.doThis == DjAskDo.FAVOURITE || it.doThis == DjAskDo.UNFAVOURITE }.flatMap { it.songs }.mapNotNull(askPlayer::find).distinctBy { it.path }
        val rated = current?.takeIf { steps.any { s -> s.doThis == DjAskDo.CONTROL && s.title == "rate" } }
        return DjBefore(steps, djDials(), djQueueNow(tracks), tracks, djOn, djSettings.captions, com.ipodemu.library.DjPlaylistEdits(ud).now(), hearted.map { it to ud.isFavorite(it) }, rated?.let { it to ud.rating(it) })
    }
    private fun djKeep(b: DjBefore) {
        b.dialsAfter = djDials(); b.queueAfter = djQueueNow(); if (b.editsLists) b.listsAfter = com.ipodemu.library.DjPlaylistEdits(App.of(ctx).userData).now()
        djDone.add(b); if (djDone.size > DjUndo.MOST) djDone.removeAt(0)
    }

    /** Puts back what the DJ did last; the answer says what was put back, or that there was nothing. */
    private fun undoDj(): String {
        val ud = App.of(ctx).userData
        while (djDone.isNotEmpty()) {
            val b = djDone.removeAt(djDone.lastIndex); val said = ArrayList<String>()
            if (b.editsLists) said += com.ipodemu.library.DjPlaylistEdits(ud).putBack(b.lists, b.listsAfter)
            for ((t, on) in b.hearts) if (ud.isFavorite(t) != on) { ud.flipFavoriteQuietly(t); said += if (on) "${t.title} is back in your liked songs." else "${t.title} is out of your liked songs again." }
            b.stars?.let { (t, n) -> if (ud.rating(t) != n) { ud.setRating(t, n); said += "The stars are as they were." } }
            if (undoPlayer(b)) said += "It's how it was."
            if (said.isNotEmpty()) { fire(); return said.distinct().take(3).joinToString(" ") }
        }
        return "There's nothing of mine to undo."
    }

    private fun undoPlayer(b: DjBefore): Boolean {
        val were = b.dials; val left = b.dialsAfter; val now = djDials(); var did = false
        if (DjUndo.mine(were.repeat, left.repeat, now.repeat)) { prefs.repeat = were.repeat; applyModes(); did = true }
        if (DjUndo.mine(were.volume, left.volume, now.volume)) { volume = were.volume; did = true }
        // (another song has its own speed: only one that was asked for is put back)
        if (b.did("speed") && DjUndo.mine(were.speed, left.speed, now.speed)) { setSpeed(were.speed); did = true }
        if (DjUndo.mine(were.autoplay, left.autoplay, now.autoplay)) { prefs.autoplay = were.autoplay; did = true }
        if (DjUndo.mine(were.level, left.level, now.level)) { prefs.levelVolume = were.level; applyLeveling(); did = true }
        if (DjUndo.mine(were.fade, left.fade, now.fade)) { prefs.fadeSecs = were.fade; applyFade(); did = true }
        if (DjUndo.mine(were.privateUntil, left.privateUntil, now.privateUntil)) { prefs.privateUntil = were.privateUntil; did = true }
        if (DjUndo.mine(were.eq to were.eqBands, left.eq to left.eqBands, now.eq to now.eqBands)) { prefs.eq = were.eq; prefs.eqBands = were.eqBands; applyEq(); did = true }
        if (DjUndo.mine(were.sleep to were.sleepEndsAt, left.sleep to left.sleepEndsAt, now.sleep to now.sleepEndsAt)) { putSleepBack(were); did = true }
        if (b.did("captions") && djSettings.captions != b.captions) { djControl("captions", if (b.captions) "on" else "off"); did = true }
        // the station the DJ tuned in to holds the player: left first. A Jam or another device's queue is not this phone's to put back
        val tuned = b.did(DjAskDo.STATION)
        val plan = if (interceptor != null && !(tuned && onStation)) DjUndo.Queue.LEAVE else DjUndo.queue(b.queue, b.queueAfter, djQueueNow(), tuned)
        if (plan != DjUndo.Queue.LEAVE) { if (onStation) App.of(ctx).stations.leave(); putQueueBack(b, plan); did = true }
        else if (b.did("seek", "skip") && current?.path == b.queue.current && current != null && !liveNow && !onStation) { seekTo(b.queue.atMs); did = true }
        if (b.did(DjAskDo.DJON, DjAskDo.DJOFF) && djAvailable && djOn != b.dj) { flipDj(); did = true }
        if (b.did(DjAskDo.PAUSE) && b.queue.playing && !wantsToPlay && hasQueue) { resume(); did = true }
        else if (b.did(DjAskDo.RESUME) && !b.queue.playing && wantsToPlay) { pause(); did = true }
        return did
    }

    private fun putSleepBack(were: DjDials) {
        val now = android.os.SystemClock.elapsedRealtime()
        when {
            were.sleep == SleepMode.END_OF_TRACK -> setSleepEndOfTrack()
            were.sleep == SleepMode.END_OF_ALBUM -> setSleepEndOfAlbum()
            were.sleep == SleepMode.MINUTES && were.sleepEndsAt > now -> {
                setSleepTimer(((were.sleepEndsAt - now + 59_999L) / 60_000L).toInt())
                sleepEndsAt = were.sleepEndsAt; prefs.sleepEndsAtWall = System.currentTimeMillis() + (were.sleepEndsAt - now)
            }
            else -> setSleepTimer(0)
        }
    }

    private fun putQueueBack(b: DjBefore, plan: DjUndo.Queue) {
        val q = b.queue; val play = q.playing || wantsToPlay || b.did(DjAskDo.PAUSE)
        settleBurst()
        prefs.shuffle = q.shuffle
        when (plan) {
            DjUndo.Queue.LEAVE -> return
            DjUndo.Queue.CLEAR -> { clearQueue(); applyModes(); return }
            DjUndo.Queue.JUMP -> { exo.seekTo(q.index, q.atMs); fire(); return }
            DjUndo.Queue.AROUND -> {
                val cur = exo.currentMediaItemIndex
                quietTransition = true
                try {
                    if (cur + 1 < exo.mediaItemCount) exo.removeMediaItems(cur + 1, exo.mediaItemCount)
                    if (cur > 0) exo.removeMediaItems(0, cur)
                    if (q.index > 0) exo.addMediaItems(0, b.tracks.subList(0, q.index).map(::item))
                    if (q.index + 1 < b.tracks.size) exo.addMediaItems(q.index + 1, b.tracks.subList(q.index + 1, b.tracks.size).map(::item))
                } finally { quietTransition = false }
            }
            DjUndo.Queue.START -> playFrom(b.tracks, q.index, q.atMs, paused = !play)
        }
        // the old order as it was, not a new shuffle (applyModes makes one when shuffle goes on)
        exo.shuffleModeEnabled = q.shuffle
        if (q.shuffle) setShuffleOrderQuiet(q.order.toIntArray())
        applyModes()
        contextName = q.context; contextId = q.contextId
        edited()
    }

    /** Works one of the controls for the DJ (FLACie.Core's DjControls; the web's is PlayerState.ControlAsync): what to say besides the DJ's own line, or null. */
    private fun djControl(what: String, arg: String): String? {
        val app = App.of(ctx); val n = arg.toFloatOrNull() ?: 0f; val cur = current; val live = liveNow || onStation
        fun later(work: () -> Unit) { Thread({ try { work() } catch (_: Exception) { handler.post { djSay("I couldn't reach the server for that.") } } }, "dj-control").apply { isDaemon = true }.start() }
        when (what) {
            "sleep" -> when (arg) { "off" -> setSleepTimer(0); "song" -> setSleepEndOfTrack(); "album" -> setSleepEndOfAlbum(); else -> setSleepTimer(n.toInt()) }
            "speed" -> if (live) return "That only works on a song: this is live." else setSpeed(when (arg) { "+" -> speed + .25f; "-" -> speed - .25f; else -> n })
            "volume" -> if (arg == "back") { if (volume <= 0f) volume = djVolumeWas.takeIf { it > 0f } ?: .5f } else { if (volume > 0f) djVolumeWas = volume; volume = (n / 100f).coerceIn(0f, 1f) }
            "seek", "skip" -> if (live) return "This is live, so it can't be moved along." else if (cur == null) return "Nothing's playing." else if (what == "seek") seekTo((n * 1000).toLong()) else skipBy((n * 1000).toLong())
            "previous" -> { if (!live && exo.hasPreviousMediaItem() && interceptor == null) exo.seekToPreviousMediaItem() else prev() }
            "whatsnext" -> return if (cur == null) "Nothing's playing." else upNext(1).firstOrNull()?.second?.let { "Next is ${it.title}, by ${it.artist}." } ?: "Nothing's lined up after this."
            "clearqueue" -> clearUpNext()
            "fade" -> { prefs.fadeSecs = n.toInt().coerceIn(0, 12); applyFade(); fire() }
            "undo" -> return undoDj()
            "autoplay" -> { prefs.autoplay = arg == "on"; fire() }
            "private" -> { prefs.privateUntil = PrivateSession.until(arg == "on"); fire() }
            "level" -> { prefs.levelVolume = arg == "on"; applyLeveling() }
            "eq" -> { val b = DjEq.bands(arg, SharedEq.read(prefs.eqBands)); prefs.eqBands = SharedEq.write(b); prefs.eq = SharedEq.nameOf(b); applyEq() }
            "captions" -> later { val s = djWeb.saveDjSettings(org.json.JSONObject().put("captions", arg == "on")); handler.post { djSettingsChanged(s) } }
            "deleteplaylist" -> app.userData.playlists.firstOrNull { it.name.equals(arg, true) }?.let { app.userData.deletePlaylist(it.id) }
            "rate" -> if (cur == null || live) return "Stars are for songs, not the radio." else app.userData.setRating(cur, arg.toIntOrNull() ?: 0)
            "offline" -> {
                val (songs, name) = if (arg == "song") listOfNotNull(cur?.takeIf { !live }) to (cur?.title ?: "") else app.userData.playlists.firstOrNull { it.name.equals(arg, true) }
                    ?.let { pl -> val by = app.library.byPath(); pl.paths.mapNotNull { by[it] } to pl.name } ?: (emptyList<Track>() to arg)
                if (songs.isEmpty()) return if (arg == "song") "Play a song first." else "I couldn't find $arg."
                val added = app.offline.keep(songs, com.ipodemu.library.offline.OfflineReason.MANUAL)
                return if (added == 0) "$name is on your phone already." else if (songs.size == 1) "Keeping $name on your phone." else "Keeping $name on your phone: $added ${if (added == 1) "song" else "songs"} to fetch."
            }
            "savestation" -> {
                val id = cur?.takeIf { liveNow }?.let { LiveRadio.idOf(it.path) } ?: return "That's for DAB radio: play a station first."
                later { djWeb.setRadioSaved(id, true); handler.post { djSay("${cur.title} is in your stations.") } }
            }
            "jam" -> when (com.ipodemu.player.DjPages.jam(arg, app.jam.inJam)) { "leave" -> app.jam.leave(); "start" -> { app.jam.start(); app.ui.djPage = "jam" }; else -> app.ui.djPage = "jam" }
            "device" -> moveForDj(app, arg)
            "open" -> when {
                cur == null && arg in DJ_NEEDS_SONG -> return "Nothing's playing yet."
                live && arg in listOf("artist", "album", "share", "remix") -> return "That needs one of your songs, not the radio."
                arg == "mini" -> return "The phone's mini player is its notification and its widget."
                else -> app.ui.djPage = arg
            }
            else -> return "I can't do that one here."
        }
        return null
    }
    private val DJ_NEEDS_SONG = setOf("lyrics", "visualisers", "queue", "info", "player", "artist", "album", "share", "remix")
    private var djVolumeWas = 0f

    /** "Play this on the kitchen speaker" / "play it here": asks Jellyfin which devices are on, then moves the song and says where it went. */
    private fun moveForDj(app: App, arg: String) {
        app.connect.loadSessions().invokeOnCompletion { handler.post {
            val others = app.connect.sessions.filter { !it.isSelf }
            if (arg == "here") { others.firstOrNull { it.itemId != null && !it.paused }?.let { app.connect.takeOver(it) } ?: resume(); return@post }
            val can = others.filter { it.controllable }
            val to = DjEq.device(can, arg) { it.device + " " + it.client }
            when {
                to == null && can.isEmpty() -> djSay("I can't see any other devices just now. Open FLACie on it first.")
                to == null -> djSay("I can't see $arg. There's ${can.map { it.device }.distinct().take(3).joinToString(" and ")}.")
                current == null || liveNow || onStation -> djSay("Play one of your songs first, then I can move it.")
                else -> { app.connect.sendTo(to); djSay("Playing on ${to.device}.") }
            }
        } }
    }

    /** Takes everything after the song playing out of the queue; the song plays on (the web's ClearUpNext). */
    fun clearUpNext() {
        val cur = exo.currentMediaItemIndex
        if (cur < 0 || !canEditQueue) return
        quietTransition = true
        try {
            if (cur + 1 < exo.mediaItemCount) exo.removeMediaItems(cur + 1, exo.mediaItemCount)
            // shuffled, the songs before it in the list can still be ahead of it in the order
            if (exo.shuffleModeEnabled && cur > 0) exo.removeMediaItems(0, cur)
        } finally { quietTransition = false }
        edited()
    }

    /**
     * "Shuffle again" (9 Dec, owner): the same songs in a new order, nothing added or taken away. The song playing keeps playing and only what comes
     * after it moves; [fromStart] ("…") is a new order from the first song, which then plays.
     */
    /** When a press last turned shuffle on; a second press within [SHUFFLE_TWICE_MS] is "shuffle from the start" (owner, 9 Dec). */
    private var shuffleOnAt = 0L

    /**
     * The shuffle button. Off to on: the song playing keeps playing and what comes after it is shuffled. Pressed again within [SHUFFLE_TWICE_MS]:
     * a new order from the first song (shuffle stays on). Pressed later: shuffle off.
     */
    fun pressShuffle(nowMs: Long = android.os.SystemClock.elapsedRealtime()) {
        if (prefs.shuffle && shuffleOnAt > 0 && nowMs - shuffleOnAt <= SHUFFLE_TWICE_MS) { shuffleOnAt = 0; reshuffle(fromStart = true); return }
        prefs.shuffle = !prefs.shuffle; applyModes()
        shuffleOnAt = if (prefs.shuffle) nowMs else 0
    }

    /** Each queue index's shuffle weight from the phone's own plays and skips (ShuffleLean); every song kept, the skipped ones tending later. */
    /** The shuffle rules told to the DJ (queue item 14), fetched on each account sync; none until then. */
    @Volatile var shuffleRules = ShuffleRules()

    /** [order] with everything after its first [keep] songs put in the shuffle rules' order (as is when there are none). */
    private fun ruled(order: IntArray, keep: Int, track: (Int) -> Track?): IntArray {
        val r = shuffleRules
        if (!r.orders || order.size <= keep + 1) return order
        val fav = { i: Int -> track(i)?.let { t -> try { App.of(ctx).userData.isFavorite(t) } catch (_: Exception) { false } } == true }
        return order.take(keep).toIntArray() + r.order(order.drop(keep), { i -> track(i)?.artist.orEmpty() }, fav).toIntArray()
    }

    private fun lean(track: (Int) -> Track?): (Int) -> Double {
        val plays = try { val l = App.of(ctx).userData.playLog; synchronized(l) { l.toList() } } catch (_: Exception) { emptyList() }
        if (plays.isEmpty()) return { 1.0 }
        val scores = ShuffleLean.scores(plays, System.currentTimeMillis())
        return { i -> track(i)?.let { t -> ShuffleLean.weight(scores[t.matchKey]) } ?: 1.0 }
    }

    fun reshuffle(fromStart: Boolean) {
        val n = exo.mediaItemCount
        if (n == 0 || !canEditQueue) return
        if (!prefs.shuffle) { prefs.shuffle = true; applyModes() }
        if (fromStart) {
            val order = ruled(ShuffleLean.order((0 until n).toList(), lean(::trackAt)).toIntArray(), 0, ::trackAt)
            setShuffleOrderQuiet(order)
            exo.seekTo(order[0], 0)
            return
        }
        val now = playOrderNow(); val cur = exo.currentMediaItemIndex
        val at = now.indexOf(cur)
        if (at < 0) return
        setShuffleOrderQuiet(ruled(now.take(at + 1).toIntArray() + ShuffleLean.order(now.drop(at + 1), lean(::trackAt)).toIntArray(), at + 1, ::trackAt))
    }
    /** The question of an ask step in the answer being carried out; said only if the answer's own line was not it. */
    private var askedQuestion: String? = null
    /** Until when a voice request of the car or the assistant is the answer to what the DJ asked. */
    private var answerUntil = 0L

    private fun djAsk() {
        if (!hasQueue || !exo.playWhenReady) return
        // live radio has its own presenters: the DJ never talks over a station (owner, 13 Dec: "…")
        if (current?.let(LiveRadio::isLive) == true) return
        // a skip burst: asked once it settles (commitBurst)
        if (burstTarget >= 0) return
        val cur = current
        // in a Jam the group drives playback; with Repeat one the song after this one is this one again
        if (!djOn || interceptor != null) noteDjQuiet(cur)
        val next = if (djOn && interceptor == null && exo.repeatMode != Player.REPEAT_MODE_ONE) upNext(1).firstOrNull()?.second else null
        // a station next (after an ad break's song) has its own line, and no DJ's
        if (cur == null || next == null || LiveRadio.isLive(next)) { if (dj.pendingPath != null) dj.forget(); djVoice?.ready(null, false); return }
        // asked only in the song's last 30 s (DjCoordinator.askInMs), so a song skipped before then costs nothing; looked at again when the time comes
        handler.removeCallbacks(djAskLater)
        // timed by the file playing, not its tags: the owner's songs said 3:20 and ended at 41 s, so the "…" never came and nothing was asked
        val known = exo.duration > 0L
        val raw = DjCoordinator.askInMs(DjCoordinator.lengthMs(cur.durationMs, exo.duration), exo.currentPosition, speed, djLead.leadMs)
        // the player does not know the length yet: looked at again in a few seconds
        val wait = if (!known && raw > 0L) minOf(raw, 3_000L) else raw
        if (wait > 0L) {
            if (dj.pendingPath != null && dj.pendingPath != next.path) dj.forget()
            handler.postDelayed(djAskLater, wait)
            val note = cur.path + "|" + next.path
            if (known && djWaitNoted != note) { djWaitNoted = note; Diag.add("dj", "asks about \"${next.title}\" in ${wait / 1000} s (near the end of \"${cur.title}\")") }
            return
        }
        val ticket = dj.ask(listOf(cur.path, next.path, djSurface.wire, contextId ?: "").joinToString("\n"))
        if (ticket < 0) return
        djVoice?.ready(null, false)
        val now = java.time.LocalDateTime.now()
        val loved = try { App.of(ctx).userData.isFavorite(next) } catch (_: Exception) { false }
        val body = dj.request(djSurface, DjSong.of(next), DjSong.of(cur), contextId, now.hour, DjCoordinator.weekday(now.dayOfWeek), loved).toString()
        val nextPath = next.path
        val askedAt = djLead.asked()
        val prevTitle = cur.title; val prevArtist = cur.artist
        djExec.execute {
            var why = ""
            // waited for as long as the song leaves (it was 10 s: on a weak line the server's line came later, and the phone's offline voice took over
            // "randomly" with no warning; owner, 9 Dec)
            var cue = try { djWeb.djNext(body, DjNextWait.readMs(djLead.leadMs)) } catch (e: Exception) { why = e.message ?: e.javaClass.simpleName; if (SignalMeter.lineFailure(e)) signalMeter.failed(); null }
            // a slow server is asked earlier next time; one that never answered counts as slow too
            if (cue != null || why.isNotEmpty()) djLead.answered(askedAt)
            if (cue != null && offlineVoiceSaid) { offlineVoiceSaid = false; Diag.add("dj", "FLACie Web answered again: the DJ's own voice is back") }
            // FLACie Web couldn't be reached (no signal, the server down): the phone's own short line in its own voice, every other song (owner, 3 Dec),
            // and the first time in a stretch it says why, on the screen and out loud (owner, 9 Dec: "…")
            if (cue == null && DjNextWait.useOfflineLine(why)) cue = OfflineDjLine.cue(prevTitle, prevArtist, next.title, next.artist, offlineDjCount++)?.let { c ->
                why = "offline: the phone's own line"
                if (offlineVoiceSaid) c else {
                    offlineVoiceSaid = true
                    val sig = signal()
                    val note = SignalText.djOfflineVoice(sig)
                    handler.post { Diag.add("dj", note); carNote(note); sayLine(note, sig) }
                    val spoken = SignalText.djOfflineSpoken(sig) + " " + c.text
                    c.copy(text = spoken, caption = spoken)
                }
            }
            // Data saver pinned: no voice clips over the network, the phone's voice says the line
            if (cue != null && cue.clip != null && cue.backup && dataSaver) cue = cue.copy(clip = null)
            handler.post {
                val kept = dj.accept(ticket, nextPath, cue)
                // the DJ's steps in the log (owner, 6 Nov: "…"): asked, answered, said or dropped, and why
                Diag.add("dj", if (cue == null) "no line for \"${next.title}\" (${why.ifEmpty { "the server had none" }}, ${djLead.asked() - askedAt} ms)"
                    else "line for \"${next.title}\": ${if (cue.clip != null) "voice clip" else if (cue.backup) "phone voice" else "words only"}${if (kept) "" else ", too late (another song came first)"}")
                if (kept && cue != null) voice().ready(cue.clip, cue.backup)
            }
        }
    }

    private val djAskLater = Runnable { djAsk() }
    /** The DJ said why it uses the phone's voice, in this stretch without FLACie Web (said again after the server has answered). */
    @Volatile private var offlineVoiceSaid = false
    /** How many offline lines were considered ([OfflineDjLine]: every other song). */
    @Volatile private var offlineDjCount = 0
    private var djWaitNoted: String? = null
    private val djLead = DjLead()

    /** A new song: the cue held for it is said if the player got there by itself; anything still being said stops. Then the next song is asked about. */
    private fun djChanged(t: Track?, reason: Int) {
        val path = t?.path
        // a metadata-only swap of the same song (a cover arrived, the data saver) is no change: a line being said carries on
        if (reason == Player.MEDIA_ITEM_TRANSITION_REASON_PLAYLIST_CHANGED && path != null && path == djLastPath) return
        djLastPath = path
        val change = when (reason) {
            Player.MEDIA_ITEM_TRANSITION_REASON_AUTO -> DjCoordinator.Change.AUTO
            Player.MEDIA_ITEM_TRANSITION_REASON_SEEK -> DjCoordinator.Change.SKIP
            Player.MEDIA_ITEM_TRANSITION_REASON_REPEAT -> DjCoordinator.Change.REPEAT
            else -> DjCoordinator.Change.NEW_QUEUE
        }
        val byNext = leftByNext; leftByNext = false
        val left = if (byNext) djLeftAt else -1L; djLeftAt = -1L
        if (t != null && t.path in autoplayPaths) Diag.add("queue", "\"${t.title}\" is one Autoplay added, not from ${contextName?.let { "\"$it\"" } ?: "the queue started"} (${change.name.lowercase()})")
        val before = djLastPlayed; djLastPlayed = t
        val afterSkips = djSettings.talkAfterSkips
        val cue = dj.changed(change, path, left, afterSkips)
        if (t != null && djOn) Diag.add("dj", "\"${t.title}\" started (${change.name.lowercase()}): ${when { cue == null -> "no line ready for it"; !exo.playWhenReady -> "paused, so nothing said"; else -> "the DJ says its line" }}")
        if (cue != null && djOn && exo.playWhenReady) voice().say(cue, exo.currentPosition) else djVoice?.stop()
        // Next with "Talk after skips" on and no line ready for this song (it was not the one coming next): asked now, said if it comes in time
        if (cue == null && change == DjCoordinator.Change.SKIP && afterSkips && t != null && adBreak.back == null && djOn && exo.playWhenReady) djAskNow(t, before, byNext)
        djAsk()
    }

    /** The song played before the current one, for a line asked for after a skip. */
    private var djLastPlayed: Track? = null

    /** A song reached by a skip that nobody asked about: the DJ is asked now, and its line said only while this is still the song playing, it is
     *  still early in it and no more than [DjCoordinator.SKIP_WAIT_MS] went by (a quicker skip drops it, so lines never pile up). As on the web. */
    private fun djAskNow(t: Track, before: Track?, byNext: Boolean) {
        val now = java.time.LocalDateTime.now()
        val loved = try { App.of(ctx).userData.isFavorite(t) } catch (_: Exception) { false }
        val day = DjCoordinator.weekday(now.dayOfWeek)
        val ask = if (byNext) dj.skipRequest(djSurface, DjSong.of(t), before?.let(DjSong::of), contextId, now.hour, day, loved) else dj.request(djSurface, DjSong.of(t), null, contextId, now.hour, day, loved)
        djSayWhenAnswered(t, ask.toString(), DjCoordinator.SKIP_WAIT_MS)
    }

    /** A new queue was started from the playlist or album [name]: the DJ is asked about its first song now, "Shuffling Pop... starting with
     *  Firework, Katy Perry", said over the start of that song if it comes within [DjCoordinator.QUEUE_WAIT_MS]. Once per queue, from [play] only. */
    /** Why the DJ says nothing over [t], in the log once per song (owner, 6 Nov: "…" in the car). */
    private var djQuietFor: String? = null
    private fun noteDjQuiet(t: Track?) {
        if (t == null || djQuietFor == t.path) return
        djQuietFor = t.path
        val s = djSettings
        val why = when {
            !djAvailable -> "no FLACie Web account on this phone"
            interceptor != null -> "a Jam or another device is playing"
            else -> "off (${djSurface.wire}: DJ ${if (s.enabled) "on" else "off"}, here ${if (s.on(djSurface)) "on" else "off"}, this list ${contextId?.let { s.playlists[it] } ?: "-"}, this queue ${dj.queueDj ?: "-"})"
        }
        Diag.add("dj", "\"${t.title}\": no DJ, $why")
    }

    private fun djQueueStart(first: Track, name: String) {
        if (!djOn || interceptor != null || LiveRadio.isLive(first)) { noteDjQuiet(first); return }
        val now = java.time.LocalDateTime.now()
        val loved = try { App.of(ctx).userData.isFavorite(first) } catch (_: Exception) { false }
        djSayWhenAnswered(first, dj.queueStartRequest(djSurface, DjSong.of(first), contextId, name, prefs.shuffle, now.hour, DjCoordinator.weekday(now.dayOfWeek), loved).toString(), DjCoordinator.QUEUE_WAIT_MS)
    }

    private fun djSayWhenAnswered(t: Track, body: String, waitMs: Long) {
        val askedAt = android.os.SystemClock.uptimeMillis(); val answers = askGate.said
        // "Device voice": the engine starts while the line is asked for, so the session's first line is not lost to its waking up
        if (djSettings.deviceVoice) try { voice().wake() } catch (_: Exception) { }
        djExec.execute {
            var why = ""
            val cue = try { djWeb.djNext(body) } catch (e: Exception) { why = e.message ?: e.javaClass.simpleName; null }
            val took = android.os.SystemClock.uptimeMillis() - askedAt
            if (cue == null) { Diag.add("dj", "no line for \"${t.title}\" (${why.ifEmpty { "the server had none" }}, $took ms)"); return@execute }
            handler.post {
                val late = android.os.SystemClock.uptimeMillis() - askedAt > waitMs
                val say = !late && current?.path == t.path && djOn && exo.playWhenReady && djVoice?.speaking != true && askGate.said == answers && !LiveRadio.isLive(t)
                Diag.add("dj", "line for \"${t.title}\" in $took ms: " + when {
                    say -> "the DJ says it"; late -> "too late"; current?.path != t.path -> "another song is playing"; djVoice?.speaking == true || askGate.said != answers -> "the DJ is already talking"; else -> "the DJ is off or paused" })
                if (say) voice().say(cue, exo.currentPosition)
            }
        }
    }

    /** Which seeks inside a song are the listener's (they stop a line being said) and which the player's own (see [SeekOrigin]). */
    private val seekOrigin = SeekOrigin()
    /** A seek the player makes by itself (a long item's place, the data saver, a retry): a line being said carries on. The mark goes when this turn of
     * the main loop ends, so one the player never reported cannot swallow a later seek of the listener's. */
    /**
     * Tap-to-ear: the lossless [file] has landed while its [stream] plays. Lined up by [LosslessSwap] off the main thread; a strong match takes over at the same
     * spot with a short equal-power dip, a weak one (another version) changes nothing and the file plays next time.
     */
    fun swapToLossless(stream: Track, file: Track) {
        if (current?.path != stream.path) return
        // the same keys the player's own reads send (see the data source above): FLACie Web's token, the file mover's key, or Jellyfin's
        fun headersFor(u: String): Map<String, String> = when {
            ServerUrl.under(u, prefs.flacieWebUrl.trimEnd('/') + "/api") -> mapOf("X-Emby-Token" to prefs.accountToken, "X-Jellyfin-Server" to prefs.accountServer.trimEnd('/'))
            ServerUrl.under(u, prefs.jellyfinUrl.trimEnd('/')) -> mapOf("Authorization" to com.ipodemu.library.JellyfinAuth.header(prefs.jellyfinApiKey))
            ServerUrl.under(u, prefs.fileMoverUrl.trimEnd('/')) -> mapOf("X-Api-Key" to prefs.fileMoverApiKey)
            else -> emptyMap()
        }
        if (!file.path.startsWith("http")) return   // a local or NAS copy: no swap this time, it plays next time
        val webHdr = headersFor(stream.path); val fileHdr = headersFor(file.path)
        val pos = positionMs
        Thread {
            val st = LosslessSwap.decode(stream.path, webHdr, pos + 1_000, 3_000)
            val fl = LosslessSwap.decode(file.path, fileHdr, (pos - 2_000).coerceAtLeast(0), 8_000)
            val m = if (st != null && fl != null) LosslessSwap.offsetMs(st.first, st.second, fl.first, fl.second) else null
            handler.post {
                if (m == null) { Diag.add("tap", "\"${stream.title}\": no swap (the file is another version, or couldn't be read); it plays next time"); return@post }
                if (current?.path == stream.path) doSwap(stream, file, m.first, m.second)
            }
        }.apply { isDaemon = true; name = "lossless-swap" }.start()
    }

    private fun doSwap(stream: Track, file: Track, offsetMs: Long, gain: Float) {
        val steps = LosslessSwap.fadeSteps(5, out = true)
        fun swapNow() {
            if (current?.path != stream.path) { swapFade = 1f; applyOutputVolume(); return }
            val idx = exo.currentMediaItemIndex; val at = (exo.currentPosition + offsetMs).coerceAtLeast(0)
            queue = queue.map { if (it.path == stream.path) file else it }; queueRev++
            swappedPath = file.path; swapGain = gain
            exo.replaceMediaItem(idx, item(file)); selfSeekTo(idx, at); exo.prepare()
            Diag.add("tap", "\"${stream.title}\": now lossless (offset ${offsetMs} ms, gain ${"%.2f".format(gain)})")
            val fadeIn = LosslessSwap.fadeSteps(5, out = false); var tries = 0
            fun rampIn(i: Int) {
                if (i == 0 && exo.playbackState != Player.STATE_READY && tries++ < 300) { handler.postDelayed({ rampIn(0) }, 10); return }
                swapFade = fadeIn[i]; applyOutputVolume()
                if (i + 1 < fadeIn.size) handler.postDelayed({ rampIn(i + 1) }, 10) else { swapFade = 1f; applyOutputVolume() }
            }
            rampIn(0); fire()
            App.of(ctx).ui.say("Now lossless: a better copy came in")
        }
        if (!exo.isPlaying) { swapNow(); return }
        fun rampOut(i: Int) {
            swapFade = steps[i]; applyOutputVolume()
            if (i + 1 < steps.size) handler.postDelayed({ rampOut(i + 1) }, 10) else swapNow()
        }
        rampOut(0)
    }

    /** A [MidSwap] under way (the sound dipping out): no second one starts. */
    private var midSwapping = false
    /** When the line last turned good (0 while it isn't). */
    private var goodSince = 0L

    /** Looks whether the playing song should switch between its original and its banked small copy ([MidSwap]); [stalled]: it has just run dry. */
    private fun checkMidSwap(stalled: Boolean = false) {
        if (midSwapping) return
        val t = current ?: return
        val idx = exo.currentMediaItemIndex
        if (idx < 0 || idx >= exo.mediaItemCount) return
        val mi = exo.getMediaItemAt(idx)
        if ((mi.localConfiguration?.tag as? Track)?.path != t.path) return
        val u = mi.localConfiguration?.uri?.toString() ?: return
        val copy = opusUri(t) ?: return
        val original = streamUri(t)
        val playingCopy = StreamQuality.isOpusUri(u)
        val playingOriginal = !playingCopy && u == original
        if (!playingCopy && !playingOriginal) return
        val sig = signal()
        val good = if (sig == SignalState.ONLINE && goodSince > 0) android.os.SystemClock.elapsedRealtime() - goodSince else 0L
        when (MidSwap.act(playingOriginal, playingCopy, sig, good, exo.totalBufferedDuration, stalled, wholeCached(copy), wholeCached(original), prefs.streamQuality == 0 && !dataSaver)) {
            MidSwap.Act.DOWN -> swapInPlace(t, copy, "weak signal: the small copy from the phone, same spot")
            MidSwap.Act.UP -> swapInPlace(t, original, "signal back: lossless again, same spot")
            MidSwap.Act.NONE -> { }
        }
    }

    /** The playing song [t] goes on from [uri] at the same spot, with the short dip in the sound the lossless swap uses. Its tag (the same Track) stays,
     *  so it isn't counted as a new play. */
    private fun swapInPlace(t: Track, uri: String, note: String) {
        midSwapping = true
        fun now() {
            midSwapping = false
            val idx = exo.currentMediaItemIndex
            if (current?.path != t.path || idx < 0) { swapFade = 1f; applyOutputVolume(); return }
            val at = exo.currentPosition
            val fresh = exo.getMediaItemAt(idx).buildUpon().setUri(Uri.parse(uri)).setMimeType(null).build()
            exo.replaceMediaItem(idx, fresh); selfSeekTo(idx, at); exo.prepare()
            Diag.add("swap", "\"${t.title}\" at ${at / 1000}s: $note")
            val fadeIn = LosslessSwap.fadeSteps(5, out = false); var tries = 0
            fun rampIn(i: Int) {
                if (i == 0 && exo.playbackState != Player.STATE_READY && tries++ < 300) { handler.postDelayed({ rampIn(0) }, 10); return }
                swapFade = fadeIn[i]; applyOutputVolume()
                if (i + 1 < fadeIn.size) handler.postDelayed({ rampIn(i + 1) }, 10) else { swapFade = 1f; applyOutputVolume() }
            }
            rampIn(0); fire()
        }
        if (!exo.isPlaying) { now(); return }
        val steps = LosslessSwap.fadeSteps(5, out = true)
        fun rampOut(i: Int) {
            swapFade = steps[i]; applyOutputVolume()
            if (i + 1 < steps.size) handler.postDelayed({ rampOut(i + 1) }, 10) else now()
        }
        rampOut(0)
    }

    private fun selfSeekTo(index: Int, ms: Long) { seekOrigin.self(); exo.seekTo(index, ms); handler.post { seekOrigin.clear() } }

    /** The app was swiped away (PlaybackService): a line being said stops with the music. */
    fun djStop() { djVoice?.stop() }
    /** The playback service ends: the DJ's player and the phone's voice are let go (made again when next needed). */
    fun djRelease() { songGoesOn.drop(); djVoice?.release(); djVoice = null; duck = 1f; applyOutputVolume(); if (djCaption != null) { djCaption = null; com.ipodemu.player.DjStatus.now.speaks(null); fire() } }

    init {
        com.ipodemu.library.TapToEar.swapper = { s, f -> swapToLossless(s, f) }
        com.ipodemu.library.TapToEar.warm = { url -> HeadWarm.cache(warmSource.createDataSource(), url, com.ipodemu.library.TapWarm.HEAD_BYTES) }
        StreamSupport.liveKeep = { LiveCushion.ask(cushion.keep, netWatch.metered) }
        com.ipodemu.library.TapWarm.paid = { dataSaver || netWatch.metered }
        applyOutputVolume()
        applyModes()
        exo.addAnalyticsListener(object : androidx.media3.exoplayer.analytics.AnalyticsListener {
            override fun onAudioDecoderInitialized(e: androidx.media3.exoplayer.analytics.AnalyticsListener.EventTime, decoderName: String, initializedTimestampMs: Long, initializationDurationMs: Long) = tapStep(TapClock.Step.DECODER)
            override fun onPlaybackStateChanged(e: androidx.media3.exoplayer.analytics.AnalyticsListener.EventTime, state: Int) { if (state == Player.STATE_READY) tapStep(TapClock.Step.READY) }
            // (told on the clock of the wall: when the first sound of the new song leaves, a little ahead of now or behind it)
            override fun onAudioPositionAdvancing(e: androidx.media3.exoplayer.analytics.AnalyticsListener.EventTime, playoutStartSystemTimeMs: Long) =
                tapClock.step(TapClock.Step.SOUND, android.os.SystemClock.uptimeMillis() + playoutStartSystemTimeMs - System.currentTimeMillis())
        })
        exo.addListener(object : Player.Listener {
            override fun onEvents(player: Player, events: Player.Events) { noteLine(); fire() }
            // the player has read as far ahead as it wants for now: the songs after are fetched into the cache while the line is free; once it reads
            // again the fetcher stops, so the two never share the line (or fetch the same stretch twice)
            override fun onIsLoadingChanged(isLoading: Boolean) { schedulePrefetch() }
            override fun onIsPlayingChanged(isPlaying: Boolean) {
                meter.playing(isPlaying, android.os.SystemClock.elapsedRealtime())
                // "Press play to go on" over music that plays: said with the app closed, it was still there when it was opened again
                if (isPlaying) App.of(ctx).ui.let { u -> if (ServerAway.isSaid(u.snack?.text)) u.snack = null }
                handler.removeCallbacks(persistTick)
                if (isPlaying) handler.postDelayed(persistTick, 5_000L) else persistNow()
                applyFade()
            }
            override fun onTimelineChanged(timeline: androidx.media3.common.Timeline, reason: Int) { handler.removeCallbacks(persistSoon); handler.postDelayed(persistSoon, 1_500L) }
            override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
                if ((mediaItem?.localConfiguration?.tag as? Track)?.path != swappedPath && swapGain != 1f) { swapGain = 1f; swappedPath = null; applyOutputVolume() }
                // a metadata-only swap (refreshArtwork) also reports a transition; that's not a new play
                (mediaItem?.localConfiguration?.tag as? Track)?.let { if (!quietTransition && (it !== lastStarted || reason != Player.MEDIA_ITEM_TRANSITION_REASON_PLAYLIST_CHANGED)) { beginPlay(it); onTrackStarted?.invoke(it) }; lastStarted = it }
                refreshArtwork()
                // looked at once the change is complete: this runs inside setMediaItems, before play() puts in the shuffle order, and the player's own
                // order then often looked nearly over, so Autoplay added its songs to a playlist that had just started (owner, 6 Nov)
                handler.post { checkQueueLow() }
                (mediaItem?.localConfiguration?.tag as? Track)?.let { StreamSupport.live = LiveRadio.isLive(it); if (it.path != livePosOf) StreamSupport.liveAtMs = 0L; if (!LiveRadio.isLive(it)) playedAt[com.ipodemu.library.matchKey(it.title, it.artist)] = System.currentTimeMillis()
                    startedItem(it); if (reason != Player.MEDIA_ITEM_TRANSITION_REASON_PLAYLIST_CHANGED) breakStarted(it)
                    // a station read ahead is ready already, so no READY comes to start asking what is on
                    if (LiveRadio.isLive(it)) handler.post(onAirPoll) }
                if (reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO && (sleepMode == SleepMode.END_OF_TRACK || sleepMode == SleepMode.END_OF_ALBUM)) sleepFired()
                reviewQuality(); adaptUpcoming(); schedulePrefetch(); freePlayed()
                rememberPrevious(mediaItem)
                handler.post { offlineSkipAhead() }
                // one loading song after another gives no new state (it stays BUFFERING), so the second was not watched and stayed silent for good on a line
                // that had come back (weak walk, 26 Dec: 94 s, no try at all)
                handler.post { watchStart(exo.playbackState) }
                djChanged(mediaItem?.localConfiguration?.tag as? Track, reason)
                // a song ending on its own: a Jam moves the whole group on instead (see Jam)
                if (reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO) onAutoAdvance?.invoke()
            }
            override fun onPlaybackStateChanged(state: Int) {
                // READY -> BUFFERING while playing is a stall (the stream ran dry); a seek or a track change is not
                if (state == Player.STATE_BUFFERING && lastState == Player.STATE_READY && exo.playWhenReady && !seeking && exo.currentPosition > 1000) registerStall()
                // it got going again: the next dead zone gets the full patience (the count used to last the whole song, so a song with five dead zones in it
                // gave up at the sixth)
                if (state == Player.STATE_READY) { seeking = false; retries = 0; if (silentTooLong()) waitForPlay(); stalledAt = -1L; handler.removeCallbacks(awayCheck) }
                else if (ServerAway.countsFrom(state == Player.STATE_BUFFERING, exo.playWhenReady, stalledAt)) silentFromNow()
                liveState(state)
                logEnd(state)
                watchStart(state)
                lastState = state
            }
            override fun onPositionDiscontinuity(oldPosition: Player.PositionInfo, newPosition: Player.PositionInfo, reason: Int) {
                if (reason == Player.DISCONTINUITY_REASON_SEEK || reason == Player.DISCONTINUITY_REASON_SEEK_ADJUSTMENT) seeking = true
                // a live station's stream "ended" (the station or the line closed it): never on to the next station, the same one again (owner, 13 Dec)
                if (reason == Player.DISCONTINUITY_REASON_AUTO_TRANSITION && (oldPosition.mediaItem?.localConfiguration?.tag as? Track)?.let(LiveRadio::isLive) == true) {
                    val back = oldPosition.mediaItemIndex
                    // back on it at once, held (stopped) until the reconnect opens it afresh
                    handler.post { if (back in 0 until exo.mediaItemCount) { selfSeekTo(back, 0L); exo.stop(); liveReconnect("its stream ended", back) } }
                }
                if (reason == Player.DISCONTINUITY_REASON_AUTO_TRANSITION || reason == Player.DISCONTINUITY_REASON_SKIP) rememberPlace(oldPosition.mediaItem?.localConfiguration?.tag as? Track, oldPosition.positionMs, finished = reason == Player.DISCONTINUITY_REASON_AUTO_TRANSITION)
                // the DJ: how far into the song a skip left it (a quick skip keeps the DJ quiet for a while), and the listener's seek inside the song
                // stops a line (the player's own seeks do not: see selfSeekTo)
                if (oldPosition.mediaItemIndex != newPosition.mediaItemIndex) djLeftAt = oldPosition.positionMs
                else if (reason == Player.DISCONTINUITY_REASON_SEEK && seekOrigin.seeked()) djVoice?.stop()
                // a seek inside the song moves its end: the ask about the next one is timed again
                if (oldPosition.mediaItemIndex == newPosition.mediaItemIndex && reason == Player.DISCONTINUITY_REASON_SEEK) djAsk()
            }
            // a pause from anywhere (the app, the car, a headset, the sleep timer, losing audio focus for good) stops a line; playing again asks ahead
            override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
                if (playWhenReady) { waitsForPlay = false; djAsk() } else { djVoice?.stop(); songGoesOn.drop() }
                // "press play to go on" is not left standing once it was pressed (4j6; with the screen off it was still to come up)
                if (playWhenReady) App.of(ctx).ui.let { if (ServerAway.isSaid(it.snack?.text)) it.snack = null }
                // a song tapped while the music was paused is loading before it is told to play, so no change of state follows: the count starts here
                // (4j6, 24 Dec); a pause ends it, and Play gives it a new ten seconds
                if (!playWhenReady) { stalledAt = -1L; handler.removeCallbacks(awayCheck) }
                else if (ServerAway.countsFrom(exo.playbackState == Player.STATE_BUFFERING, true, stalledAt)) silentFromNow()
            }
            // a call or another app's sound holds the music back (focus lost for a while): the DJ, which has no focus of its own, stops too
            override fun onPlaybackSuppressionReasonChanged(playbackSuppressionReason: Int) { if (playbackSuppressionReason != Player.PLAYBACK_SUPPRESSION_REASON_NONE) djVoice?.stop() }
            override fun onAudioSessionIdChanged(audioSessionId: Int) { applyEq(); quietLift() }
            override fun onPlayerError(error: androidx.media3.common.PlaybackException) {
                android.util.Log.w("FLACie", "playback error at ${exo.currentPosition}ms: ${error.errorCodeName}", error)
                // a network error (2000s: IO): the line is weak or gone, and what is shown and streamed next follows that
                if (error.errorCode in 2000..2999 && SignalMeter.counts(error, live = current?.let(LiveRadio::isLive) == true)) { signalMeter.failed(); refreshSignal() }
                // live radio: the same station again after 1, 2, 4, then 8 s, for ever; never the next one, never "couldn't play" (owner, 13 Dec)
                if (current?.let(LiveRadio::isLive) == true) { liveError(error); fire(); return }
                // a song on the Opus copy that fails is tried once more on the original stream, from the same spot; the next songs stay full quality until the line is measured again
                // (prepare only, in the three retries below: play or pause stays as it was. They called play(), which started a song the DJ's mic had paused
                // on a weak signal, and the mic heard it: owner, 25 Nov)
                val cur1 = current
                if (cur1 != null && StreamQuality.retryOnFlac(exo.currentMediaItem?.localConfiguration?.uri?.toString() ?: "", cur1.path in opusFailed)) {
                    opusFailed.add(cur1.path)
                    autoPick = StreamQuality.Pick.FLAC; opusHeldAt = measuredBytes.get()
                    Diag.add("quality", "\"${cur1.title}\" would not play as Opus (${error.errorCodeName}): trying full quality")
                    val idx = exo.currentMediaItemIndex; val at = exo.currentPosition
                    exo.replaceMediaItem(idx, item(cur1)); selfSeekTo(idx, at); exo.prepare()
                    adaptUpcoming(); fire(); return
                }
                // a song this phone cannot decode (no decoder for the format) is played through the server's conversion instead of going silent
                val cur0 = current
                if (cur0 != null && cur0.path !in forceHls && hlsUri(cur0) != null && !isHls(exo.currentMediaItem ?: return) && error.errorCode in setOf(
                        androidx.media3.common.PlaybackException.ERROR_CODE_DECODER_INIT_FAILED, androidx.media3.common.PlaybackException.ERROR_CODE_DECODING_FAILED,
                        androidx.media3.common.PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED, androidx.media3.common.PlaybackException.ERROR_CODE_DECODING_FORMAT_EXCEEDS_CAPABILITIES,
                        androidx.media3.common.PlaybackException.ERROR_CODE_AUDIO_TRACK_INIT_FAILED)) {
                    forceHls.add(cur0.path)
                    val idx = exo.currentMediaItemIndex; val at = exo.currentPosition
                    exo.replaceMediaItem(idx, item(cur0)); selfSeekTo(idx, at); exo.prepare()
                    fire(); return
                }
                // a song whose file is not there any more (swapped for a Hi-Res copy, moved): the library's other copy of it, from the same spot
                val gone = ((error.cause as? androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException)?.responseCode) in setOf(400, 404, 410)   // (the file mover said 400 for a missing file until 6 Nov)
                val cur2 = current
                // with no other copy known yet (a new download Jellyfin has only just taken in), the library looks again, so it plays next time
                if (gone && cur2 != null && OtherCopy.of(cur2, App.of(ctx).library.songs()) == null) { Diag.add("error", "\"${cur2.title}\" is not there and no other copy is known yet: the library looks again"); App.of(ctx).library.lookAgain() }
                fun playInstead(from: Track, other: Track) {
                    val idx = exo.currentMediaItemIndex; val at = exo.currentPosition
                    queue = queue.map { if (it.path == from.path) other else it }; queueRev++
                    exo.replaceMediaItem(idx, item(other)); selfSeekTo(idx, at); exo.prepare()
                    fire()
                }
                if (gone && cur2 != null) OtherCopy.of(cur2, App.of(ctx).library.songs())?.let { other ->
                    Diag.add("error", "\"${cur2.title}\" is not there any more: playing the library's other copy")
                    playInstead(cur2, other); return
                }
                // none known here: Jellyfin itself is asked where the song is now, and it plays; only when Jellyfin hasn't got it either is it given up (4x1)
                val nowMs = android.os.SystemClock.elapsedRealtime()
                if (gone && cur2 != null && nowMs - (askedNew[cur2.path] ?: -60_000L) >= 60_000L) {
                    askedNew[cur2.path] = nowMs
                    val listener = this
                    newCopyScope.launch {
                        val other = kotlinx.coroutines.withTimeoutOrNull(6_000L) { App.of(ctx).library.newCopyOf(cur2) }
                        if (current?.path != cur2.path || exo.playerError == null) return@launch   // (another song was chosen meanwhile)
                        if (other != null) { Diag.add("error", "\"${cur2.title}\" is under a new address on Jellyfin: playing that"); playInstead(cur2, other) }
                        else listener.onPlayerError(error)
                    }
                    fire(); return
                }
                val key = exo.currentMediaItemIndex to (current?.path ?: "")
                retries = if (key == retryKey) retries + 1 else 1
                retryKey = key
                // a dropped connection (screen lock, a tunnel, a dead zone in the car) is retried after a growing wait (NetPatience), from exactly where it
                // stopped: the song pauses and carries on, it never jumps ahead or moves to the next song. Only a server that says the song is not there
                // (or many minutes of nothing) gives up, and says so. A pause pressed meanwhile is kept (prepare only; Play stays as the person left it).
                val code = ((error.cause as? androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException)?.responseCode) ?: 0
                if (ServerAway.says(error, code, netWatch.online)) serverAwayAt = android.os.SystemClock.elapsedRealtime()
                val wait = NetPatience.playerRetryDelayMs(retries, NetPatience.hopeless(code))
                Diag.add("error", "\"${current?.title}\" ${error.errorCodeName}${if (code > 0) " http $code" else ""} try $retries${if (wait == null) ", gave up" else ""} ${current?.path?.substringBefore("/Audio/")}")
                if (wait == null) {
                    val skips = NetPatience.skipsWhenGivingUp(NetPatience.hopeless(code), exo.hasNextMediaItem())
                    if (exo.playWhenReady) sayLine(SignalText.wouldNotPlay(current?.title, skips))
                    if (skips) { selfSeekTo(exo.nextMediaItemIndex, 0L); exo.prepare() }   // prepare only: a pause pressed meanwhile is kept
                    else exo.pause()   // given up: it stays quiet until Play, also when a network turns up hours later (4j6, 25 Dec)
                }
                else { val at = exo.currentPosition; val idx = exo.currentMediaItemIndex; val meant = current?.path; handler.postDelayed({ if (exo.currentMediaItemIndex == idx && DeferredSeek.stillMeant(meant, current?.path) && exo.playerError != null) { selfSeekTo(idx, at); exo.prepare() } }, wait) }
                fire()
            }
        })
        applyEq()
    }

    private val askedNew = HashMap<String, Long>()   // songs that were gone, and when Jellyfin was asked for their new copy
    private val newCopyScope = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.SupervisorJob() + kotlinx.coroutines.Dispatchers.Main.immediate)

    /** Covers that weren't downloaded yet when the queue was built (Jellyfin/iTunes keys) left the lock screen and
     * notification on no art or the previous song's: fetch the current and next covers, then swap the metadata in. */
    private fun refreshArtwork() {
        val app = App.of(ctx)
        val idx = exo.currentMediaItemIndex
        if (idx < 0 || idx >= exo.mediaItemCount) return
        for (i in idx until minOf(idx + 3, exo.mediaItemCount)) {
            val item = exo.getMediaItemAt(i)
            val t = item.localConfiguration?.tag as? Track ?: continue
            if (item.mediaMetadata.artworkUri != null || t.artKey == null) continue
            // the song that plays asks first; the next two are background work
            app.art.prefetch(t.artKey, {
                val n = (0 until exo.mediaItemCount).firstOrNull { exo.getMediaItemAt(it).localConfiguration?.tag === t } ?: return@prefetch
                // only the picture changes: the item keeps the address it is playing from. Building it afresh could give it a different one (a download
                // finished, the data saver), and the player can't swap that in place: it threw the playing song's buffer away and started it again
                val old = exo.getMediaItemAt(n)
                if (old.mediaMetadata.artworkUri == null) exo.replaceMediaItem(n, old.buildUpon().setMediaMetadata(metadataOf(t)).build())
            }, if (i == idx) com.ipodemu.library.Priority.PLAYING else com.ipodemu.library.Priority.BACKGROUND)
        }
    }

    // ---- the queue survives the app being killed ----------------------------------------------------------------------------------
    private val queueFile = File(ctx.filesDir, "queue.json")
    private val writer = java.util.concurrent.Executors.newSingleThreadExecutor { r -> Thread(r, "queue-save").also { it.isDaemon = true } }
    // a changed timeline is often only a cover or a length filled in (the queue file holds neither): the queue is written when it really changed
    private val persistSoon = Runnable { persistNow(onlyIfChanged = true) }
    private val persistTick = object : Runnable {
        // and, while a song is still coming in, starts fetching the next songs' starts once it has enough in hand (no loading change says so)
        override fun run() { persistNow(onlyIfChanged = true); if (exo.isLoading) schedulePrefetch(); refreshSignal(); checkMidSwap(); if (exo.isPlaying) handler.postDelayed(this, 5_000L) }
    }
    /** Writes the queue, the current song and the position (in the background). Never writes an empty queue: a cleared player keeps the last state. */
    fun persistNow(onlyIfChanged: Boolean = false) {
        if (!hasQueue || burstTarget >= 0) return
        // a big queue still going into the player a few hundred at a time: each step changed the count, and each count was a whole queue written
        // (smoke walk, 9 Dec); the fill writes once when it is done
        if (onlyIfChanged && fillingGen == queueGen) return
        // the five-second tick while playing: the whole queue was rebuilt and written each time only for the position to move (the smoke walk's
        // main thread at 40 %, the memory cleaner busy; 9 Dec). Now the queue is written when it, the song or the order changed, and the position
        // alone at most every [POSITION_EVERY_MS]; pausing, stopping and leaving still write at once
        val mark = "$queueRev|${exo.currentMediaItemIndex}|${exo.shuffleModeEnabled}|$orderRev|${exo.mediaItemCount}"
        val now = android.os.SystemClock.elapsedRealtime()
        if (onlyIfChanged && mark == savedMark && now - savedMarkAt < POSITION_EVERY_MS) return
        savedMark = mark; savedMarkAt = now
        var tracks = queueTracks(); if (tracks.isEmpty()) return
        var idx = exo.currentMediaItemIndex.coerceIn(0, tracks.lastIndex); var pos = exo.currentPosition
        // a song over a station's adverts: what is carried on with later is the station (owner, 17 Dec, 2a7: "…")
        val radio = breakOn
        if (radio != null) { val after = tracks.drop(idx + 1).filter { it.path != radio.path }; val before = tracks.take(idx).filter { it.path != radio.path && LiveRadio.isLive(it) }; tracks = before + radio + after; idx = before.size; pos = 0L }
        rememberPlace(tracks[idx], pos)
        // a shuffled queue keeps its play order (a reordered Up next must come back as it was left)
        val order = if (radio == null && exo.shuffleModeEnabled && tracks.size == exo.mediaItemCount) playOrderNow() else null
        val from = App.of(ctx).queueFrom(); val auto = autoplayPaths.toHashSet()
        writer.execute {
            try {
                val tmp = File(queueFile.path + ".tmp")
                tmp.writeText(QueueStore.encode(tracks, idx, pos, order, from, auto), Charsets.UTF_8)
                if (!tmp.renameTo(queueFile)) { queueFile.delete(); tmp.renameTo(queueFile) }
            } catch (_: Exception) {}
        }
    }
    private var savedMark = ""; private var savedMarkAt = 0L
    /** The queue (by its generation) still being put into the player in steps (see addTheRest); -1 when none. A newer queue is never held up by it. */
    @Volatile private var fillingGen = -1
    /** Bumped whenever the shuffle order is set (a reshuffle, a moved Up next song), so the queue file is written again. */
    private var orderRev = 0

    /** The song in the player, kept on every change so the car's Home can read it off the main thread. */
    @Volatile private var nowSong: Track? = null
    @Volatile private var savedAt = 0L; @Volatile private var savedSong: Track? = null
    /** The song Home's Continue in the car carries on from (owner, 26 Nov): the one in the player, else the saved queue's (read again only when the file changes).
     *  Safe off the main thread. */
    fun carryOnSong(): Track? = nowSong ?: try {
        val at = if (queueFile.exists()) queueFile.lastModified() else 0L
        if (at == 0L) null else {
            if (at != savedAt) { savedSong = QueueStore.decode(queueFile.readText(Charsets.UTF_8))?.let { it.tracks.getOrNull(it.index) }; savedAt = at }
            savedSong
        }
    } catch (_: Exception) { null }
    /** There is something to carry on with: a queue in the player or one saved last time. */
    fun hasSavedQueue(): Boolean = hasQueue || queueFile.exists()
    /** At start-up: the queue, song and position of last time, paused (nothing plays by itself). Songs whose file is gone are dropped. */
    /** [ahead]: the saved queue already read in beside the main thread (App.onCreate). [session] false: the media session is started later, by [startSession]. */
    fun restoreQueue(ahead: com.ipodemu.Ahead<QueueStore.Saved?>? = null, session: Boolean = true) {
        if (hasQueue) return
        try {
            val s = (if (ahead != null) ahead.get() else QueueStore.read(queueFile)) ?: return
            queue = s.tracks
            contextId = null; dj.newQueue()
            listenFrom = s.from; autoplayPaths.clear(); autoplayPaths += s.auto   // its plays still say where they came from (4j9)
            lastStarted = s.tracks[s.index]   // a restore is not a new play (no history entry, no plays report)
            signal()   // asked once, here: the items below are made side by side, and each asks it
            exo.setMediaItems(com.ipodemu.Ahead.map("start-items", s.tracks) { item(it) }, s.index, s.positionMs)
            // no order saved (or it no longer fits): the songs after this one shuffled, never the player's own order that can put this one last
            setShuffleOrderQuiet(s.shuffleOrder ?: QueueShuffle.on(s.tracks.size, s.index, weight = lean { s.tracks.getOrNull(it) }))
            exo.playWhenReady = false
            if (session) ensureService()   // a paused session, so the media buttons and the notification reach the restored queue
        } catch (_: Exception) {}
    }
    /** The paused session of the queue the app came back with (see [restoreQueue]); nothing without a queue, or when it runs already. */
    fun startSession() { if (hasQueue) ensureService() }

    /** On a live station its own order plays: shuffle and repeat rest until it is left, and Autoplay adds nothing. */
    @Volatile var onStation = false; private set
    fun stationPlay(list: List<Track>, atMs: Long, name: String) {
        if (!onStation) { onStation = true; applyModes() }
        playFrom(list, 0, atMs); contextName = name; plays++; fire()
    }
    /** The station's next songs changed: only what follows the song playing is replaced. */
    fun stationUpNext(list: List<Track>) {
        val at = exo.currentMediaItemIndex
        if (at < 0) return
        if (exo.mediaItemCount > at + 1) exo.removeMediaItems(at + 1, exo.mediaItemCount)
        exo.addMediaItems(list.map(::item)); queueChanged()
    }
    fun stationSays(cue: DjCue) { try { voice().say(cue, exo.currentPosition) } catch (_: Exception) { } }
    fun stationLeft() { if (onStation) { onStation = false; applyModes(); fire() } }

    /** [leaving]: another list takes this one's place at once, so nothing in it is put back in order (that wrote the old list over the new one in Up next, 1 Jan). */
    fun applyModes(leaving: Boolean = false) {
        // turning shuffle on mid-song: the songs up to this one stay in place and the rest are shuffled (QueueShuffle); turning it off goes back to the queue order
        // (the player's old shuffle order could have put the song near the end, leaving only a few songs before playback stopped)
        if (prefs.shuffle && !onStation && !exo.shuffleModeEnabled && exo.mediaItemCount > 1) setShuffleOrderQuiet(ruled(QueueShuffle.on(exo.mediaItemCount, exo.currentMediaItemIndex, weight = lean(::trackAt)), exo.currentMediaItemIndex + 1, ::trackAt))
        // off: a song that played on shuffle and stands later in the queue does not come again by itself (5a1)
        val had = if (!leaving && !prefs.shuffle && !onStation && exo.shuffleModeEnabled && exo.mediaItemCount > 1) playOrderNow().let { o -> QueueShuffle.playedLater(o, o.indexOf(exo.currentMediaItemIndex)) }.filter { i -> trackAt(i)?.let(::keepsNoPlace) == true } else emptyList()
        exo.shuffleModeEnabled = prefs.shuffle && !onStation
        if (had.isNotEmpty()) { var at = exo.currentMediaItemIndex; for (i in had) exo.moveMediaItem(i, at++); edited() }
        exo.repeatMode = if (onStation) Player.REPEAT_MODE_OFF else RepeatCycle.toPlayer(prefs.repeat)
        // the song after the last may be the first one now (or Autoplay's again): what is fetched ahead follows
        if (hasQueue) schedulePrefetch()
        // shuffle or repeat may have changed which song comes next
        djAsk()
    }

    /** Decoded audio format of the current track (null until playback starts). */
    @androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
    fun audioFormat(): androidx.media3.common.Format? = exo.audioFormat

    /** The next [n] tracks in actual play order (respects shuffle), as (queue index, track). */
    fun upNext(n: Int): List<Pair<Int, Track>> {
        val out = ArrayList<Pair<Int, Track>>()
        if (!hasQueue) return out
        val tl = exo.currentTimeline
        val repeat = if (exo.repeatMode == Player.REPEAT_MODE_ONE) Player.REPEAT_MODE_OFF else exo.repeatMode
        var i = exo.currentMediaItemIndex
        repeat(n) {
            i = tl.getNextWindowIndex(i, repeat, exo.shuffleModeEnabled)
            if (i == C.INDEX_UNSET || i == exo.currentMediaItemIndex) return out
            (exo.getMediaItemAt(i).localConfiguration?.tag as? Track)?.let { out.add(i to it) }
        }
        return out
    }

    /** The tracks before the current one in play order (the playlist's start, played or skipped), oldest first: Up next shows the whole playlist
     *  (owner, 12 Nov), as on the web. */
    fun playedBefore(max: Int = 1000): List<Pair<Int, Track>> {
        val out = ArrayList<Pair<Int, Track>>()
        if (!hasQueue) return out
        val tl = exo.currentTimeline
        var i = exo.currentMediaItemIndex
        while (out.size < max) {
            i = tl.getPreviousWindowIndex(i, Player.REPEAT_MODE_OFF, exo.shuffleModeEnabled)
            if (i == C.INDEX_UNSET || i == exo.currentMediaItemIndex) break
            (exo.getMediaItemAt(i).localConfiguration?.tag as? Track)?.let { out.add(i to it) }
        }
        out.reverse()
        return out
    }

    /** Tracks currently queued, in queue order (not shuffle order). */
    fun queueTracks(): List<Track> {
        val timeline = exo.currentTimeline
        freshen()
        queueKept?.let { if (it.first === timeline) return it.second }
        return List(exo.mediaItemCount) { (exo.getMediaItemAt(it).localConfiguration?.tag as? Track)?.let(::freshKept) }.filterNotNull().also { queueKept = timeline to it }
    }
    // One edit of the queue asked for all its songs four times over, each looked up in the library again (4l1). The player gives every change of its list a new
    // timeline, so the list made for one stands until the next; the songs looked up stand until the library or its fixes change, or another queue starts.
    // (main thread only, as the player itself)
    private var queueKept: Pair<Any, List<Track>>? = null
    private val freshOf = java.util.IdentityHashMap<Track, Track>()
    private var freshFor: List<Any>? = null
    private fun freshen() {
        val lib = App.of(ctx).library; val f = freshFor
        val list: Any = lib.jellyfinTracks; val loaded = lib.loaded; val fixes = com.ipodemu.library.LibraryFixes.version
        if (f != null && f[0] === list && f[1] == loaded && f[2] == fixes && f[3] == queueGen) return
        freshFor = listOf(list, loaded, fixes, queueGen); freshOf.clear(); queueKept = null
    }
    private fun freshKept(t: Track): Track = freshOf[t] ?: fresh(t).also { freshOf[t] = it }
    /** Up to [n] queue songs from place [from] (a window, without building the whole queue: a library of 10,000 was rebuilt on the main thread). */
    fun queueWindow(from: Int, n: Int): List<Track> { freshen(); val end = minOf(exo.mediaItemCount, from + n); return (from.coerceAtLeast(0) until end).mapNotNull { (exo.getMediaItemAt(it).localConfiguration?.tag as? Track)?.let(::freshKept) } }

    /** While in a Jam, the transport and queue actions go to the group (which then drives this player) instead. */
    interface Interceptor {
        fun toggle(): Boolean; fun seek(ms: Long): Boolean; fun next(): Boolean; fun prev(): Boolean
        fun play(list: List<Track>, index: Int): Boolean; fun enqueue(t: Track, next: Boolean): Boolean; fun skipTo(index: Int): Boolean
    }
    @Volatile var interceptor: Interceptor? = null
    /** Called when a song ends and the next starts by itself. */
    var onAutoAdvance: (() -> Unit)? = null
    /** Loaded and able to play at once (a Jam waits for this before telling the group it is ready). */
    val buffered: Boolean get() = exo.playbackState == Player.STATE_READY

    fun addNext(t: Track) = addNext(listOf(t))
    /** Several songs right after this one, in their order: one change of the queue, not one per song (4l1: "Play next" on a long playlist stood still while
     *  the whole queue was gone through again for every song). */
    fun addNext(list: List<Track>) {
        val mine = if (interceptor == null) list else list.asReversed().filter { interceptor?.enqueue(it, true) != true }.asReversed()
        if (mine.isEmpty()) return
        if (!hasQueue) { play(mine, 0, shuffle = false); return }
        val before = if (exo.shuffleModeEnabled) playOrderNow() else null; val cur = exo.currentMediaItemIndex
        exo.addMediaItems(cur + 1, mine.map(::item))
        if (before != null) setShuffleOrderQuiet(QueueEdit.nextOrder(before, cur, cur + 1, mine.size))   // on shuffle too it is the next one, not somewhere among the rest
        queueChanged()
    }

    /** The songs Autoplay put in this queue, so the log can tell them from the playlist's own (owner, 6 Nov: "…"). */
    private val autoplayPaths = HashSet<String>()
    /** One Autoplay put in this queue, also after the app was closed and came back with it. */
    fun addedByAutoplay(path: String) = path in autoplayPaths
    /** Counts the queues started (a playlist, an album, a search, the car): Autoplay's songs chosen for one queue never join the next (owner, 6 Nov: a
     *  playlist started while Autoplay was still choosing for the song before got its recommendations mixed in). */
    var queueGen = 0; private set
    /** Autoplay's songs go on the end of the queue they were chosen for ([gen]: its [queueGen]); a queue started since gets none of them. */
    fun appendAutoplay(list: List<Track>, gen: Int = queueGen) {
        if (gen != queueGen) { Diag.add("queue", "Autoplay's ${list.size} for the queue before were dropped: a new queue started"); return }
        // Repeat switched on while Autoplay was choosing (or a song it asked for landed later): the playlist starts again instead, nothing is added
        if (list.isEmpty() || !hasQueue || !RepeatCycle.autoplayMayAdd(prefs.repeat)) return
        Diag.add("queue", "Autoplay added ${list.size} after \"${current?.title}\" (${QueueEdit.upcoming(playOrderNow(), exo.currentMediaItemIndex, false).size} still to come of ${exo.mediaItemCount})")
        val before = if (exo.shuffleModeEnabled) playOrderNow() else null
        autoplayPaths += list.map { it.path }
        exo.addMediaItems(list.map(::item))
        // on shuffle they play after the rest, in the order Autoplay chose
        if (before != null) setShuffleOrderQuiet(QueueEdit.appendOrder(before, list.size))
        queueChanged()
    }
    /** Autoplay fills the queue when at most one more song follows the current one in play order (never with Repeat on: see [RepeatCycle]). */
    fun checkQueueLow() { if (!onStation && RepeatCycle.autoplayMayAdd(prefs.repeat) && exo.mediaItemCount > 0 && QueueEdit.nearEnd(playOrderNow(), exo.currentMediaItemIndex)) onQueueLow?.invoke() }
    /** Called as a song starts when at most one more is queued after it (Autoplay fills the queue). */
    var onQueueLow: (() -> Unit)? = null

    fun addToQueue(t: Track) = addToQueue(listOf(t))
    /** Several songs at the end, in their order, as one change (see [addNext]). */
    fun addToQueue(list: List<Track>) {
        val mine = if (interceptor == null) list else list.filter { interceptor?.enqueue(it, false) != true }
        if (mine.isEmpty()) return
        if (!hasQueue) { play(mine, 0, shuffle = false); return }
        val before = if (exo.shuffleModeEnabled) playOrderNow() else null
        exo.addMediaItems(mine.map(::item))
        if (before != null) setShuffleOrderQuiet(QueueEdit.appendOrder(before, mine.size))   // on shuffle too it plays after everything already there
        queueChanged()
    }

    // the song that comes next may be another one now: the DJ asks about that one instead
    private fun queueChanged() { queue = queueTracks(); queueRev++; djAsk(); fire() }
    /** After a user edit of the queue: refresh the UI, the preloaded songs (the next ones may be different now) and the file on disk. */
    private fun edited() { queueChanged(); adaptUpcoming(); schedulePrefetch(); persistNow() }

    // ---- editing the queue (Up next) ---------------------------------------------------------------------------------------------
    // The arithmetic is [QueueEdit] (unit-tested); this applies it to the player. The playing song keeps playing through every edit: ExoPlayer
    // tracks the current item across move/remove, and removing the current song first jumps to the one that plays next (see [QueueEdit.removePlan]).

    /** A song taken out of the queue, with what Undo needs to put it back. */
    class QueueRemoval(val track: Track, val index: Int, val after: Track?)

    /** Queue edits are for the local player; in a Jam the group owns the queue. */
    val canEditQueue: Boolean get() = interceptor == null && hasQueue

    /** True while a queue edit moves the player to another song itself, so the history and the plays report do not count it as heard. */
    private var quietTransition = false

    /** A pending skip burst is settled first, so the edit works on the song that is really playing. */
    private fun dropBurst() { handler.removeCallbacks(commitBurst); burst.reset() }
    private fun settleBurst() { if (burstTarget >= 0) { handler.removeCallbacks(commitBurst); commitBurst.run() } }

    private fun trackAt(i: Int): Track? = if (i in 0 until exo.mediaItemCount) exo.getMediaItemAt(i).localConfiguration?.tag as? Track else null

    /** The queue indices of all songs in the order they play (the queue order, or the shuffle order with shuffle on). */
    fun playOrderNow(): IntArray {
        val n = exo.mediaItemCount
        if (!exo.shuffleModeEnabled) return IntArray(n) { it }
        val tl = exo.currentTimeline
        val out = IntArray(n); var i = tl.getFirstWindowIndex(true); var k = 0
        while (i != C.INDEX_UNSET && k < n) { out[k++] = i; i = tl.getNextWindowIndex(i, Player.REPEAT_MODE_OFF, true) }
        return if (k == n) out else IntArray(n) { it }
    }

    @OptIn(UnstableApi::class)
    private fun setShuffleOrderQuiet(order: IntArray) {
        if (!QueueEdit.isPermutation(order, exo.mediaItemCount)) return
        exo.setShuffleOrder(androidx.media3.exoplayer.source.ShuffleOrder.DefaultShuffleOrder(order, System.nanoTime())); orderRev++
    }

    private val repeatAll: Boolean get() = exo.repeatMode == Player.REPEAT_MODE_ALL

    /**
     * Moves the upcoming song with queue index [index] one place up or down in Up next, or to the top ("Play next"). Works in the shuffle order
     * with shuffle on, in the queue order otherwise. Returns false when nothing changed (not upcoming, already at that end, a Jam).
     */
    fun moveUpNext(index: Int, step: QueueEdit.Step): Boolean {
        if (!canEditQueue) return false
        settleBurst()
        if (index !in 0 until exo.mediaItemCount) return false
        val cur = exo.currentMediaItemIndex
        val order = playOrderNow()
        if (exo.shuffleModeEnabled) {
            val next = QueueEdit.reorder(order, cur, repeatAll, index, step) ?: return false
            setShuffleOrderQuiet(next)
        } else {
            val moves = QueueEdit.linearMoves(cur, QueueEdit.upcoming(order, cur, repeatAll), index, step)
            if (moves.isEmpty()) return false
            for ((from, to) in moves) exo.moveMediaItem(from, to)
        }
        edited()
        return true
    }

    /** Moves the song at queue index [from] to [to] in the queue order (the Up Next screen lists that order). The current song keeps playing. */
    fun moveInQueue(from: Int, to: Int): Boolean {
        if (!canEditQueue) return false
        settleBurst()
        val n = exo.mediaItemCount
        if (from !in 0 until n || to !in 0 until n || from == to) return false
        exo.moveMediaItem(from, to)
        edited()
        return true
    }

    /** "Play next" in the queue order: just after the current song. */
    fun playNextInQueue(index: Int): Boolean {
        val target = QueueEdit.playNextTarget(exo.currentMediaItemIndex, index) ?: return false
        return moveInQueue(index, target)
    }

    /**
     * Takes the song at queue index [index] out. Returns what [undoRemoval] needs, or null when nothing was removed. Removing the playing song
     * starts the one that plays next (it stays paused if playback was paused); with none after it, the one before it becomes current, paused.
     */
    fun removeAt(index: Int): QueueRemoval? {
        if (!canEditQueue) return null
        settleBurst()
        val track = trackAt(index) ?: return null
        val order = playOrderNow()
        val plan = QueueEdit.removePlan(order, exo.currentMediaItemIndex, index, repeatAll) ?: return null
        val at = order.indexOf(index)
        val removal = QueueRemoval(track, index, if (at > 0) trackAt(order[at - 1]) else null)
        if (plan.emptiesQueue) { clearQueue(); return removal }
        if (plan.jumpTo >= 0) {
            // a jump to the song before it (the end of the queue) is not a play of that song
            quietTransition = plan.pauseAfterJump
            try {
                exo.seekTo(plan.jumpTo, 0L)
                if (plan.pauseAfterJump) exo.pause()
            } finally { quietTransition = false }
        }
        exo.removeMediaItem(index)
        edited()
        return removal
    }

    /** Puts a removed song back where it was (in the shuffle order: right after the song that played before it). The current song is not changed. */
    fun undoRemoval(r: QueueRemoval) {
        if (interceptor != null) return
        if (!hasQueue) { playFrom(listOf(r.track), 0, 0L, paused = true); return }
        settleBurst()
        val at = r.index.coerceIn(0, exo.mediaItemCount)
        exo.addMediaItem(at, item(r.track))
        if (exo.shuffleModeEnabled) {
            val after = r.after?.let { a -> (0 until exo.mediaItemCount).firstOrNull { it != at && trackAt(it) == a } } ?: -1
            setShuffleOrderQuiet(QueueEdit.placeAfter(playOrderNow(), at, after))
        }
        edited()
    }

    // ---- listening -------------------------------------------------------------------------------------------------------------------
    // Each play is measured by the time it was really heard (seeks and pauses add nothing) and reported once, when the next song starts, the
    // queue is cleared or the song is thumbed down; a repeat is a new play. What is done with it (the listening log) never touches playback.
    private val meter = com.ipodemu.library.PlayMeter()
    /** A play is over: the song and the seconds heard. */
    var onPlayEnded: ((Track, Double) -> Unit)? = null
    private val playLog = com.ipodemu.library.PlayLog<Track>(meter) { t, heard ->
        if (leftByNext || !com.ipodemu.library.PlayCounts.looksSkipped(heard, t.durationMs / 1000.0)) try { onPlayEnded?.invoke(t, heard) } catch (e: Exception) { android.util.Log.w("FLACie", "play log failed: ${e.message}") }
    }
    private fun now() = android.os.SystemClock.elapsedRealtime()
    private fun endPlay() = playLog.end(now())
    private fun beginPlay(t: Track) = playLog.begin(t, now(), exo.isPlaying, speed)
    /** The app is swiped away: what was heard of the song counts, as when the web's tab closes (3w8). */
    fun playOver() = endPlay()
    // the queue's last song has no next one to end it: it counts as it ends (a live station's stream ending is only a reconnect)
    private fun logEnd(state: Int) {
        val cur = trackAt(exo.currentMediaItemIndex)
        if (state == Player.STATE_ENDED) { if (cur != null && !com.ipodemu.library.LiveRadio.isLive(cur)) playLog.ranOut(now()) }
        else if (state == Player.STATE_READY) playLog.ready(cur, now(), exo.isPlaying, speed)
    }

    /**
     * Thumbs down: the song leaves the queue wherever it is. If it is the one playing, the next song starts; with nothing after it the
     * player stops instead of sitting paused on a song the person just said they do not want.
     */
    fun thumbsDown(t: Track) {
        if (!canEditQueue) return
        settleBurst()
        val k = t.matchKey
        for (i in exo.mediaItemCount - 1 downTo 0) if (i != exo.currentMediaItemIndex && trackAt(i)?.matchKey == k) exo.removeMediaItem(i)
        val cur = exo.currentMediaItemIndex
        if (trackAt(cur)?.matchKey == k) {
            if (exo.hasNextMediaItem()) { exo.seekToNextMediaItem(); exo.removeMediaItem(cur) }
            else if (exo.mediaItemCount == 1) { clearQueue(); return }
            else {
                endPlay(); exo.pause()
                quietTransition = true
                try { exo.removeMediaItem(cur) } finally { quietTransition = false }
                exo.stop()
            }
        }
        edited()
    }

    fun clearQueue() {
        endPlay(); handler.removeCallbacks(commitBurst); burst.reset(); dj.reset(); djVoice?.clear(); contextId = null
        exo.stop(); exo.clearMediaItems(); queue = emptyList(); try { queueFile.delete() } catch (_: Exception) {}; fire()
    }

    /** A song pressed in Up next (or under played): it plays now, and what was still to come stays to come, in its order (4z9, [QueueEdit.pressed]). */
    fun skipTo(index: Int) {
        if (interceptor?.skipTo(index) == true) return
        settleBurst()
        val cur = exo.currentMediaItemIndex; val t = trackAt(index)
        if (index == cur || t == null || !keepsNoPlace(t)) { jumpTo(index); return }
        pressed.add(t.path)
        var at = index
        if (exo.shuffleModeEnabled) setShuffleOrderQuiet(QueueEdit.pressed(playOrderNow(), cur, index))
        else { at = if (index < cur) cur else cur + 1; if (at != index) exo.moveMediaItem(index, at) }
        jumpTo(at)
        if (at != index || exo.shuffleModeEnabled) edited()
    }
    /** To a song of the queue with the play order left as it is (iPod Retro's own queue is followed by its place). [next]: that is its Next button. */
    fun jumpTo(index: Int, next: Boolean = false) {
        tapClock.asked("tap", android.os.SystemClock.uptimeMillis()); askedAnother(); leftByNext = next
        exo.seekTo(index, 0L); exo.play()
    }
    /** Radio stations and spoken chapters keep the places they have in their list. */
    private fun keepsNoPlace(t: Track) = !LiveRadio.isLive(t) && t.isMusic && !SpeedPolicy.isSpoken(t.genre)

    /**
     * "Start radio from this song" (the car's button; owner, 13 Dec, queue 1d0): [song] carries on where it is and [mix] follows it instead of the rest of
     * the queue, named [name] ("Blur Radio"). Nothing stops or starts again. When [song] is no longer the one playing, the mix plays from its start.
     */
    fun radioAfter(song: Track, mix: List<Track>, name: String) {
        val rest = mix.filter { it.path != song.path }.take(BrowseTree.MAX_QUEUE - 1)
        if (rest.isEmpty()) return
        val cur = exo.currentMediaItemIndex
        if (interceptor != null || current?.path != song.path || cur < 0) { play(listOf(song) + rest, 0, context = name); return }
        quietTransition = true
        try {
            if (cur + 1 < exo.mediaItemCount) exo.removeMediaItems(cur + 1, exo.mediaItemCount)
            if (cur > 0) exo.removeMediaItems(0, cur)
        } finally { quietTransition = false }
        val before = if (exo.shuffleModeEnabled) playOrderNow() else null
        exo.addMediaItems(rest.map(::item))
        // on shuffle too, the mix follows the song in its own order (as Autoplay's songs do)
        if (before != null) setShuffleOrderQuiet(QueueEdit.appendOrder(before, rest.size))
        contextName = name; contextId = null; queueGen++
        Diag.add("queue", "car: radio from \"${song.title}\" -> ${rest.size} songs after it")
        edited()
    }

    fun applyVolumeLimit() { applyOutputVolume() }

    // ---- speed and long items ------------------------------------------------------------------------------------------------------
    // 0.5x to 3x with the pitch kept (pitch 1). The speed is remembered per item (spoken word and anything you changed), the speed last used on spoken
    // word is the default for the next audiobook or podcast, and a long item (20 minutes or more) remembers where you stopped. Rules: [SpeedPolicy].
    private val speedMem = ItemMemory.decode(prefs.speedMemory, 400)
    private val placeMem = ItemMemory.decode(prefs.placeMemory, 100)
    var speed = 1f; private set

    private fun applySpeed(s: Float) {
        speed = SpeedPolicy.clamp(s)
        applyRate()
    }

    // "Make a version" (3r1): one song heard as one of the styles while its sheet is open. It belongs to that song: the next one is never heard as it.
    private var versionOf: String? = null
    private var versionId: String? = null
    private fun version(t: Track? = current): SongVersionSound? = if (t != null && t.path == versionOf) SongVersionSound.of(versionId) else null
    /** The song's own speed with the version's on top: what a second of music really takes. */
    val heardSpeed: Float get() = speed * (version()?.speed ?: 1f)
    /** Turns [t] into the version [id] at once when it is the song playing (else as it starts), or back into itself (null). */
    fun setVersion(t: Track?, id: String?) { versionOf = t?.path?.takeIf { id != null }; versionId = id; applyRate(); fire() }
    private fun applyRate() {
        val v = version(); versionSound.set(v)
        val s = speed * (v?.speed ?: 1f)
        meter.rate(s, android.os.SystemClock.elapsedRealtime())
        exo.playbackParameters = androidx.media3.common.PlaybackParameters(s, v?.pitch ?: 1f)
    }

    /** Sets the speed and remembers it for this item (and as the spoken-word default when the item is spoken). */
    fun setSpeed(s: Float) {
        applySpeed(s)
        current?.let { t ->
            val spoken = SpeedPolicy.isSpoken(t.genre)
            speedMem.set(SpeedPolicy.keyOf(t.path), if (SpeedPolicy.remembers(t.genre, t.durationMs) && (spoken || speed != 1f)) speed.toDouble() else null)
            prefs.speedMemory = speedMem.encode()
            if (spoken) prefs.spokenSpeed = speed
        }
        fire()
    }
    /** Skip back 10 s / forward 30 s inside the item (the long-item buttons). */
    fun skipBy(ms: Long) { seekTo((exo.currentPosition + ms).coerceIn(0L, (durationMs - 1_000L).coerceAtLeast(0L))) }

    /** A new song starts: its remembered speed (else the spoken-word default, else 1x) and, for a long item, where it was left. */
    private fun startedItem(t: Track) {
        loud = levelFor(t); applyOutputVolume()
        val saved = speedMem.get(SpeedPolicy.keyOf(t.path))?.toFloat()
        applySpeed(SpeedPolicy.startSpeed(saved, t.genre, t.durationMs, prefs.spokenSpeed))
        if (!quietTransition && exo.currentPosition < 2_000L) {
            val at = SpeedPolicy.resumeAt(placeMem.get(SpeedPolicy.keyOf(t.path))?.toLong(), t.durationMs.takeIf { it > 0 } ?: exo.duration.coerceAtLeast(0L))
            if (at > 0L) selfSeekTo(exo.currentMediaItemIndex, at)
        }
    }

    /** Stores (or clears) the place of a long item; called with the current item while playing and with the old item when a song changes. */
    private fun rememberPlace(t: Track?, positionMs: Long, finished: Boolean = false) {
        if (t == null) return
        val dur = t.durationMs
        if (!SpeedPolicy.isLong(dur)) return
        val key = SpeedPolicy.keyOf(t.path)
        if (finished) placeMem.set(key, null) else if (SpeedPolicy.shouldSavePlace(positionMs, dur)) placeMem.set(key, positionMs.toDouble()) else if (positionMs >= dur - SpeedPolicy.FINISHED_MS) placeMem.set(key, null) else return
        prefs.placeMemory = placeMem.encode()
    }

    fun setSleepTimer(minutes: Int) {
        handler.removeCallbacks(sleepRunnable)
        sleepMinutes = minutes
        if (minutes > 0) {
            sleepEndsAt = android.os.SystemClock.elapsedRealtime() + minutes * 60_000L
            prefs.sleepEndsAtWall = System.currentTimeMillis() + minutes * 60_000L
            armSleep(SleepMode.MINUTES)
        } else { sleepEndsAt = 0L; prefs.sleepEndsAtWall = 0L; armSleep(SleepMode.OFF) }
    }
    /** After a kill and restart: a sleep timer that was still running carries on for what was left of it (it never fires late while playing nothing). */
    fun restoreSleepTimer() {
        val left = prefs.sleepEndsAtWall - System.currentTimeMillis()
        if (prefs.sleepEndsAtWall == 0L) return
        if (left <= 0L) { prefs.sleepEndsAtWall = 0L; return }
        sleepMinutes = ((left + 59_999L) / 60_000L).toInt()
        sleepEndsAt = android.os.SystemClock.elapsedRealtime() + left
        armSleep(SleepMode.MINUTES)
    }

    // ---- equalizer ---------------------------------------------------------

    /** Applies prefs.eq to the output. Presets are gain curves (dB) at reference frequencies, interpolated per hardware band. */
    fun applyEq() {
        try {
            equalizer?.release(); equalizer = null
            // the shared five bands when set (SharedEq, as the web's); else an older named preset from before them
            val shared = SharedEq.read(prefs.eqBands)
            if (shared != null && shared.all { it == 0 }) return
            val curve = shared?.let { b -> FloatArray(5) { b[it].toFloat() } } ?: EQ_PRESETS[prefs.eq] ?: return
            val ref = if (shared != null) SharedEq.HZ else REF_HZ
            val eq = Equalizer(0, exo.audioSessionId)
            val range = eq.bandLevelRange
            for (b in 0 until eq.numberOfBands) {
                val hz = eq.getCenterFreq(b.toShort()) / 1000f
                val db = interp(curve, hz, ref)
                eq.setBandLevel(b.toShort(), (db * 100).toInt().coerceIn(range[0].toInt(), range[1].toInt()).toShort())
            }
            eq.enabled = true
            equalizer = eq
        } catch (_: Exception) { equalizer = null }
    }

    private fun interp(g: FloatArray, hz: Float, ref: FloatArray = REF_HZ): Float {
        val x = ln(hz.coerceIn(ref.first(), ref.last()))
        for (i in 0 until ref.size - 1) {
            val a = ln(ref[i]); val b = ln(ref[i + 1])
            if (x <= b) return g[i] + (g[i + 1] - g[i]) * ((x - a) / (b - a))
        }
        return g.last()
    }

    // ---- transport ---------------------------------------------------------

    /** What the queue came from ("Bad Romance mix", a playlist name...), shown as "Playing from" in the Up next sheet. */
    var contextName: String? = null

    /** Where the queue was started for the listening log: "search" or "home" (a playlist is found by [contextName]; Autoplay's songs are known to Autoplay). */
    var listenFrom: String? = null; private set

    /** [contextId]: the playlist it came from, for the DJ's per-playlist switch (the Jellyfin playlist id when it has one, else the app's own id). */
    /** How many times a list was started with [play] in this run: the mini bar closed with its ✕ comes back on the next one. */
    @Volatile var plays = 0
        private set

    fun play(list: List<Track>, index: Int, shuffle: Boolean? = null, context: String? = null, contextId: String? = null, from: String? = null, pressed: Boolean = false) {
        val lastContext = contextName
        contextName = context; listenFrom = from; tapClock.asked("tap", android.os.SystemClock.uptimeMillis())
        // counted so a closed mini bar comes back when another song is picked (MiniDock)
        plays++
        // a new queue started by anything but an answer: the request still waiting is dropped
        if (!carryingOut) askGate.cancel()
        leftByNext = false
        // a song pressed in a list: the songs before it still come, after it (4z9). In the list that is playing already, what has played stays played and the order
        // still to come stands, shuffled or not (shuffle = true is a Shuffle button: nobody pressed that song; the first song counts only when its row was [pressed], Play on a page starts the list over, 5a1). The web's Play
        if ((index > 0 || pressed && index == 0) && index < list.size && shuffle != true && keepsNoPlace(list[index])) {
            if (interceptor == null && hasQueue && contextName == lastContext && contextId == this.contextId && (shuffle == null || shuffle == exo.shuffleModeEnabled)) {
                settleBurst()
                val at = QueueEdit.inThisQueue(queueTracks(), playOrderNow(), exo.currentMediaItemIndex, list, index, { it.path }, { it.path in autoplayPaths })
                if (at != null) { ensureService(); ensurePrepared(); skipTo(at); return }
            }
            if (index > 0 && (interceptor != null || !(shuffle ?: exo.shuffleModeEnabled))) { play(QueueEdit.pressedFirst(list, index), 0, shuffle, context, contextId, from); return }
        }
        if (interceptor?.play(list, index) == true) return
        if (list.isEmpty()) return
        // a big list (a whole library of thousands) starts from a window of songs round the chosen one; the rest follows in the background, in order
        // (see [QueueSplit]; owner, 26 Nov: the whole list in first took 2-5 s before the song started)
        val split = QueueSplit.plan(list.size, index, BIG_QUEUE)
        val first = if (split == null) list else list.subList(split.from, split.to)
        val chosen = if (split == null) index.coerceIn(0, list.lastIndex) else split.chosenInWindow
        queue = first
        // Next presses still settling belong to the old queue: they would land in the middle of this one (the car's Next then a playlist)
        dropBurst()
        // a new queue: the DJ's "this queue" switch goes back to untouched, and nothing from the old queue is said
        this.contextId = contextId; dj.newQueue(); djVoice?.clear(); refreshDjSettingsSoon(); autoplayPaths.clear(); putBack.clear(); this.pressed.clear(); queueGen++
        if (shuffle != null) { prefs.shuffle = shuffle; applyModes(leaving = true) }
        val gen = queueGen
        // on a weak line or none, what is on the phone plays first (owner, 9 Dec: "…" played songs that weren't downloaded, which then
        // wouldn't load); a song picked on purpose (not the list's first) still starts the queue
        val items = first.map(::item)
        val sig = signal()
        val order = if (exo.shuffleModeEnabled) OfflineFirst.order(ruled(QueueShuffle.start(first.size, chosen, weight = lean { first.getOrNull(it) }), 1) { first.getOrNull(it) }, { i -> items[i].localConfiguration?.uri?.scheme.let { it == "file" || it == "content" } }, sig, keepFirst = chosen != 0) else null
        val firstIndex = order?.firstOrNull() ?: chosen
        if (firstIndex != chosen) Diag.add("queue", "${sig.name.lowercase()} signal: the downloaded songs play first")
        exo.setMediaItems(items, firstIndex, 0L)
        // on shuffle: the chosen song first, then every other song (the player's own order for new items put the first song anywhere, skipping the
        // songs before it, and Autoplay's recommendations came after a few Nexts: owner, 6 Nov)
        // (what is fetched ahead was planned inside setMediaItems on the player's own order: planned again on this one)
        if (order != null) { setShuffleOrderQuiet(order); adaptUpcoming(); schedulePrefetch() }
        exo.prepare()
        exo.play()
        askedAnother()   // (not for one the app went on to by itself)
        djAsk()
        // started from a playlist or album: the DJ says so over the first song, "Shuffling Pop" or "Playing Pop" (once per queue start; a shuffle toggled later says nothing)
        // a song played from Search or Home: with First song on the DJ introduces it (owner, 6 Nov: "…")
        // (an answer's own queue is announced by the answer: 4i7, one voice at a time)
        if (!carryingOut) DjCoordinator.queueLine(context, from, djSettings.firstSong)?.let { djQueueStart(first[firstIndex], it) }
        ctx.startService(Intent(ctx, PlaybackService::class.java))
        handler.postDelayed({ checkQueueLow() }, 1500)
        if (split != null) addTheRest(list, split, gen)
    }

    /**
     * The songs round the window of a big queue, made off the main thread and put into the player a few hundred at a time (the player never waits on all of
     * them), the earlier songs in front of the window and the later ones behind it, so queue indices come out as the list's own. Dropped if another queue started.
     */
    private fun addTheRest(list: List<Track>, split: QueueSplit.Plan, gen: Int) {
        fillingGen = gen
        // (not in the moment the song has to start: a second of work on 14,372 songs, and the clearing up after it, stood in the way of its first sound; S10, 27 Dec)
        handler.postDelayed({ if (gen == queueGen) itemExec.execute {
            val t0 = android.os.SystemClock.elapsedRealtime()
            val items = try { list.map(::item) } catch (e: Exception) { Diag.add("error", "queue items: ${e.message ?: e.javaClass.simpleName}"); null }
            Diag.add("play", "${list.size} queue items made in ${android.os.SystemClock.elapsedRealtime() - t0} ms")
            if (items == null) return@execute
            val winSize = split.to - split.from
            var behindDone = 0; var aheadDone = 0
            fun step() {
                if (gen != queueGen) return
                val chunk = REST_CHUNK
                if (behindDone < split.from) {
                    val n = minOf(chunk, split.from - behindDone)
                    exo.addMediaItems(behindDone, items.subList(behindDone, behindDone + n)); behindDone += n
                } else if (split.to + aheadDone < list.size) {
                    val n = minOf(chunk, list.size - split.to - aheadDone)
                    exo.addMediaItems(behindDone + winSize + aheadDone, items.subList(split.to + aheadDone, split.to + aheadDone + n)); aheadDone += n
                }
                val finished = behindDone >= split.from && split.to + aheadDone >= list.size
                if (finished) {
                    fillingGen = -1
                    // on shuffle: the song playing now first, then every other (the order made for the window held only the window)
                    if (exo.shuffleModeEnabled) setShuffleOrderQuiet(QueueShuffle.start(exo.mediaItemCount, exo.currentMediaItemIndex, weight = lean(::trackAt)))
                    queueChanged(); adaptUpcoming(); schedulePrefetch(); persistNow()
                    Diag.add("play", "${list.size} songs in the player")
                } else { queue = queueTracks(); queueRev++; handler.post(::step) }
            }
            handler.post(::step)
        } }, REST_AFTER_MS)
    }

    /** Lists longer than this have their queue items made on [itemExec] (see [play]). */
    private val BIG_QUEUE = 400
    private val REST_CHUNK = 500
    /** The rest of a big queue is made this long after the tap. */
    private val REST_AFTER_MS = 1_200L
    private val itemExec = java.util.concurrent.Executors.newSingleThreadExecutor { r -> Thread(r, "queue-items").also { it.isDaemon = true } }

    /** Shuffle Songs: random start, shuffle mode forced on. */
    fun shuffleAll(list: List<Track>) = play(list, if (list.isEmpty()) 0 else list.indices.random(), true)

    /** The media session and notification live in the service: a queue restored after a kill has none until something starts it. */
    private fun ensureService() { try { ctx.startService(Intent(ctx, PlaybackService::class.java)) } catch (_: Exception) {} }
    /** Press and hold on Now Playing's cover: 2x while the finger is down, the pitch kept (Media3 time-stretches), then back to the speed it had.
     *  Not in a Jam (everyone would drift apart) or while another device is being controlled. */
    fun holdFast(on: Boolean) { if (interceptor != null && on) return; if (on) exo.setPlaybackSpeed(2f) else applyRate() }

    fun toggle() { if (interceptor?.toggle() == true) return; if (wantsToPlay) exo.pause() else if (hasQueue) { ensureService(); ensurePrepared(); rejoinIfLive(); exo.play() } }
    fun pause() { exo.pause() }
    fun resume() { if (hasQueue) { ensureService(); ensurePrepared(); rejoinIfLive(); exo.play() } }
    /** Starts [list] at [index] from [positionMs] (taking over playback from another device). */
    fun playFrom(list: List<Track>, index: Int, positionMs: Long, paused: Boolean = false) {
        if (list.isEmpty()) return
        queue = list; leftByNext = false
        dropBurst()
        contextId = null; dj.newQueue(); djVoice?.clear(); refreshDjSettingsSoon(); putBack.clear(); pressed.clear(); queueGen++
        exo.setMediaItems(list.map(::item), index.coerceIn(0, list.lastIndex), positionMs.coerceAtLeast(0))
        if (exo.shuffleModeEnabled) setShuffleOrderQuiet(QueueShuffle.start(list.size, index.coerceIn(0, list.lastIndex), weight = lean { list.getOrNull(it) }))
        exo.prepare(); if (paused) exo.pause() else exo.play()
        askedAnother()
        djAsk()
        ctx.startService(Intent(ctx, PlaybackService::class.java))
    }
    /** After an error the player sits idle and play() alone does nothing; this was why Play stopped working after a bad seek. */
    private fun ensurePrepared() { if (exo.playbackState == Player.STATE_IDLE || exo.playerError != null) { retries = 0; exo.prepare() } }
    private var retries = 0
    private var lastStarted: Track? = null
    private var retryKey: Pair<Int, String>? = null
    // ---- skip bursts ------------------------------------------------------------------------------------------------------------
    // Presses of Next/Previous that follow each other within BURST_MS are not each sent to the player (every one made it open a stream that the
    // next press abandoned: 45 presses took 25 s to settle). The first press acts at once; the rest only move a target, shown in the UI
    // straight away, and the player jumps there once, SETTLE_MS after the last press. The decision itself is [SkipBurst] (unit-tested).
    private val burstTarget: Int get() = burst.target
    private val commitBurst = Runnable {
        val t = burst.settle()
        if (t in 0 until exo.mediaItemCount) exo.seekTo(wentBackTo(t), 0L)
        goOnAsked()
        // the DJ waited for the burst to settle (a jump to the song that was already playing makes no transition to ask from)
        djAsk()
        fire()
    }
    /** The songs of this queue that were pressed: Previous does not bring them round again (5a1). */
    private val pressed = HashSet<String>()
    /** Previous to the song at [target]: the pressed songs left behind it go to the front of what played ([QueueEdit.wentBack]). Where [target] stands then. */
    private fun wentBackTo(target: Int): Int {
        val cur = exo.currentMediaItemIndex
        if (pressed.isEmpty() || target == cur) return target
        val o = playOrderNow(); val now = QueueEdit.wentBack(o, cur, target) { trackAt(it)?.path in pressed }
        if (now.contentEquals(o)) return target
        var at = target
        if (exo.shuffleModeEnabled) setShuffleOrderQuiet(now)
        else { val had = now.takeWhile { it > target }; had.forEachIndexed { k, i -> exo.moveMediaItem(i, k) }; at += had.size }
        edited()
        return at
    }
    private fun stepIndex(from: Int, forward: Boolean): Int {
        val tl = exo.currentTimeline
        if (tl.isEmpty) return -1
        val repeat = if (exo.repeatMode == Player.REPEAT_MODE_ONE) Player.REPEAT_MODE_OFF else exo.repeatMode
        val i = if (forward) tl.getNextWindowIndex(from, repeat, exo.shuffleModeEnabled) else tl.getPreviousWindowIndex(from, repeat, exo.shuffleModeEnabled)
        return if (i == C.INDEX_UNSET) (if (forward) 0 else from) else i
    }
    private fun skip(forward: Boolean): Boolean {
        val r = burst.press(android.os.SystemClock.uptimeMillis(), exo.currentMediaItemIndex) { from -> stepIndex(from, forward) }
        if (r == SkipBurst.Press.ACT_NOW) return false
        if (r == SkipBurst.Press.MOVED) { handler.removeCallbacks(commitBurst); handler.postDelayed(commitBurst, SETTLE_MS); fire() }
        return true
    }
    fun next() {
        Diag.add("skip", "next pressed at ${exo.currentMediaItemIndex + 1} of ${exo.mediaItemCount}${if (interceptor != null) " (a Jam or another device plays)" else ""}${if (exo.shuffleModeEnabled) ", shuffle on" else ""}")
        if (interceptor?.next() == true) return
        tapClock.asked("next", android.os.SystemClock.uptimeMillis())
        askedAnother(); leftByNext = true
        if (skip(true)) return
        if (exo.hasNextMediaItem()) exo.seekToNextMediaItem() else if (hasQueue) exo.seekTo(0, 0L)
        goOnAsked()
    }
    /** Next or Previous while FLACie itself had paused for a server that was away: that is asking for music, as Play is. The song came and stayed silent
     *  with the line long back (the weak walk, 26 Dec). A pause by the listener stays a pause. */
    private fun goOnAsked() { if (waitsForPlay) resume() }
    fun prev() {
        if (interceptor?.prev() == true) return
        askedAnother(); leftByNext = false
        if (skip(false)) return
        // live radio: Previous is always the station before (there is no start of a station to go back to; owner, 13 Dec: "…")
        if (liveNow) { if (exo.hasPreviousMediaItem()) exo.seekToPreviousMediaItem(); goOnAsked(); return }
        if (exo.currentPosition > 3000 || !exo.hasPreviousMediaItem()) exo.seekTo(0)
        else exo.seekTo(wentBackTo(exo.previousMediaItemIndex), 0L)
        goOnAsked()
    }
    // the listener's seeks (the seek bar, the wheel, the car, a headset, a remote): never taken for the player's own, so they stop a line the DJ is saying
    fun seekBy(ms: Long) { if (interceptor?.seek((exo.currentPosition + ms).coerceAtLeast(0)) == true) return; if (liveNow) return; ensurePrepared(); seekOrigin.clear(); jumpTo((exo.currentPosition + ms).coerceIn(0, (durationMs - 500).coerceAtLeast(0))) }
    fun seekTo(ms: Long) { if (interceptor?.seek(ms) == true) return; if (liveNow) return; rawSeek(ms) }
    /** Seeks without going through a Jam (the Jam itself uses this). */
    fun rawSeek(ms: Long) { ensurePrepared(); seekOrigin.clear(); jumpTo(ms.coerceIn(0, (durationMs - 250).coerceAtLeast(0))) }

    /** A jump within the song. The small copy of a weak line can't be jumped in ([StreamQuality.jumpNeedsOther]): the song then goes on from there in the
     *  server's version in parts, which can. */
    private fun jumpTo(ms: Long) {
        val t = current; val idx = exo.currentMediaItemIndex
        val uri = exo.currentMediaItem?.localConfiguration?.uri?.toString()
        if (ms <= 0 || t == null || uri == null || !StreamQuality.jumpNeedsOther(uri, exo.isCurrentMediaItemSeekable, wholeCached(uri)) || hlsUri(t) == null) { exo.seekTo(ms); return }
        forceHls.add(t.path)
        exo.replaceMediaItem(idx, item(t)); exo.seekTo(idx, ms); exo.prepare()
        Diag.add("quality", "\"${t.title}\" goes on at ${ms / 1000}s in parts: its small copy can't be jumped in")
    }

    /** Plays a single audio file opened from another app (file manager, browser, chat...). */
    fun playUri(uri: Uri) {
        val t = trackFromUri(uri) ?: return
        play(listOf(t), 0, shuffle = false)
    }

    private fun trackFromUri(uri: Uri): Track? {
        val mmr = MediaMetadataRetriever()
        return try {
            mmr.setDataSource(ctx, uri)
            fun tag(k: Int) = mmr.extractMetadata(k)?.trim()?.takeIf { it.isNotEmpty() }
            val name = try {
                ctx.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null }
            } catch (_: Exception) { null } ?: uri.lastPathSegment ?: "Audio"
            val size = if (uri.scheme == "file") (uri.path?.let { File(it).length() } ?: 0L) else try {
                ctx.contentResolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)?.use { if (it.moveToFirst()) it.getLong(0) else 0L } ?: 0L
            } catch (_: Exception) { 0L }
            val key = "u" + Integer.toHexString(uri.toString().hashCode())
            val art = App.of(ctx).art
            if (!art.has(key)) mmr.embeddedPicture?.let { try { art.save(key, it) } catch (_: Exception) {} }
            Track(
                path = uri.toString(), title = tag(MediaMetadataRetriever.METADATA_KEY_TITLE) ?: name.substringBeforeLast('.'),
                artist = tag(MediaMetadataRetriever.METADATA_KEY_ARTIST) ?: "", album = tag(MediaMetadataRetriever.METADATA_KEY_ALBUM) ?: "",
                albumArtist = "", genre = "", trackNo = 0, discNo = 0,
                durationMs = tag(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L, year = 0,
                isMusic = true, artKey = key.takeIf { art.has(it) }, mtime = System.currentTimeMillis(), size = size,
            )
        } catch (_: Exception) { null } finally { try { mmr.release() } catch (_: Exception) {} }
    }

    // ---- live radio (owner, 13 Dec: "…") ---------------------------------------
    // A station never cuts out: a drop, an end or a line with nothing more coming opens the same station again, at once and then every few seconds, for ever ([LiveReconnect]),
    // from the second it was heard to (the server keeps the station coming in meanwhile).
    // Play after a pause joins the station where it is now (as a radio does, the same on every device), not where it was paused. No seeking.

    /** The playing item is a live station. */
    val liveNow: Boolean get() = current?.let(LiveRadio::isLive) == true
    private val liveRetry = LiveReconnect()
    private var liveRejoin: Runnable? = null
    // how much sound this connection has brought, when more last came, and how far it was heard: for a line that is dead without saying so (2c9)
    private var liveHeard = false
    private var liveCame = 0L
    private var liveCameAt = 0L
    private var livePosMs = 0L
    private var livePosOf: String? = null
    // when sound last came over any connection, and when the server last answered a small question ([LiveReconnect.askLine]); an answer from before the last sound says nothing
    private var liveSoundAt = 0L
    private var liveUpAt = 0L
    private var liveAskAt = 0L
    private var liveAsking = 0
    private val liveAskExec = java.util.concurrent.Executors.newCachedThreadPool { r -> Thread(r, "radio-line").also { it.isDaemon = true } }
    /** Asks the server a few small things at once, over the connections the phone keeps open: the dead ones are closed, a good one is left ready. */
    private fun liveAsk(path: String) {
        if (liveAsking > 0 || LiveRadio.idOf(path) == null) return
        val web = com.ipodemu.library.FlacieWebClient(prefs)
        if (!web.available) return
        val asked = android.os.SystemClock.elapsedRealtime()
        liveAskAt = asked; liveAsking = LiveReconnect.ASKS
        repeat(LiveReconnect.ASKS) {
            liveAskExec.execute {
                val ok = web.answersWithin(LiveReconnect.ASK_MS)
                handler.post { liveAsking--; if (ok && liveUpAt < asked && livePosOf == path) liveUpAt = android.os.SystemClock.elapsedRealtime() }
            }
        }
    }
    // how near its live moment this phone's Wi-Fi lets a station be played (1w7): learned while one plays, used when the next is joined
    private val cushion by lazy { LiveCushion.decode(prefs.liveCushion) }
    private fun cushionCame(now: Long) { if (netWatch.metered) cushion.rest() else if (cushion.came(now)) prefs.liveCushion = cushion.encode() }
    private val liveWatch = object : Runnable {
        override fun run() {
            handler.removeCallbacks(this)
            if (!liveNow || !exo.playWhenReady) { cushion.rest(); return }
            handler.postDelayed(this, 500L)
            if (exo.playbackState != Player.STATE_READY && exo.playbackState != Player.STATE_BUFFERING) return
            val now = android.os.SystemClock.elapsedRealtime(); val pos = exo.currentPosition; val came = exo.bufferedPosition
            if (livePosOf != current?.path) { livePosOf = current?.path; cushion.rest(); livePosMs = 0L; liveHeard = false; liveCame = 0L; liveCameAt = now; liveSoundAt = now; liveUpAt = 0L }
            if (pos > 500 && exo.playbackState == Player.STATE_READY) { livePosMs = pos; liveHeard = true; StreamSupport.liveOf = StreamSupport.liveLine }
            if (came != liveCame) { liveCame = came; liveCameAt = now; liveSoundAt = now; cushionCame(now) }
            val quiet = now - liveCameAt; val upAgo = if (liveUpAt > liveSoundAt) now - liveUpAt else -1L
            val path = livePosOf ?: return
            if (LiveReconnect.askLine(liveHeard, quiet, now - liveAskAt, upAgo >= 0)) liveAsk(path)
            if (liveRejoin == null && LiveReconnect.dead(liveHeard, liveCame > 0, quiet, came - pos, upAgo)) {
                if (LiveReconnect.openedSince(quiet, upAgo)) { liveUpAt = 0L; liveAsk(path) }
                liveReconnect("nothing more comes", dead = true)
            }
        }
    }
    private var liveBufferingSince = -1L
    private val liveStall = object : Runnable {
        override fun run() {
            if (!liveNow || exo.playbackState != Player.STATE_BUFFERING || !exo.playWhenReady) return
            if (LiveReconnect.stalled(liveBufferingSince, android.os.SystemClock.elapsedRealtime())) liveReconnect("no sound for ${LiveReconnect.STALL_MS / 1000} s")
            else handler.postDelayed(this, 1_000L)
        }
    }
    /** What is heard on the live station playing (the server's /now, asked with this phone's place in the stream); null when it hasn't said. */
    @Volatile var onAir: LiveRadio.OnAir? = null; private set
    /** The station [onAir] belongs to. */
    @Volatile var onAirPath: String? = null; private set
    private val onAirExec = java.util.concurrent.Executors.newSingleThreadExecutor { r -> Thread(r, "radio-now").also { it.isDaemon = true } }
    private var onAirLost = 0
    private var onAirSince = 0L
    private val onAirPoll = object : Runnable {
        override fun run() {
            handler.removeCallbacks(this)
            val t = current
            val id = t?.let { LiveRadio.idOf(it.path) }
            if (t == null || !LiveRadio.isLive(t) || id == null) { if (onAir != null) { onAir = null; onAirPath = null; fire() }; return }
            if (onAirPath != t.path) { onAir = null; onAirPath = t.path; onAirSince = android.os.SystemClock.elapsedRealtime(); fire() }
            if (!wantsToPlay) return
            val web = com.ipodemu.library.FlacieWebClient(prefs)
            if (!web.available) { handler.postDelayed(this, 8_000L); return }
            val pos = exo.currentPosition / 1000.0
            onAirExec.execute {
                val asked = runCatching { web.radioNow(id, liveKey, pos, words = liveWords) }; val now = asked.getOrNull()
                handler.post {
                    if (current?.path != t.path) return@post
                    // an ask lost on the way (a phone changing masts) says nothing about the song: it and its lyrics stay, and it is asked again (4s1)
                    if (asked.isFailure && onAir != null && ++onAirLost <= 5) { handler.removeCallbacks(this); handler.postDelayed(this, 3_000L); return@post }
                    onAirLost = 0
                    val was = onAir; onAir = now
                    // only what is shown makes a change (the times it will next change move all the while)
                    fun shown(o: LiveRadio.OnAir?) = o?.let { listOf(it.title, it.artist, it.artUrl, it.says, it.songAt) }
                    if (shown(now) != shown(was)) { liveMetadata(t, now); fire() }
                    if (now != null && exo.isPlaying && interceptor == null) when (adBreak.heard(t, now, exo.currentPosition / 1000.0)) {
                        AdBreak.Act.READY -> adBreak.plan?.let(::breakWords)
                        AdBreak.Act.COVER -> adBreak.plan?.let { breakWords(it); coverBreak(it, android.os.SystemClock.uptimeMillis()) }
                        AdBreak.Act.NONE -> {}
                    }
                    handler.removeCallbacks(this); handler.postDelayed(this, AdBreak.lookAgainMs(now, exo.currentPosition / 1000.0, android.os.SystemClock.elapsedRealtime() - onAirSince).let { if (liveWords && now?.songAt == null) minOf(it, 3_000L) else it })
                }
            }
            // an answer that never comes: asked again
            handler.postDelayed(this, 15_000L)
        }
    }
    /** A live station's lyrics are on show: the server then works out by ear where in the song it is (owner, 16 Dec, queue 1s7). */
    @Volatile var liveWords = false
    /** The song Listen found and where the music in the room had got to: Now Playing marks that place on the seek bar (owner, 15 Dec, 1q3; as the web). */
    var carriedOn: Pair<String, Long>? = null

    /** This phone's own name on a station's stream (the web's LiveKey). */
    private val liveKey = java.util.UUID.randomUUID().toString().take(8)

    // ---- a station's ad breaks: what to do is [AdBreak]'s, the words and the voice the server's ----
    private val adBreak = AdBreak({ ti, ar -> ownCopy(ti, ar) }, { App.of(ctx).library.songs() }, { playedLately() }, { val ud = App.of(ctx).userData; synchronized(ud.plays) { ud.plays.filterValues { it >= 2 }.keys.toSet() } })
    /** The songs played in the last three hours: an ad break never brings one of them round again (owner, 17 Dec, 1x7). */
    private val playedAt = LinkedHashMap<String, Long>()
    private fun playedLately(): Set<String> { val since = System.currentTimeMillis() - 3 * 3_600_000L; return playedAt.filterValues { it > since }.keys }
    private var adBreakGen = -1
    /** The DJ's lines for the planned break, asked for once, as soon as it is planned. */
    private var adWords: Pair<AdBreak.Plan, Pair<DjCue, DjCue>?>? = null
    private fun breakWords(plan: AdBreak.Plan) {
        if (adWords?.first === plan) return
        adWords = plan to null
        val id = LiveRadio.idOf(plan.station.path) ?: return
        val mine = plan.song
        onAirExec.execute {
            // what everyone on the station has over this break, when your library has it too
            val ours = shared(id, mine, null)
            if (ours.path != mine.path) plan.song = ours
            val w = try { com.ipodemu.library.FlacieWebClient(prefs).radioBreak(id, plan.song.title, plan.song.artist) } catch (_: Exception) { null }
            if (w != null) handler.post { if (adWords?.first === plan) { adWords = plan to w; if (w.first.clip != null && current?.path == plan.station.path) voice().ready(w.first.clip, false) } }
        }
    }
    private fun shared(id: String, mine: Track, after: Track?): Track = try {
        val (ti, ar) = com.ipodemu.library.FlacieWebClient(prefs).radioCover(id, mine.title, mine.artist, mine.durationMs / 1000.0, after?.let { it.title to it.artist })
        if (ti.isBlank() || ti == mine.title && ar == mine.artist) mine else ownCopy(ti, ar) ?: mine
    } catch (_: Exception) { mine }
    /** "Play a song instead", on the station while its adverts are on. */
    fun askCover() { val st = advertsOn ?: return; adBreak.again(st)?.let { breakWords(it); coverBreak(it, android.os.SystemClock.uptimeMillis()) }; fire() }
    /** The station heard now is on adverts and was gone back to early ([AdBreak.advertsOn]). */
    val advertsOn: Track? get() = adBreak.advertsOn?.takeIf { it.path == current?.path }
    /** Over the adverts, the DJ first; the song as the line ends (at once when the voice can't be had within six seconds). */
    private fun coverBreak(plan: AdBreak.Plan, since: Long) {
        fun still() = current?.path == plan.station.path && exo.playWhenReady
        if (!still()) return
        val say = adWords?.takeIf { it.first === plan }?.second?.first
        if (say == null && android.os.SystemClock.uptimeMillis() - since < 6_000L) { handler.postDelayed({ coverBreak(plan, since) }, 200L); return }
        if (say?.clip != null) voice().say(say) else say?.let { App.of(ctx).ui.say(it.text) }
        Diag.add("radio", "ad break on \"${plan.station.title}\": \"${plan.song.title}\" over it${if (say?.clip == null) ", with no DJ voice" else ""}")
        val from = android.os.SystemClock.uptimeMillis()
        fun go() {
            if (!still()) return
            if (djVoice?.speaking == true && android.os.SystemClock.uptimeMillis() - from < 30_000L) { handler.postDelayed({ go() }, 150L); return }
            val at = exo.currentMediaItemIndex
            adBreak.covering(); adBreakGen = queueGen; adCoverFails = 0; adCoverBpm = 0.0
            // only the song: the player reads on into what comes next, and the station must not be read before its adverts are over (that would use up what
            // FLACie Web recorded of it). It is put next when they are ([coverPoll])
            exo.addMediaItem(at + 1, item(plan.song)); queueChanged()
            exo.seekTo(at + 1, 0L)
            handler.removeCallbacks(coverPoll); handler.postDelayed(coverPoll, 1_000L)
            // the same song at the same place as everyone else on the station (owner, 17 Dec, 2a4)
            val sid = LiveRadio.idOf(plan.station.path); val song = plan.song
            if (sid != null) onAirExec.execute {
                val since0 = android.os.SystemClock.uptimeMillis()
                val (ago, beat) = try { com.ipodemu.library.FlacieWebClient(prefs).radioCoverBegan(sid, song.title, song.artist) } catch (_: Exception) { 0.0 to 0.0 }
                adCoverBpm = beat
                if (ago > 1.5) handler.post { if (current?.path == song.path && breakOn != null) exo.seekTo((ago * 1000).toLong() + android.os.SystemClock.uptimeMillis() - since0) }
            }
        }
        handler.postDelayed({ go() }, 150L)
        // FLACie Web records the station from the first advert on
        val id = LiveRadio.idOf(plan.station.path) ?: return
        val from0 = onAir?.quietAt ?: (exo.currentPosition / 1000.0)
        onAirExec.execute { try { com.ipodemu.library.FlacieWebClient(prefs).radioLeave(id, liveKey, from0).let { (_, usual) -> handler.post { adBreak.usualSecs = usual } } } catch (_: Exception) {} }
    }
    /** The station whose adverts the playing song covers, while it does: every screen says so (owner, 17 Dec, 1y0: "…"); [breakEnding]: its music is back. */
    val breakOn: Track? get() = adBreak.back?.takeIf { adBreakGen == queueGen && current?.let(LiveRadio::isLive) != true }
    val breakEnding: Boolean get() = adBreak.ending
    /** Your songs over this station's adverts, for Up next (4l9): on now, or ready for the break. */
    val overAdverts: List<Track> get() = if (breakOn != null || adBreak.plan?.station?.path == current?.path) adBreak.over else emptyList()
    /** The station heard, or left for its adverts: its id, this phone's name there, and the seconds into its stream. */
    fun stationHeard(): Triple<String, String, Double>? = (breakOn ?: current?.takeIf(LiveRadio::isLive))?.let { LiveRadio.idOf(it.path) }?.let { Triple(it, liveKey, exo.currentPosition / 1000.0) }
    /** Back to the station now, adverts or not. */
    fun backToRadio() { val st = breakOn ?: return; if (exo.isPlaying) stationNow(st) else { stationNext(st); exo.seekTo(exo.currentMediaItemIndex + 1, 0L); exo.playWhenReady = true } }
    /** The station now, your song going on until it is really heard. It is put in the queue only then: read ahead and jumped to, it would be asked for twice. */
    private fun stationNow(station: Track) {
        val on = exo.currentMediaItem ?: return
        if (songGoesOn.waiting) return
        goesOnLoud = loud
        songGoesOn.ready(on) { ok ->
            if (breakOn?.path != station.path || exo.currentMediaItem?.mediaId != on.mediaId) { songGoesOn.drop(); return@ready }
            if (!exo.playWhenReady) { songGoesOn.drop(); adBreak.notYet(); return@ready }
            stationNext(station); exo.seekTo(exo.currentMediaItemIndex + 1, 0L)
            if (ok) songGoesOn.carry(station.path)
        }
    }
    /** Your song is nearly over: when nothing of the station is at hand by its end, the song goes on over the wait. */
    private fun stationSoon(station: Track) {
        val on = exo.currentMediaItem ?: return
        if (songGoesOn.waiting || exo.totalBufferedDuration > exo.duration - exo.currentPosition + 1_500L) return
        goesOnLoud = loud
        songGoesOn.ready(on) { ok -> if (ok && exo.currentMediaItem?.mediaId == station.path) stationStarted(station) }
    }
    private fun stationStarted(station: Track) { if (songGoesOn.waiting) { if (exo.playbackState == Player.STATE_READY) songGoesOn.drop() else songGoesOn.carry(station.path) } }
    private fun stationNext(station: Track) {
        val at = exo.currentMediaItemIndex
        if (trackAt(at + 1)?.path != station.path) { exo.addMediaItem(at + 1, item(station)); queueChanged() }
    }
    private var adCoverFails = 0
    /** The beat of the song over the adverts (the server measured it), so the part left out of it is whole bars. */
    @Volatile private var adCoverBpm = 0.0
    /** While your song covers the adverts: has the station's next song begun? */
    private val coverPoll = object : Runnable {
        override fun run() {
            handler.removeCallbacks(this)
            val station = breakOn ?: return
            val id = LiveRadio.idOf(station.path) ?: return
            onAirExec.execute {
                var failed = false
                val over = try { com.ipodemu.library.FlacieWebClient(prefs).radioWaiting(id, liveKey) } catch (_: Exception) { failed = true; null }
                handler.post {
                    if (breakOn?.path != station.path) return@post
                    // the server has lost the station, or can't be reached: the song plays out, then the station as it is
                    adCoverFails = if (over == null) adCoverFails + 1 else 0
                    val at = exo.currentPosition / 1000.0; val len = exo.duration.takeIf { it > 0 }?.div(1000.0) ?: 0.0
                    when (val k = if (exo.isPlaying) adBreak.tick(at, len, over, adCoverBpm) else AdBreak.Tick.None) {
                        AdBreak.Tick.None -> if (adCoverFails >= 3 && len > 0 && len - at < 8) stationNext(station)
                        AdBreak.Tick.StationNext -> { stationNext(station); fire() }
                        AdBreak.Tick.Station -> stationNow(station)
                        AdBreak.Tick.Ending -> stationSoon(station)
                        is AdBreak.Tick.Cut -> { stationNext(station); exo.seekTo((k.toSecs * 1000).toLong()); fire() }
                        is AdBreak.Tick.More -> { val on = current; onAirExec.execute { val t = shared(id, k.song, on); handler.post { if (current?.path == on?.path && breakOn != null) { adBreak.moreIs(t); exo.addMediaItem(exo.currentMediaItemIndex + 1, item(t)); queueChanged() } } } }
                    }
                    if (failed) Diag.add("radio", "the server didn't say whether the break is over")
                    handler.removeCallbacks(this); handler.postDelayed(this, 1_500L)
                }
            }
        }
    }
    /** A song or station started while a break is covered: back to the station when it is not it, and the DJ says so when it is. */
    private fun breakStarted(t: Track) {
        if (adBreak.back == null) return
        if (adBreakGen != queueGen) { adBreak.cancel(); return }
        val station = adBreak.back ?: return
        when (adBreak.started(t)) {
            AdBreak.Then.NONE -> {}
            AdBreak.Then.GO_BACK -> handler.post {
                val at = exo.currentMediaItemIndex
                exo.addMediaItem(at + 1, item(station)); queueChanged(); exo.seekTo(at + 1, 0L)
            }
            AdBreak.Then.IS_BACK -> handler.post {
                stationStarted(station)
                // the station is in the queue once again: the one before the break and the break's songs go
                val at = exo.currentMediaItemIndex
                (at - 1 downTo maxOf(0, at - 8)).firstOrNull { trackAt(it)?.path == station.path }?.let { exo.removeMediaItems(it, at); queueChanged() }
                adWords?.second?.second?.let { if (it.clip != null) voice().say(it) else App.of(ctx).ui.say(it.text) }
            }
        }
    }

    // a silence on a station that was heard: since when, on which one and how far in; told to the server once it is over, which writes it down with its cause (1h4)
    private var liveQuietAt = 0L
    private var liveQuietOf: String? = null
    private var liveQuietPos = 0L
    private fun liveQuiet() {
        val path = current?.path ?: return
        if (liveQuietAt == 0L && liveNow && liveHeard && livePosOf == path && exo.playWhenReady) { liveQuietAt = android.os.SystemClock.elapsedRealtime(); liveQuietOf = path; liveQuietPos = livePosMs }
    }
    private fun liveHeardAgain() {
        val since = liveQuietAt; if (since == 0L) return
        liveQuietAt = 0L
        val path = liveQuietOf; val id = path?.let { LiveRadio.idOf(it) } ?: return
        if (current?.path != path || !exo.playWhenReady) return
        val secs = (android.os.SystemClock.elapsedRealtime() - since) / 1000.0; if (secs < 0.3) return
        Diag.add("radio", "\"${current?.title}\" silent for ${"%.1f".format(java.util.Locale.ROOT, secs)} s")
        val at = liveQuietPos / 1000.0; val web = com.ipodemu.library.FlacieWebClient(prefs)
        if (web.available) liveAskExec.execute { try { web.radioSilent(id, liveKey, secs, at) } catch (_: Exception) { } }
    }

    private fun liveState(state: Int) {
        if (!liveNow) { liveQuietAt = 0L; liveBufferingSince = -1L; handler.removeCallbacks(liveStall); return }
        when (state) {
            Player.STATE_READY -> { liveHeardAgain(); liveRetry.playing(); liveServerFails = 0; handler.post(liveWatch); liveBufferingSince = -1L; handler.removeCallbacks(liveStall); handler.post(onAirPoll) }
            Player.STATE_BUFFERING -> if (exo.playWhenReady) {
                liveQuiet()
                if (liveBufferingSince < 0) liveBufferingSince = android.os.SystemClock.elapsedRealtime()
                handler.removeCallbacks(liveStall); handler.postDelayed(liveStall, 1_000L)
            }
            Player.STATE_ENDED -> { liveQuiet(); liveReconnect("its stream ended") }
            else -> {}
        }
    }

    private var liveServerFails = 0
    private var liveFailedAt = 0L
    /** The station as played through the server, while its own address stands in for it. */
    private var liveServer: Track? = null
    private fun liveSwap(from: Track, to: Track) {
        val idx = exo.currentMediaItemIndex
        queue = queue.map { if (it.path == from.path) to else it }; queueRev++; liveServerFails = 0
        exo.replaceMediaItem(idx, item(to))
    }
    private fun liveError(error: androidx.media3.common.PlaybackException) {
        val t = current ?: return; var toServer = false
        liveQuiet()
        val code = ((error.cause as? androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException)?.responseCode) ?: 0
        // the station's own address, when the phone has it: at once if the server forgot the station (it restarted and nobody listed it since),
        // after a few tries in a row if the server can't be reached or fails (owner, 13 Dec: "…")
        if (LiveRadio.idOf(t.path) != null) {
            val now = android.os.SystemClock.elapsedRealtime()
            liveServerFails = if (code == 0 || code >= 500) liveServerFails + 1 else 0
            if (liveServerFails <= 1) liveFailedAt = now
            if (code == 404 || LiveReconnect.ownAddress(liveServerFails, now - liveFailedAt, netWatch.online)) LiveRadio.stationOf(t)?.let { st ->
                val own = LiveRadio.asTrack(st)
                Diag.add("radio", "\"${st.name}\" ${if (code == 404) "not known to the server" else "the server didn't answer"}: its own address")
                liveServer = if (code == 404) null else t
                liveSwap(t, own)
            }
        } else liveServer?.let { s ->
            // its own address dropped too: the server's again, with the song names and the ad breaks (before, it stayed without them until the station was picked again)
            if (LiveRadio.idOf(s.path)?.let { LiveRadio.known[it]?.url } == t.path) { Diag.add("radio", "\"${s.title}\" through the server again"); liveServer = null; liveSwap(t, s); toServer = true }
        }
        liveReconnect("${error.errorCodeName}${if (code > 0) " http $code" else ""}", toServer = toServer)
    }

    /** Opens the live station at [index] (the one playing) afresh after the next wait; Play or Pause stays as the person left it. */
    private fun liveReconnect(why: String, index: Int = exo.currentMediaItemIndex, dead: Boolean = false, toServer: Boolean = false) {
        val path = trackAt(index)?.path ?: return
        val wait = if (toServer) liveRetry.ownFailed() else if (dead) liveRetry.died() else liveRetry.failed()
        Diag.add("radio", "\"${trackAt(index)?.title}\" $why: again in $wait ms")
        liveRejoin?.let(handler::removeCallbacks)
        val r = Runnable { liveRejoin = null; if (exo.currentMediaItemIndex == index && trackAt(index)?.path == path) rejoinLive(index, if (livePosOf == path) livePosMs else 0L) }
        liveRejoin = r
        handler.postDelayed(r, wait)
    }

    /** The station from where it is now, or on from [heardMs] of the connection that dropped: a fresh connection (stop, then prepare again) instead of the buffered past. */
    private fun rejoinLive(index: Int, heardMs: Long = 0L) {
        liveBufferingSince = -1L; liveCame = 0L; liveCameAt = android.os.SystemClock.elapsedRealtime(); StreamSupport.liveAtMs = heardMs
        if (heardMs == 0L) { liveRejoin?.let(handler::removeCallbacks); liveRejoin = null; livePosMs = 0L }
        handler.postDelayed(liveWatch, 500L)
        exo.stop(); selfSeekTo(index, 0L); exo.prepare()
    }

    /** Play pressed on a paused live station: it joins the station where it is now. */
    private fun rejoinIfLive() { if (liveNow && !exo.playWhenReady) { liveQuietAt = 0L; liveHeard = false }; if (liveNow && !exo.playWhenReady) rejoinLive(exo.currentMediaItemIndex) }

    // ---- weak connections -------------------------------------------------------------------------------------------------------------
    // Songs from Jellyfin stream as the original file, read straight through a big buffer (StreamSupport.loadControl: three to ten minutes ahead) and the
    // disk cache, and the player reads on into the next songs as soon as the playing one is in, so a dead zone is usually covered by audio already on
    // the phone. When the line does drop, the read is retried patiently (NetPatience) and the song carries on from exactly where it stopped.
    // There used to be an automatic switch to Jellyfin's live conversion (HLS) after two stalls in two minutes, for ten minutes. It is gone (owner,
    // 30 Oct, docs/playback-audit-2026-10-30.md): the conversion is made on the fly in short pieces, and on a weak signal pieces were lost or made again
    // from a slightly different place, so songs jumped ahead ("…"); swapping the next songs over also threw away what the
    // player had already read ahead of them, and the conversion is never cached, so every song started cold from the network. It stays only where it
    // is needed: a format this phone can't decode, and "Data saver" pinned in Settings > Streaming quality ("Automatic" now means the original).

    private var lastState = Player.STATE_IDLE
    private var seeking = false
    private val stalls = ArrayDeque<Long>()
    private val dataSaver: Boolean get() = prefs.streamQuality == 2
    /** True while the lower-bitrate stream is the one in use (for the UI). */
    val usingDataSaver: Boolean get() = exo.currentMediaItem?.let { isHls(it) } == true

    /** The stream ran dry while playing: only logged now (how often, where), for the next audit. */
    /** While the song stays dry (not playing, so the 5 s tick is off): the signal and a switch to the banked copy are looked at every 2 s. */
    private val dryCheck = object : Runnable {
        override fun run() {
            if (exo.playbackState != Player.STATE_BUFFERING || !exo.playWhenReady) return
            refreshSignal(); checkMidSwap(stalled = true); handler.postDelayed(this, 2_000L)
        }
    }

    private fun registerStall() {
        val now = System.currentTimeMillis()
        stalls.addLast(now)
        while (stalls.isNotEmpty() && now - stalls.first() > 120_000) stalls.removeFirst()
        android.util.Log.w("FLACie", "stream stall #${stalls.size} in 2 min at ${exo.currentPosition}ms on ${current?.title}, ${exo.totalBufferedDuration}ms buffered")
        Diag.add("stall", "#${stalls.size} in 2 min at ${exo.currentPosition / 1000}s of \"${current?.title}\" (${exo.totalBufferedDuration}ms buffered)")
        refreshSignal(); checkMidSwap(stalled = true)
        handler.removeCallbacks(dryCheck); handler.postDelayed(dryCheck, 2_000L)
    }

    // the server restarts under a playing song (4j6): after ten silent seconds it is paused where it is, so it does not start by itself later ([ServerAway])
    private var stalledAt = -1L
    @Volatile private var serverAwayAt = -1L
    private fun silentFromNow() { stalledAt = android.os.SystemClock.elapsedRealtime(); handler.removeCallbacks(awayCheck); handler.postDelayed(awayCheck, ServerAway.HOLD_MS) }
    private fun silentTooLong() = ServerAway.hold(stalledAt, serverAwayAt, android.os.SystemClock.elapsedRealtime(), liveNow, exo.playWhenReady)
    /** Another song asked for by a person: its own ten seconds. */
    private fun askedAnother() { if (stalledAt >= 0) silentFromNow() }
    private fun waitForPlay() {
        val away = serverAwayAt >= stalledAt; stalledAt = -1L; exo.pause(); waitsForPlay = true
        val says = if (away) ServerAway.SAYS else ServerAway.SAYS_LONG
        Diag.add("stall", "${if (away) "the server is away" else "silent for minutes"}: \"${current?.title}\" waits, paused")
        App.of(ctx).ui.say(says, warn = true); if (carControllers > 0) carNote(says)
    }
    private val awayCheck = object : Runnable {
        override fun run() {
            if (stalledAt < 0 || !exo.playWhenReady) { stalledAt = -1L; return }
            if (silentTooLong()) waitForPlay() else handler.postDelayed(this, 1_000L)
        }
    }

    /** A streamed song (playing or next) is still coming in: the download queue (songs kept offline) holds back meanwhile, so the two don't share a
     *  weak signal ([PrefetchPlan.streamNeedsLine]). Kept up to date on the main thread, read by the download worker's thread. */
    @Volatile var streamNeedsLine = false; private set
    private fun noteLine() {
        val i = exo.currentMediaItemIndex
        val near = (i until minOf(i + 2, exo.mediaItemCount)).any { k -> i >= 0 && isNetwork(exo.getMediaItemAt(k)) }
        streamNeedsLine = PrefetchPlan.streamNeedsLine(exo.isLoading, exo.playWhenReady, near)
    }
    private fun isNetwork(mi: MediaItem): Boolean = mi.localConfiguration?.uri?.scheme.let { it == "http" || it == "https" || it == "smb" }

    private val jfStreamRe = Regex("^(https?://[^/]+(?:/[^?]*?)?)/Audio/([0-9a-fA-F]{32})/stream")
    /** The lower-bitrate version of a Jellyfin song, or null for anything else (local files, the NAS, downloads). */
    private fun hlsUri(t: Track): Uri? {
        val m = jfStreamRe.find(t.path) ?: return null
        val uid = prefs.accountUserId.ifBlank { return null }
        return Uri.parse("${m.groupValues[1]}/Audio/${m.groupValues[2]}/universal?UserId=$uid&DeviceId=${prefs.deviceId}&MaxStreamingBitrate=320000" +
            "&Container=aac&TranscodingContainer=ts&TranscodingProtocol=hls&AudioCodec=aac&MaxAudioChannels=2&StartTimeTicks=0")
    }

    /**
     * Apple Lossless on a phone that has no decoder for it: FLACie Web decodes the song itself (its own ALAC decoder, no ffmpeg and no Jellyfin conversion) and sends
     * WAV, which plays and seeks anywhere. Only when FLACie Web is set up and this is a Jellyfin song; null otherwise (the Jellyfin conversion is the fallback).
     */
    private fun ownAlacUri(t: Track): Uri? {
        val web = prefs.flacieWebUrl.trimEnd('/'); if (web.isBlank() || !prefs.hasJellyfinAccount) return null
        if (t.filePath.substringAfterLast('.', "").lowercase() !in setOf("m4a", "alac", "mp4")) return null
        val id = jfStreamRe.find(t.path)?.groupValues?.get(2) ?: return null
        val codec = AudioFacts.of(t)?.codec
        // developer switch: an empty file named force-own-alac in the app's external files folder sends every .m4a through the server's decoder, to test it on a phone that has an ALAC decoder
        val forceTest = java.io.File(ctx.getExternalFilesDir(null), "force-own-alac").exists() && (codec.isNullOrBlank() || codec.equals("alac", true))
        val alac = (codec.equals("alac", true) && !hasAlacDecoder) || forceTest
        val forcedUnknown = t.path in forceHls && codec.isNullOrBlank()
        return if (alac || forcedUnknown) Uri.parse("$web/api/alac?id=$id") else null
    }

    private fun needsTranscode(t: Track) = PlaySource.cannotRead(t.filePath) || t.path in forceHls ||
        (AudioFacts.of(t)?.codec.equals("alac", true) && !hasAlacDecoder)   // Apple lossless: only where the phone has no decoder for it (many have none and stay silent)

    /** Songs that failed to decode here and are played through the server's conversion from now on. */
    private val forceHls = HashSet<String>()

    /** Songs fetched fresh after they never got going ([StartWatch]): they stream from the server, not from a downloaded file, for the rest of this run. */
    private val freshPaths = HashSet<String>()
    /** The song loading at its start, and since when (elapsed clock); null once it plays. */
    private var startLoad: Pair<String, Long>? = null
    private var startFreshTried = false
    private val startCheck = Runnable { checkStart() }

    /** Follows a song from the start of its loading until it plays (see [StartWatch]). */
    private fun watchStart(state: Int) {
        // live radio has its own watch (liveState): a station is never skipped for a song on the phone
        if (liveNow) { startLoad = null; handler.removeCallbacks(startCheck); return }
        val path = current?.path
        if (state == Player.STATE_BUFFERING && exo.playWhenReady && exo.currentPosition < 1000 && path != null) {
            if (startLoad?.first != path) { startLoad = path to android.os.SystemClock.elapsedRealtime(); startFreshTried = false }
            handler.removeCallbacks(startCheck); handler.postDelayed(startCheck, 2_000)
        // a dead zone: the start fails and is retried (IDLE with an error between tries). The watch goes on through that: it used to start over at
        // every try, so the song was never fetched fresh, skipped or swapped for one on the phone, and loaded for ever (owner, 3 Dec, in the car)
        } else if (state == Player.STATE_IDLE && exo.playerError != null && exo.playWhenReady && startLoad?.first == path) {
            handler.removeCallbacks(startCheck); handler.postDelayed(startCheck, 2_000)
        } else if (state != Player.STATE_BUFFERING) { startLoad = null; handler.removeCallbacks(startCheck) }
    }

    /** The next song in play order (shuffle too) that plays without signal: downloaded, or fetched whole into the cache. -1 when none. */
    private fun nextLocalIndex(): Int = upNext(60).firstOrNull { (i, _) -> readyAt(i) }?.first ?: -1

    /** [uri] is whole in the stream cache (fetched ahead, or played through). */
    private fun wholeCached(uri: String): Boolean = try {
        val c = StreamSupport.cache(ctx)
        val len = androidx.media3.datasource.cache.ContentMetadata.getContentLength(c.getContentMetadata(uri))
        len > 0 && c.isCached(uri, 0, len)
    } catch (_: Exception) { false }

    /** The queue item at [i] plays with no signal: a file on the phone, or a stream that is whole in the cache. */
    private fun readyAt(i: Int): Boolean {
        val u = (if (i in 0 until exo.mediaItemCount) exo.getMediaItemAt(i).localConfiguration?.uri else null) ?: return false
        if (u.scheme == "file" || u.scheme == "content" || (StreamSupport.cacheable(u) && wholeCached(u.toString()))) return true
        // its banked small copy counts too: the item is switched to it as it comes up ([playReadyNow], [adaptUpcoming])
        return trackAt(i)?.let { opusUri(it)?.let(::wholeCached) == true } == true
    }

    /** The original stream of [t] and its small Opus copy (null when Jellyfin can't make one). */
    private fun streamUri(t: Track): String = com.ipodemu.library.JellyfinPaths.rebase(t.path, prefs.jellyfinUrl)
    private fun opusUri(t: Track): String? = if (prefs.accountUserId.isBlank()) null else com.ipodemu.library.JellyfinPaths.opusUrl(streamUri(t), prefs.accountUserId, prefs.deviceId)
    /** [t]'s small copy is banked whole and its original isn't. */
    private fun bankedOnly(t: Track): Boolean = opusUri(t)?.let(::wholeCached) == true && !wholeCached(streamUri(t))

    /** [t] plays with no signal: downloaded, the phone's own music, or whole in the cache in either of the versions it streams as. The lists dim the
     *  rest when there is no signal (as Spotify greys them), and the offline mix picks from these. */
    fun onPhone(t: Track): Boolean {
        if (t.path.startsWith("content:") || t.path.startsWith("file:") || t.path.startsWith("/")) return true
        if (App.of(ctx).offline.localFile(t) != null) return true
        if (wholeCached(streamUri(t))) return true
        return opusUri(t)?.let(::wholeCached) == true
    }

    /** Songs that would not start and were put back behind the next song ([KeepPlan.giveUp]), by path, for this queue. */
    private val putBack = HashMap<String, Int>()

    /** The song at [ready] plays now, and the stuck song at [stuck] plays right after it ([QueueEdit.bringForward]): nothing is lost. */
    private fun playReadyNow(stuck: Int, ready: Int) {
        val at = if (exo.shuffleModeEnabled) {
            setShuffleOrderQuiet(QueueEdit.bringForward(playOrderNow(), stuck, ready)); ready
        } else {
            val to = if (ready > stuck) stuck else stuck - 1
            exo.moveMediaItem(ready, to); to
        }
        // the song that's ready may be ready as its banked small copy: its item follows what it plays from now
        trackAt(at)?.let { t -> val fresh = item(t); if (fresh.localConfiguration?.uri != exo.getMediaItemAt(at).localConfiguration?.uri) exo.replaceMediaItem(at, fresh) }
        selfSeekTo(at, 0L); exo.prepare(); edited()
    }

    /** The stuck song at [stuck] goes behind the song after it, which plays now ([QueueEdit.putBack]). */
    private fun putStuckBack(stuck: Int) {
        val next = if (exo.shuffleModeEnabled) {
            val o = QueueEdit.putBack(playOrderNow(), stuck); setShuffleOrderQuiet(o); o[o.indexOf(stuck) - 1]
        } else {
            exo.moveMediaItem(stuck, stuck + 1); stuck
        }
        selfSeekTo(next, 0L); exo.prepare(); edited()
    }

    /** No signal and nothing in the queue plays without it: songs on the phone (played lately first, then downloads) go in before the stuck song,
     *  which plays when they are done or the signal is back. Returns the first one's title, or null when the phone has none. */
    private fun offlineMix(stuck: Int): String? {
        val queued = (0 until exo.mediaItemCount).mapNotNull { trackAt(it)?.path }.toSet()
        val byPath = LinkedHashMap<String, Track>()
        for (t in recentKept() + App.of(ctx).offline.downloadedTracks()) if (t.path !in byPath && t.path !in queued) byPath[t.path] = t
        val picked = OfflineMix.pick(byPath.keys.toList(), queued).mapNotNull { byPath[it] }.filter(::onPhone)
        if (picked.isEmpty()) return null
        val before = if (exo.shuffleModeEnabled) playOrderNow() else null
        exo.addMediaItems(stuck, picked.map(::item))
        if (before != null) setShuffleOrderQuiet(QueueEdit.insertBefore(before, stuck, picked.size))
        selfSeekTo(stuck, 0L); exo.prepare(); edited()
        return picked.first().title
    }

    // ---- songs played lately that are whole on the phone ([RecentKept]) ----
    private val recentFile by lazy { File(ctx.filesDir, "recent-kept.json") }
    @Volatile private var recent: List<Track>? = null
    private fun recentKept(): List<Track> = recent ?: (try { QueueStore.decode(recentFile.readText())?.tracks } catch (_: Exception) { null } ?: emptyList()).also { recent = it }
    /** [t] just played and is whole on the phone: it heads the list (saved off the main thread). */
    private fun keptRecently(t: Track) {
        val now = recentKept()
        val paths = RecentKept.add(now.map { it.path }, t.path)
        val byPath = (listOf(t) + now).associateBy { it.path }
        val list = paths.mapNotNull { byPath[it] }
        recent = list
        browseExec.execute { try { recentFile.writeText(QueueStore.encode(list, 0, 0L)) } catch (_: Exception) { } }
    }

    /** The song before the current one, when the change happened: kept in the recent list if it is whole on the phone. */
    private var previousItem: MediaItem? = null
    private fun rememberPrevious(now: MediaItem?) {
        val prev = previousItem
        previousItem = now
        val t = prev?.localConfiguration?.tag as? Track ?: return
        val u = prev.localConfiguration?.uri ?: return
        if (StreamSupport.cacheable(u)) browseExec.execute { if (wholeCached(u.toString())) handler.post { keptRecently(t) } }
    }

    /** What happens to the music and why, in the one place for short messages (3s5), as the web's OnProblem: a warning, eight seconds. */
    private fun sayLine(text: String, line: SignalState? = null) = App.of(ctx).ui.sayAnywhere(ctx, text, warn = true, ms = com.ipodemu.player.Snack.WARN_MS,
        glyph = when (line) { SignalState.OFFLINE -> com.ipodemu.player.Glyph.SIGNAL_OFF; SignalState.WEAK -> com.ipodemu.player.Glyph.SIGNAL_WEAK; else -> null })

    /** No signal and the song now starting isn't on the phone: the next one that is plays at once (it was a 6 s wait), this one right after it. */
    private fun offlineSkipAhead() {
        if (liveNow) return
        val i = exo.currentMediaItemIndex
        if (i < 0 || signal() != SignalState.OFFLINE || readyAt(i)) return
        val r = nextLocalIndex()
        if (r < 0) return
        Diag.add("skip", "no signal: \"${trackAt(r)?.title}\" from the phone before \"${trackAt(i)?.title}\"")
        sayLine(SignalText.phoneFirst(SignalState.OFFLINE, trackAt(r)?.title, trackAt(i)?.title), SignalState.OFFLINE)
        playReadyNow(i, r)
    }

    /** The playing song is stuck loading at its start (shown under it while the signal is weak). */
    fun startingSlowly(): Boolean = startLoad?.let { android.os.SystemClock.elapsedRealtime() - it.second > 3_000 } == true
    private var startSaid = false

    private fun checkStart() {
        val (path, since) = startLoad ?: return
        val t = current
        val stuck = exo.playbackState == Player.STATE_BUFFERING || (exo.playbackState == Player.STATE_IDLE && exo.playerError != null)
        if (t == null || t.path != path || !stuck || exo.currentPosition >= 1000 || !exo.playWhenReady) { startLoad = null; return }
        val loading = android.os.SystemClock.elapsedRealtime() - since
        if (loading < 2_500) startSaid = false
        val local = nextLocalIndex()
        when (ServerAway.act(StartWatch.act(loading, online(), startFreshTried, exo.hasNextMediaItem(), localAhead = local >= 0, said = startSaid), since, serverAwayAt)) {
            StartWatch.Act.LOCAL -> {
                val lt = exo.getMediaItemAt(local).localConfiguration?.tag as? Track
                Diag.add("skip", "\"${t.title}\" couldn't load in ${loading / 1000}s (${if (online()) "weak signal" else "no signal"}): playing \"${lt?.title}\" from the phone, then it")
                val sig = if (online()) SignalState.WEAK else SignalState.OFFLINE
                sayLine(SignalText.phoneFirst(sig, lt?.title, t.title), sig)
                startLoad = null
                val stuck = exo.currentMediaItemIndex
                playReadyNow(stuck, local)
                return
            }
            StartWatch.Act.SAY -> {
                startSaid = true
                val first = offlineMix(exo.currentMediaItemIndex)
                if (first != null) {
                    Diag.add("skip", "no signal, nothing queued on the phone: an offline mix from the phone before \"${t.title}\"")
                    sayLine(SignalText.phoneMix(), SignalState.OFFLINE)
                    startLoad = null
                    return
                }
                Diag.add("stuck", "\"${t.title}\" waiting for signal (${loading / 1000}s), nothing in the queue on the phone")
                sayLine(SignalText.waits(t.title), SignalState.OFFLINE)
            }
            StartWatch.Act.FRESH -> {
                android.util.Log.w("FLACie", "\"${t.title}\" still loading at its start after ${loading}ms: fetching it fresh")
                Diag.add("stuck", "\"${t.title}\" loading ${loading / 1000}s at its start: fetched fresh (${t.path.substringBefore("/Audio/")})")
                startFreshTried = true; freshPaths.add(path)
                // a start that won't come is the line's fault far more often than the song's: fetched fresh as the small copy when Automatic allows it
                // (it was the full lossless file again, which a weak line couldn't start either: owner, 9 Dec)
                signalMeter.failed(); refreshSignal()
                // the saved start of it goes too, in case that is what it is stuck on
                browseExec.execute { try { StreamSupport.cache(ctx).removeResource(path) } catch (_: Exception) { } }
                val idx = exo.currentMediaItemIndex
                exo.replaceMediaItem(idx, item(t)); selfSeekTo(idx, 0L); exo.prepare()
            }
            StartWatch.Act.SKIP -> {
                val times = putBack[path] ?: 0
                val idx = exo.currentMediaItemIndex
                // the last song has nothing to go behind: it is skipped as before
                val last = if (exo.shuffleModeEnabled) playOrderNow().lastOrNull() == idx else idx >= exo.mediaItemCount - 1
                if (!last && KeepPlan.giveUp(times) == KeepPlan.GiveUp.LATER) {
                    putBack[path] = times + 1
                    Diag.add("skip", "\"${t.title}\" never started in ${loading / 1000}s: put back behind the next song (${times + 1})")
                    sayLine(SignalText.later(t.title), SignalState.WEAK)
                    startLoad = null
                    putStuckBack(exo.currentMediaItemIndex)
                    return
                }
                android.util.Log.w("FLACie", "\"${t.title}\" never started (${loading}ms): skipped")
                Diag.add("skip", "\"${t.title}\" never started in ${loading / 1000}s: skipped")
                sayLine(SignalText.wouldNotPlay(t.title, skipped = true))
                startLoad = null
                selfSeekTo(exo.nextMediaItemIndex, 0L); exo.prepare()
                return
            }
            StartWatch.Act.WAIT -> { }
        }
        handler.postDelayed(startCheck, 2_000)
    }

    /** The phone has a network that reaches the internet. */
    /** Whether anything can be fetched: a weak line counts (it was Android's VALIDATED mark alone, which drops on a weak but working line, so the DJ and
     *  voice requests went offline while data still came through: owner, 9 Dec). */
    internal fun online(): Boolean = signal() != SignalState.OFFLINE

    /** The line's failures and its last bytes ([SignalState]). */
    private val signalMeter = SignalMeter { android.os.SystemClock.elapsedRealtime() }
    private val signalNews = SignalNews()
    private var signalWhy = ""
    @Volatile private var signalAt = 0L
    /** How good the line is now (looked at again at most every 2 s: every queue item asks). */
    fun signal(): SignalState {
        if (android.os.SystemClock.elapsedRealtime() - signalAt > 2_000L) {
            signalNews.now = readSignal()
            if (signalNews.untold) handler.post { refreshSignal() }   // whoever asked first, the screens still hear of it
        }
        return signalNews.now
    }
    private fun readSignal(): SignalState {
        com.ipodemu.player.FitHooks.signal?.let { return it }
        signalAt = android.os.SystemClock.elapsedRealtime()
        val now = android.os.SystemClock.elapsedRealtime()
        // what the system says of the line is asked at most every few seconds: Now Playing asks for the signal each time it is drawn, and these are calls
        // into other processes (the phone service's bars cost the most); asked every frame they took a whole core with Now Playing open (smoke walk, 9 Dec)
        if (now - lineAt >= LINE_EVERY_MS || lineAt == 0L) { line = readLine(); lineAt = now }
        val l = line
        return signalMeter.state(l.has, l.valid, bandwidth.bitrateEstimate, measuredBytes.get() - opusHeldAt >= StreamQuality.MIN_MEASURED_BYTES, l.bars, l.link, l.wifi, l.vpn)
    }

    private data class Line(val has: Boolean, val valid: Boolean, val bars: Int, val link: Int, val wifi: Boolean = false, val vpn: Boolean = false)
    @Volatile private var line = Line(false, false, -1, 0)
    private var lineAt = 0L

    private fun readLine(): Line {
        val caps = try { val cm = ctx.getSystemService(android.net.ConnectivityManager::class.java); cm.getNetworkCapabilities(cm.activeNetwork) } catch (_: Exception) { null }
        val has = caps?.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
        val valid = caps?.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
        val cellular = caps?.hasTransport(android.net.NetworkCapabilities.TRANSPORT_CELLULAR) == true
        // the phone's own bars (no permission needed for the level): what the person sees in the status bar, and the best early sign in the car
        val bars = if (!cellular || android.os.Build.VERSION.SDK_INT < 28) -1 else try { ctx.getSystemService(android.telephony.TelephonyManager::class.java)?.signalStrength?.level ?: -1 } catch (_: Exception) { -1 }
        val link = try { caps?.linkDownstreamBandwidthKbps ?: 0 } catch (_: Exception) { 0 }
        val wifi = caps?.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI) == true || caps?.hasTransport(android.net.NetworkCapabilities.TRANSPORT_ETHERNET) == true
        val vpn = caps?.hasTransport(android.net.NetworkCapabilities.TRANSPORT_VPN) == true
        return Line(has, valid, bars, link, wifi || (vpn && !cellular), vpn)
    }
    /** The song playing comes from the phone (a downloaded file or the phone's own music), not the network. */
    fun currentPlaysLocal(): Boolean = exo.currentMediaItem?.localConfiguration?.uri?.scheme.let { it == "file" || it == "content" }
    /** The song playing streams as the small copy (Opus 128k, or Jellyfin's conversion) to keep going on a weak line. */
    fun currentLowQuality(): Boolean = exo.currentMediaItem?.localConfiguration?.let { StreamQuality.isOpusUri(it.uri.toString()) || isHls(exo.currentMediaItem!!) } == true
    private val signalAgain = Runnable { refreshSignal() }
    /** Looks at the line now (main thread): a change is logged, shown (Now Playing, the mini bar, the car) and the next songs follow it (quality, source). */
    internal fun refreshSignal() {
        val now = readSignal()
        // while the line is not good it is looked at again by itself: with the music paused nothing else did, and the note stayed for minutes after the line was back (26 Dec)
        handler.removeCallbacks(signalAgain); if (now != SignalState.ONLINE) handler.postDelayed(signalAgain, SIGNAL_AGAIN_MS)
        val why = signalMeter.why.substringBefore(',')
        if (why != signalWhy) { signalWhy = why; Diag.add("signal", "${now.name.lowercase()}: ${signalMeter.why.ifEmpty { "good line" }}") }
        val was = signalNews.tell(now) ?: return
        goodSince = if (now == SignalState.ONLINE) android.os.SystemClock.elapsedRealtime() else 0L
        Diag.add("signal", "${was.name.lowercase()} -> ${now.name.lowercase()}")
        // the bank and the next original follow the line (a good line fetches the playing song's original, so it can go back to lossless)
        if (hasQueue) { adaptUpcoming(); schedulePrefetch() }
        fire()
    }
    private val hasAlacDecoder: Boolean by lazy {
        try { android.media.MediaCodecList(android.media.MediaCodecList.REGULAR_CODECS).codecInfos.any { !it.isEncoder && it.supportedTypes.any { m -> m.equals("audio/alac", true) } } } catch (_: Exception) { true }
    }

    private fun isHls(i: MediaItem) = i.localConfiguration?.mimeType == androidx.media3.common.MimeTypes.APPLICATION_M3U8

    /** The next two songs follow what is in force now: their download finished, or "Data saver" was pinned or unpinned in Settings. The playing song is
     *  left alone (swapping it threw away all it had buffered and started it again, which in the car sounded like the song stopping and starting). */
    private fun adaptUpcoming() {
        val idx = exo.currentMediaItemIndex
        for (i in idx + 1..minOf(idx + 2, exo.mediaItemCount - 1)) {
            val mi = exo.getMediaItemAt(i)
            val t = mi.localConfiguration?.tag as? Track ?: continue
            val fresh = item(t)
            if (fresh.localConfiguration?.uri != mi.localConfiguration?.uri) exo.replaceMediaItem(i, fresh)
        }
    }

    /** The version the next songs stream in when Streaming quality is Automatic (see [StreamQuality]); looked at only as one song changes to the next. */
    private var autoPick = StreamQuality.Pick.FLAC
    /** Songs whose Opus copy failed (they stream the original), and the bytes streamed when that last happened: the meter must measure afresh after it. */
    private val opusFailed = HashSet<String>()
    private var opusHeldAt = 0L
    private fun reviewQuality() {
        val p = StreamQuality.pick(bandwidth.bitrateEstimate, autoPick, measuredBytes.get(), opusHeldAt)
        if (p == autoPick) return
        autoPick = p
        Diag.add("quality", "line ${bandwidth.bitrateEstimate / 1000} kbps: the next songs are ${if (p == StreamQuality.Pick.OPUS) "Opus 128k" else "full quality"}")
    }

    /** The streamed songs whose start (or all) was fetched ahead or that have played, until [freePlayed] looks at them: starts and bits are freed, whole songs stay. */
    private val cachedAhead = LinkedHashSet<String>()

    /** Frees what is behind us that isn't a whole song: starts fetched for a skip and bits of songs skipped past. Whole songs stay for replay and no signal. */
    private fun freePlayed() {
        val i = exo.currentMediaItemIndex
        if (i < 0 || i >= exo.mediaItemCount) return
        fun uriAt(k: Int) = exo.getMediaItemAt(k).localConfiguration?.uri
        val here = uriAt(i)
        if (here != null && StreamSupport.cacheable(here)) cachedAhead.add(here.toString())
        val wanted = (listOf(i) + upNext(AheadPlan.MAX_SONGS).map { it.first }).mapNotNull { uriAt(it)?.toString() }.toSet()
        val gone = cachedAhead.filter { it !in wanted }
        if (gone.isEmpty()) return
        cachedAhead.removeAll(gone.toSet())
        // a song whole on the phone stays (played, or fetched ahead and then skipped past): the cache's cap throws out the oldest. Only starts and
        // broken bits are freed ([KeepPlan]); it used to free every song once it had played.
        browseExec.execute { for (u in KeepPlan.stale(gone, wanted) { wholeCached(it) }) try { StreamSupport.cache(ctx).removeResource(u) } catch (_: Exception) { } }
    }

    /**
     * A song kept offline finished downloading (OfflineManager): wherever it waits in the queue it now plays from the phone, not the network. The
     * playing song keeps its stream ([PlaySource.swapToLocal]); it is mostly buffered by then, and swapping it would start it again.
     */
    fun downloadLanded(path: String) {
        val playing = exo.currentMediaItemIndex
        var swapped = false
        for (i in 0 until exo.mediaItemCount) {
            val mi = exo.getMediaItemAt(i)
            val t = mi.localConfiguration?.tag as? Track ?: continue
            if (t.path != path) continue
            if (PlaySource.swapToLocal(i == playing, mi.localConfiguration?.uri?.scheme == "file", sourceOf(t))) { exo.replaceMediaItem(i, item(t)); swapped = true }
        }
        // what is fetched ahead no longer needs this song
        if (swapped) schedulePrefetch()
    }

    /**
     * Fetches the next songs completely into the disk cache (two ahead on mobile data, three on Wi-Fi), so a dead zone further on is covered by audio
     * already on the phone. Only once the player has stopped reading ahead for now ([PrefetchPlan]): before, the fetcher started as each song did and
     * took half the line from it on a weak signal. Songs on the phone are not fetched: the addresses are the queue's own, and a downloaded song's is
     * its file (by the server address, songs already downloaded were fetched again over mobile data).
     */
    private var lastPrefetchAsk = ""
    /** The stream cache has read its folder in. It does so on a thread of its own when the app opens, thousands of pieces after a few weeks, and any question to it
     *  waits until that is done: the queue of last time asked one on the main thread, before the first frame (24 Dec, 4i2). */
    private var cacheRead = false
    private var cacheReading = false
    private fun schedulePrefetch() {
        if (!cacheRead) {
            // asked again as soon as it has, for the queue as it is then
            if (!cacheReading) { cacheReading = true; browseExec.execute { StreamSupport.sizeBytes(ctx); handler.post { cacheRead = true; if (hasQueue) schedulePrefetch() } } }
            return
        }
        // the next song's original whole on a good line (lossless as usual), then 40 minutes banked as small Opus copies made by the server ([AheadPlan]):
        // a dead zone plays from the bank. It was two or three FLACs ahead (150 MB+), and on a weak line nothing at all (the Opus copy wasn't cached)
        val sig = signal()
        val budget = AheadPlan.budgetMs(dataSaver, exo.isLoading)
        val n = if (budget > 0) 1 else 0
        val upTracks = upNext(AheadPlan.MAX_SONGS)
        fun itemUri(i: Int) = exo.getMediaItemAt(i).localConfiguration?.uri?.toString()
        val ups = upTracks.mapNotNull { (i, _) -> itemUri(i) }
        val first = upTracks.firstOrNull()?.let { (i, _) -> itemUri(i) }
            ?.takeIf { AheadPlan.originalNext(sig == SignalState.ONLINE, dataSaver, exo.isLoading) && StreamSupport.cacheable(Uri.parse(it)) && !StreamQuality.isOpusUri(it) && !wholeCached(it) }
        // a downloaded song counts toward the minutes by its file (not fetched); every other song by its small copy (or its own address when there is none)
        val bankList = upTracks.mapNotNull { (i, t) ->
            val own = itemUri(i)
            (if (own != null && Uri.parse(own).scheme.let { it == "file" || it == "content" }) own else opusUri(t) ?: own)?.let { it to t.durationMs }
        }
        val heads = PrefetchPlan.heads(dataSaver, exo.isLoading, exo.totalBufferedDuration)
        // the same request again (the tick above asks every 5 s) would cancel the one under way and start it over
        val ask = "$budget|$heads|$first|${current?.path}|${exo.currentMediaItem?.localConfiguration?.uri}|$sig|" + bankList.joinToString("|") { it.first }
        if (ask == lastPrefetchAsk) return
        lastPrefetchAsk = ask
        val cur = current
        val curItem = exo.currentMediaItem?.localConfiguration?.uri?.toString()
        val upgrade = if (cur != null && curItem != null && StreamQuality.isOpusUri(curItem) && sig == SignalState.ONLINE && prefs.streamQuality == 0 && !dataSaver)
            streamUri(cur).takeIf { !wholeCached(it) } else null
        val ahead = if (budget > 0) listOfNotNull(upgrade, first) + AheadPlan.targets(bankList, budget) { StreamSupport.cacheable(Uri.parse(it)) && !wholeCached(it) }
            else PrefetchPlan.targets(ups, heads) { StreamSupport.cacheable(Uri.parse(it)) }
        cachedAhead.addAll(ahead)
        // while the playing song still loads: just the starts of the next two (a skip then plays at once); once it has stopped: the whole songs
        if (n == 0 && heads > 0) prefetcher.fetch(ahead.map(Uri::parse), upNext(heads).maxOfOrNull { (_, t) -> NextBuffer.headBytes(t.size, t.durationMs) } ?: PrefetchPlan.HEAD_BYTES)
        else prefetcher.fetch(ahead.map(Uri::parse))
    }

    /** The connection came back: an interrupted stream is restarted at once instead of after its timeout. */
    private fun nudge() {
        if (silentTooLong()) waitForPlay()   // (the phone slept, so the check had not come yet)
        liveRejoin?.let { r -> handler.removeCallbacks(r); r.run(); return }
        if (exo.playbackState == Player.STATE_IDLE && exo.playerError != null && exo.playWhenReady) exo.prepare()
    }

    /** The title, artist, album and cover the lock screen, the car and the notification show for [t]. */
    /** The lock screen, the notification and the car show the song on air on a live station, with its cover (owner, 13 Dec: "…"); the
     *  station's own name and logo when it hasn't said. Only the item's details change: its address stays, so the stream plays on. */
    private fun liveMetadata(t: Track, now: LiveRadio.OnAir?) {
        val n = exo.currentMediaItemIndex.takeIf { it in 0 until exo.mediaItemCount && trackAt(it) === t }
            ?: (0 until exo.mediaItemCount).firstOrNull { exo.getMediaItemAt(it).localConfiguration?.tag === t } ?: return
        val old = exo.getMediaItemAt(n)
        val md = if (now == null || now.title.isBlank()) metadataOf(t).let { m -> now?.says?.let { m.buildUpon().setTitle(it).setArtist(t.title).build() } ?: m } else MediaMetadata.Builder().setTitle(now.title)
            .setArtist(listOf(now.artist, t.title).filter { it.isNotEmpty() }.joinToString(" · ")).setAlbumTitle("DAB radio")
            .also { b -> if (now.artUrl.isNotEmpty()) b.setArtworkUri(Uri.parse(now.artUrl))
                // else your own copy's cover (queue 1g2), else the station's logo
                else ((if (now.artist.isNotBlank()) ownCopy(now.title, now.artist)?.let { metadataOf(it).artworkUri } else null) ?: metadataOf(t).artworkUri)?.let { b.setArtworkUri(it) } }.build()
        exo.replaceMediaItem(n, old.buildUpon().setMediaMetadata(md).build())
    }

    /** The library's own copy of a song named on air (its cover, queue 1g2), or null. */
    fun ownCopy(title: String, artist: String): Track? = App.of(ctx).library.findSong(title, artist)

    private fun metadataOf(t: Track): MediaMetadata {
        // artwork by file URI (decoded off the main thread by Media3), not embedded bytes: reading and attaching ~600 covers made
        // every Play tap slow and made each track change hitch on the main thread
        val art = App.of(ctx).art.bestFile(t.artKey)
        val md = MediaMetadata.Builder().setTitle(t.title).setArtist(t.artist.ifEmpty { null }).setAlbumTitle(t.album.ifEmpty { null })
        if (art != null) md.setArtworkUri(Uri.fromFile(art))
        return md.build()
    }

    /** Where [t] plays from now ([PlaySource]: its file when downloaded, the original stream, the conversion only when it must). */
    private fun sourceOf(t: Track): PlaySource.From {
        val own = ownAlacUri(t) != null
        // (a copy kept offline as Opus is one every phone can play, whatever the server's own file is)
        // (also one that waits for its better successor: its file tells, as the entry already speaks of the copy to come)
        val transcode = needsTranscode(t) && (App.of(ctx).offline.peek(t.path)?.let { it.kbps > 0 && it.state == com.ipodemu.library.offline.OfflineState.DONE } != true) &&
            (t.path in forceHls || App.of(ctx).offline.localFile(t)?.extension.let { it != "ogg" && it != "opus" })
        // a song kept offline plays from its file (unless this phone needs the server to convert it): no network, no data used, no waiting
        val local = !own && !transcode && t.path !in freshPaths && App.of(ctx).offline.localFile(t) != null
        val opusPossible = prefs.accountUserId.isNotBlank() && com.ipodemu.library.JellyfinPaths.idOf(t.path) != null && t.path !in opusFailed
        val banked = opusPossible && !local && !transcode && signal() != SignalState.ONLINE && bankedOnly(t)
        return PlaySource.choose(own, local, transcode, dataSaver, hlsUri(t) != null, StreamQuality.opusNow(prefs.streamQuality, StreamQuality.withSignal(autoPick, signal())), opusPossible, banked)
    }

    /** The queue item of [t]. Every queue is built through here (a list played on the phone, the car's lists and voice requests, Autoplay, a queue
     *  restored at start-up), so a downloaded song always plays from the phone. */
    /** The first bytes of [t] into the player's cache ahead of a likely play (Home's big cover, its first tap: 4b1). Nothing for a song on the phone or a live station. */
    suspend fun warmStart(t: Track) {
        if (LiveRadio.isLive(t)) return
        val url = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Main) { if (onPhone(t)) null else when (sourceOf(t)) { PlaySource.From.STREAM, PlaySource.From.OPUS -> item(t).localConfiguration?.uri?.toString(); else -> null } }
        if (url != null && url.startsWith("http")) com.ipodemu.library.TapToEar.warm?.invoke(url)
    }

    /** The start of the songs a list shows, on the phone before one is tapped ([RowsReady]). Not on a line that is paid for or weak: there a tap's own song comes first. */
    @OptIn(UnstableApi::class)
    suspend fun warmRows(rows: List<Track>) {
        if (dataSaver || netWatch.metered || signal() != SignalState.ONLINE) return
        val songs = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Main) {
            rows.filter { !LiveRadio.isLive(it) && sourceOf(it) == PlaySource.From.STREAM && !wholeCached(streamUri(it)) }.mapNotNull { t ->
                item(t).localConfiguration?.uri?.takeIf { it.scheme?.startsWith("http") == true && StreamSupport.cacheable(it) }?.let { RowsReady.Song(it.toString(), t.size, t.durationMs) } }
        }
        val t0 = android.os.SystemClock.elapsedRealtime()
        try { RowsReady.warm(songs) { rowsSource.createDataSource() } } finally { android.util.Log.i("FLACieTap", "${songs.size} of ${rows.size} songs in view ready after ${android.os.SystemClock.elapsedRealtime() - t0} ms") }
    }

    private fun item(t: Track): MediaItem {
        // (a song saved under the server's older address plays from the server in use: from the old one it went without the sign-in and never started)
        val uri = if (t.path.startsWith("content:") || t.path.startsWith("file:") || t.path.startsWith("http:") ||
            t.path.startsWith("https:") || t.path.startsWith("smb:")) Uri.parse(com.ipodemu.library.JellyfinPaths.rebase(t.path, prefs.jellyfinUrl)) else Uri.fromFile(File(t.path))
        val b = MediaItem.Builder().setMediaId(t.path).setTag(t).setMediaMetadata(metadataOf(t))
        when (sourceOf(t)) {
            PlaySource.From.OWN_ALAC -> b.setUri(ownAlacUri(t))
            PlaySource.From.LOCAL -> b.setUri(App.of(ctx).offline.localFile(t)?.let { Uri.fromFile(it) } ?: uri)
            // formats the phone cannot decode (WMA, APE ...) are converted by Jellyfin on the way, as is everything with "Data saver" pinned
            PlaySource.From.HLS -> b.setUri(hlsUri(t)).setMimeType(androidx.media3.common.MimeTypes.APPLICATION_M3U8)
            // a weak line, Automatic quality: Jellyfin's Opus 128k copy (chosen between songs; never for a downloaded song)
            PlaySource.From.OPUS -> b.setUri(com.ipodemu.library.JellyfinPaths.opusUrl(uri.toString(), prefs.accountUserId, prefs.deviceId))
            PlaySource.From.STREAM -> b.setUri(if (LiveRadio.isLive(t)) Uri.parse(LiveRadio.streamUrl(uri.toString(), liveKey)) else uri)
        }
        return b.build()
    }

    companion object {
        /** How soon a second shuffle press counts as "from the start". */
        const val SHUFFLE_TWICE_MS = 1500L
        /** While playing, the position alone is saved this often (the queue itself whenever it changes). */
        const val POSITION_EVERY_MS = 30_000L
        /** How often the line's state (network, bars, link speed) is asked of the system. */
        const val LINE_EVERY_MS = 3000L
        const val BURST_MS = 400L
        /** The cover jumped over at a song's start is fetched this long after. */
        const val FRONT_AFTER_MS = 2500L
        const val SETTLE_MS = 250L
        /** How often a line that is not good is looked at again. */
        const val SIGNAL_AGAIN_MS = 15_000L
        /** The DJ settings cached on the phone are fetched again when a queue starts after this long (they may have been changed on the web). */
        const val DJ_SETTINGS_FRESH_MS = 5 * 60_000L
        private val REF_HZ = floatArrayOf(60f, 230f, 910f, 3600f, 14000f)
        /** dB gains at 60 / 230 / 910 / 3.6k / 14k Hz. "Off" is absent (no effect attached). */
        val EQ_PRESETS: Map<String, FloatArray> = linkedMapOf(
            "Off" to null, "Acoustic" to floatArrayOf(4f, 3f, 1f, 3f, 3f), "Bass Booster" to floatArrayOf(6f, 4f, 0f, 0f, 0f),
            "Bass Reducer" to floatArrayOf(-6f, -4f, 0f, 0f, 0f), "Classical" to floatArrayOf(4f, 3f, -1f, 3f, 4f),
            "Dance" to floatArrayOf(6f, 4f, 0f, 3f, 4f), "Deep" to floatArrayOf(5f, 3f, 1f, -2f, -4f),
            "Electronic" to floatArrayOf(5f, 3f, -1f, 3f, 5f), "Flat" to floatArrayOf(0f, 0f, 0f, 0f, 0f),
            "Hip-Hop" to floatArrayOf(6f, 4f, -1f, 1f, 3f), "Jazz" to floatArrayOf(3f, 2f, -2f, 2f, 4f),
            "Latin" to floatArrayOf(3f, 1f, -1f, 2f, 4f), "Loudness" to floatArrayOf(6f, 3f, -1f, 3f, 5f),
            "Lounge" to floatArrayOf(-3f, -1f, 2f, 1f, -2f), "Piano" to floatArrayOf(2f, 1f, 0f, 3f, 3f),
            "Pop" to floatArrayOf(-1f, 2f, 4f, 2f, -1f), "R&B" to floatArrayOf(5f, 4f, 1f, -1f, 2f),
            "Rock" to floatArrayOf(5f, 3f, -1f, 3f, 5f), "Small Speakers" to floatArrayOf(5f, 3f, 1f, 0f, -1f),
            "Spoken Word" to floatArrayOf(-4f, 0f, 3f, 4f, 2f), "Treble Booster" to floatArrayOf(0f, 0f, 0f, 4f, 6f),
            "Treble Reducer" to floatArrayOf(0f, 0f, 0f, -4f, -6f), "Vocal Booster" to floatArrayOf(-2f, -1f, 3f, 3f, 0f),
        ).filterValues { it != null }.mapValues { it.value!! }
        val EQ_NAMES: List<String> = listOf("Off") + EQ_PRESETS.keys.sorted()
    }
}
