package com.ipodemu.playback

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.Uri
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.database.StandaloneDatabaseProvider
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.TransferListener
import androidx.media3.datasource.cache.CacheDataSource
import androidx.media3.datasource.cache.CacheWriter
import androidx.media3.datasource.cache.LeastRecentlyUsedCacheEvictor
import androidx.media3.datasource.cache.SimpleCache
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.LoadControl
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.Future

/**
 * Everything that keeps playback going on a weak or flaky connection (see PlayerController):
 *  - [loadControl] buffers far ahead (up to ten minutes, memory permitting), so a song is usually fully on the phone long before it ends and a
 *    pause, a screen lock or a dip in signal doesn't touch what is playing;
 *  - [cache] keeps what was downloaded, so going back, pausing and resuming or a retry never fetches the same bytes again;
 *  - [Prefetcher] fetches the next songs completely once the player has read as far ahead as it wants ([PrefetchPlan]), on any connection;
 *  - [PatientLoadErrorPolicy] waits out a dead zone instead of giving up on the song.
 */
@UnstableApi
object StreamSupport {
    @Volatile private var cache: SimpleCache? = null
    fun cache(ctx: Context): SimpleCache = cache ?: synchronized(this) {
        cache ?: SimpleCache(File(ctx.cacheDir, "stream"), LeastRecentlyUsedCacheEvictor(maxBytes(ctx.cacheDir)), StandaloneDatabaseProvider(ctx)).also { cache = it }
    }

    /** Not a fixed number: a quarter of what the device has free for it, between 768 MB and 6 GB (the oldest pieces go first beyond that). */
    internal fun maxBytes(dir: File): Long {
        val free = try { android.os.StatFs(dir.path).availableBytes } catch (_: Exception) { 0L }
        return (free / 4).coerceIn(768L * 1024 * 1024, 6L * 1024 * 1024 * 1024)
    }

    /** Bytes of audio kept for replay and ahead-of-play (Settings > Cache). */
    fun sizeBytes(ctx: Context): Long = try { cache(ctx).cacheSpace } catch (_: Exception) { 0L }

    /** Settings > Clear cache: every cached song piece that is not being read right now. */
    fun clear(ctx: Context) {
        try {
            val c = cache(ctx)
            for (k in c.keys.toList()) try { c.removeResource(k) } catch (_: Exception) { }
        } catch (_: Exception) { }
    }

    /** Buffers 3-10 minutes ahead (a FLAC is about 7 MB a minute), starts after 1.5 s of audio, and after running dry waits for 12 s so it doesn't stutter in
     *  and out (6 s was not enough on a weak signal in the car: it played a moment, stopped, played a moment; owner, 30 Oct). */
    /** The playing item is a live station ([PlayerController] sets it). */
    @Volatile var live = false
    /** A song waits for 12 s of sound after running dry; a live station for 4: every second waited is a second further behind the real radio (owner, 17 Dec, 1w7:
     *  "…"). */
    fun loadControl(): LoadControl = object : DefaultLoadControl(androidx.media3.exoplayer.upstream.DefaultAllocator(true, C.DEFAULT_BUFFER_SEGMENT_SIZE),
        180_000, 600_000, 1_500, 12_000, 64 * 1024 * 1024, false, 30_000, true) {
        override fun shouldStartPlayback(p: LoadControl.Parameters): Boolean =
            if (live && p.rebuffering) p.bufferedDurationUs >= LIVE_AGAIN_US else super.shouldStartPlayback(p)
    }
    /** How far into its last connection a live station whose line dropped was heard, in ms; 0 to join it as it is now ([PlayerController] sets it). */
    @Volatile var liveAtMs = 0L
    /** The connection [liveAtMs] is counted in: the last one that gave sound. Tries made while the line is held all arrive at once afterwards, so the newest isn't it. */
    @Volatile var liveOf = ""
    /** The newest connection to a live station, and the name of the next one. */
    @Volatile var liveLine = ""; private set
    fun nextLine(): String = java.lang.Long.toString(maxOf(System.currentTimeMillis(), (liveLine.toLongOrNull(36) ?: 0L) + 1), 36).also { liveLine = it }
    const val LIVE_AGAIN_US = 4_000_000L
    /** The cushion the next station is joined with, in seconds; null for the server's own ([LiveCushion], [PlayerController] sets it). */
    @Volatile var liveKeep: () -> Double? = { null }

    /** A song that is cached when it is a streamed file (not a local file, and not a transcoded HLS stream, whose pieces are one-offs: a song played
     *  through the conversion is fetched from the network again on every retry and every replay, one more reason it is no longer the weak-signal choice). */
    fun cacheable(uri: Uri): Boolean {
        val s = uri.scheme ?: return false
        if (s == "smb") return true
        if (s != "http" && s != "https") return false
        val u = uri.toString()
        // live radio never ends and is never the same twice: never cached (owner, 13 Dec: the streams kept cutting out)
        if (com.ipodemu.library.LiveRadio.isLivePath(u)) return false
        // the Opus 128k copy is one plain file per song (not HLS pieces): it is banked ahead and kept like the original ([AheadPlan])
        if (StreamQuality.isOpusUri(u)) return true
        // (what the server is called says nothing: in all of the address ".ts" was also the ".ts.net" of a server on Tailscale, whose songs were never kept; 27 Dec)
        val path = uri.path.orEmpty()
        return !path.contains("/universal") && !path.endsWith(".m3u8") && !path.endsWith(".ts") && !path.contains("/hls")
    }
}

/**
 * What the songs' downloads say about the line ([to] measures it). A live station is left out: it comes in at the speed it is played, so 320 kbps of radio on good Wi-Fi
 * was read as a line of 325 kbps, which put "weak signal" on the screen and the next songs in the small copy (S10, 1 Jan). Asked once per connection, when it opens.
 */
@UnstableApi
class LineMeter(private val to: TransferListener, private val isLive: (String) -> Boolean = com.ipodemu.library.LiveRadio::isLivePath) : TransferListener {
    private val radio: MutableSet<DataSource> = java.util.Collections.synchronizedSet(java.util.Collections.newSetFromMap(java.util.IdentityHashMap()))
    /** Whether what comes through [source] says how fast the line is. */
    fun measures(source: DataSource) = source !in radio
    override fun onTransferInitializing(source: DataSource, dataSpec: DataSpec, isNetwork: Boolean) { to.onTransferInitializing(source, dataSpec, isNetwork) }
    override fun onTransferStart(source: DataSource, dataSpec: DataSpec, isNetwork: Boolean) {
        if (isNetwork && isLive(dataSpec.uri.toString())) radio += source else to.onTransferStart(source, dataSpec, isNetwork)
    }
    override fun onBytesTransferred(source: DataSource, dataSpec: DataSpec, isNetwork: Boolean, bytesTransferred: Int) {
        if (measures(source)) to.onBytesTransferred(source, dataSpec, isNetwork, bytesTransferred)
    }
    override fun onTransferEnd(source: DataSource, dataSpec: DataSpec, isNetwork: Boolean) { if (!radio.remove(source)) to.onTransferEnd(source, dataSpec, isNetwork) }
}

/** Sends streamed songs through the cache and everything else (local files, HLS pieces) straight to the plain source. */
@UnstableApi
class RoutingDataSource(private val cached: DataSource, private val plain: DataSource) : DataSource {
    private var active: DataSource = plain
    override fun addTransferListener(l: TransferListener) { cached.addTransferListener(l); plain.addTransferListener(l) }
    override fun open(dataSpec: DataSpec): Long {
        active = if (StreamSupport.cacheable(dataSpec.uri)) cached else plain
        return active.open(dataSpec)
    }
    override fun read(buffer: ByteArray, offset: Int, length: Int): Int = active.read(buffer, offset, length)
    override fun getUri(): Uri? = active.uri
    override fun getResponseHeaders(): Map<String, List<String>> = active.responseHeaders
    override fun close() { active.close() }
}

/**
 * How the player treats a failed read ([NetPatience]): a lost signal is tried again every 1-5 s, many times, while the audio already buffered plays on,
 * so a dead zone in the car is at worst a pause and the song carries on from the same byte. An answer that waiting can't change (the song is gone, not
 * allowed) and a broken file fail at once, as before.
 */
@UnstableApi
class PatientLoadErrorPolicy(private val onServerAway: () -> Unit = {}, private val online: () -> Boolean = { true }, private val onNetFailure: () -> Unit = {}) : androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy(NetPatience.LOADER_RETRIES) {
    override fun getRetryDelayMsFor(info: androidx.media3.exoplayer.upstream.LoadErrorHandlingPolicy.LoadErrorInfo): Long {
        val code = (info.exception as? androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException)?.responseCode ?: 0
        if (NetPatience.hopeless(code)) return C.TIME_UNSET
        // the small copy that the server cannot make: the error goes to the player, which plays the original instead
        if (StreamQuality.copyWontCome(info.loadEventInfo.uri.toString(), code, info.errorCount)) return C.TIME_UNSET
        // live radio: no retry "from the same byte" (a live stream starts again from now, and the player would read through all it had played to get
        // back there); the error goes to the player, which opens the station afresh (LiveReconnect, owner 13 Dec)
        if (com.ipodemu.library.LiveRadio.isLivePath(info.loadEventInfo.uri.toString())) return C.TIME_UNSET
        // the default's own "never retry" cases: a file that can't be parsed, a file that is not there, plain http refused
        if (super.getRetryDelayMsFor(info) == C.TIME_UNSET) return C.TIME_UNSET
        // the line failed (a timeout, a dropped connection, a busy server): the signal meter hears of it, so the next songs come smaller ([SignalState])
        // (a server's own error answer is the server, not the line: it doesn't make a good Wi-Fi "weak", 15 Dec)
        // (and the connections standing open may be as dead as the one that failed: the next try makes a new one, instead of waiting out the time limit on each of them; 4q2)
        if (SignalMeter.lineError(info.exception)) try { com.ipodemu.library.JellyfinNet.streams.connectionPool.evictAll(); onNetFailure() } catch (_: Exception) { }
        if (ServerAway.says(info.exception, code, online())) try { onServerAway() } catch (_: Exception) { }
        return NetPatience.loaderDelayMs(info.errorCount)
    }
}

/** Downloads upcoming songs into the cache in the background, one at a time, and stops when asked. */
@UnstableApi
class Prefetcher(private val ctx: Context, private val newSource: () -> CacheDataSource) {
    private val pool = Executors.newSingleThreadExecutor { r -> Thread(r, "prefetch").also { it.isDaemon = true } }
    private var job: Future<*>? = null
    @Volatile private var cancelled = false
    // the download in progress: Thread.interrupt does not stop a blocked socket read, CacheWriter.cancel() does (a skip burst used to queue behind it)
    @Volatile private var writer: CacheWriter? = null
    @Volatile var lastNote: String = ""; private set

    /** Fetches [uris] in order (skipping what is already there), each whole, or only its first [bytes] when given. Replaces any earlier request. */
    fun fetch(uris: List<Uri>, bytes: Long = C.LENGTH_UNSET.toLong()) {
        cancelled = true; writer?.cancel(); job?.cancel(true)
        if (uris.isEmpty()) return
        cancelled = false
        val mine = uris
        job = pool.submit {
            for (u in mine) {
                if (cancelled || Thread.currentThread().isInterrupted) return@submit
                try {
                    val w = CacheWriter(newSource(), if (bytes > 0) DataSpec(u, 0, bytes) else DataSpec(u), null, null)
                    writer = w
                    if (cancelled) return@submit
                    lastNote = "caching ${u.lastPathSegment}"
                    w.cache()
                    lastNote = "cached ${u.lastPathSegment}"
                } catch (_: Exception) {
                    // a failed piece is simply fetched by the player when its turn comes
                    return@submit
                }
            }
        }
    }

    fun stop() { cancelled = true; writer?.cancel(); job?.cancel(true) }
}

/**
 * The first bytes of a song tapped by hand in Search, into the cache before the tap ([com.ipodemu.library.TapWarm]): the player then starts from the
 * phone. Runs on IO; cancelling the coroutine stops the read at once (CacheWriter.cancel, as [Prefetcher]). A failure is left to the tap.
 */
@UnstableApi
object HeadWarm {
    suspend fun cache(source: CacheDataSource, url: String, bytes: Long, from: Long = 0) = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
        val w = CacheWriter(source, DataSpec(Uri.parse(url), from, bytes), null, null)
        val h = coroutineContext[kotlinx.coroutines.Job]?.invokeOnCompletion { w.cancel() }
        try { w.cache() } catch (_: java.io.IOException) { } finally { h?.dispose() }
    }
}

/** Tells when the connection came back or changed, so a stalled stream can be nudged at once instead of waiting out a timeout. */
class NetworkWatch(ctx: Context, private val onUp: () -> Unit, private val onChange: () -> Unit = {}) {
    private val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
    private val cb = object : ConnectivityManager.NetworkCallback() {
        // another network: the connections standing open over the last one lead nowhere, and a song asked for over one would wait out its whole time limit (4q2)
        // (only when it is another one: Android tells of the first one too, at the start, and the connection made ready for the first song stays)
        private var last: Network? = null
        override fun onAvailable(network: Network) { if (last != null && last != network) com.ipodemu.library.JellyfinNet.streams.connectionPool.evictAll(); last = network; onUp(); onChange() }
        // validated or not, mobile or Wi-Fi: the signal shown on Now Playing and in the car follows it ([SignalState])
        override fun onCapabilitiesChanged(network: Network, caps: android.net.NetworkCapabilities) { onChange() }
        override fun onLost(network: Network) { onChange() }
    }
    init { try { cm.registerDefaultNetworkCallback(cb) } catch (_: Exception) { } }
    val online: Boolean get() = try { cm.activeNetwork != null } catch (_: Exception) { true }
    val metered: Boolean get() = try { cm.isActiveNetworkMetered } catch (_: Exception) { true }
    fun stop() { try { cm.unregisterNetworkCallback(cb) } catch (_: Exception) { } }
}
