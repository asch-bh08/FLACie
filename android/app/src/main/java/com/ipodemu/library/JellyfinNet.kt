package com.ipodemu.library

import kotlinx.coroutines.CancellableContinuation
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import okhttp3.Call
import okhttp3.Callback
import okhttp3.Dispatcher
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** Wait before reconnect attempt [attempt] (0 = first): 2 s, 4 s, 8 s ... capped at 60 s, shortened by up to half by [random] (0..1) as jitter. */
internal fun reconnectDelay(attempt: Int, random: Double): Long {
    val ceil = (2_000L shl attempt.coerceIn(0, 10)).coerceAtMost(60_000L)
    return (ceil * (1.0 - 0.5 * random.coerceIn(0.0, 1.0))).toLong()
}

/** OkHttp underneath the gate: one shared connection pool, a call that is cancelled when its coroutine is. */
fun okGateTransport(client: OkHttpClient): GateTransport = { req ->
    suspendCancellableCoroutine { cont: CancellableContinuation<GateResponse> ->
        val b = Request.Builder().url(req.url)
        req.headers.forEach { (k, v) -> b.header(k, v) }
        if (req.method == "GET") b.get()
        else b.method(req.method, (req.body ?: ByteArray(0)).toRequestBody((req.contentType ?: "application/json").toMediaTypeOrNull()))
        val call = client.newCall(b.build())
        cont.invokeOnCancellation { call.cancel() }
        call.enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) { if (cont.isActive) cont.resumeWithException(e) }
            override fun onResponse(call: Call, response: Response) {
                try {
                    response.use { r ->
                        val bytes = r.body?.bytes() ?: ByteArray(0)
                        val h = HashMap<String, String>()
                        for (n in r.headers.names()) r.header(n)?.let { h[n.lowercase()] = it }
                        if (cont.isActive) cont.resume(GateResponse(r.code, bytes, h))
                    }
                } catch (e: IOException) { if (cont.isActive) cont.resumeWithException(e) }
            }
        })
    }
}

/**
 * The app's single gate to Jellyfin ([JellyfinGate] over OkHttp). Everything that talks to the Jellyfin server over HTTP goes through [get],
 * [post] or [gate]; the live WebSocket and the player's media reads use the gate's permit instead (see [JellyfinGate.withPermit]).
 */
object JellyfinNet {
    private val client: OkHttpClient by lazy {
        // a 500-song page with stream facts is a big answer from a busy server: read timeout 45 s, whole call 90 s (a timeout is retried twice at most)
        OkHttpClient.Builder().connectTimeout(8, TimeUnit.SECONDS).readTimeout(45, TimeUnit.SECONDS).callTimeout(90, TimeUnit.SECONDS)
            .dispatcher(Dispatcher().apply { maxRequests = 64; maxRequestsPerHost = 32 }).followRedirects(true).build()
    }
    /** The songs' own calls ([streamsOver]). */
    val streams: OkHttpClient by lazy { streamsOver(client) }
    /** The songs that come through FLACie Web from a service ([TapToEar]): connections of their own, so the library's spare ones are not counted as theirs (4r7). */
    val webStreams: OkHttpClient by lazy { streamsOver(client) }
    /** A connection to FLACie Web that stands open for the next service's song. */
    fun spareWeb(web: String) = spare(web, webStreams, want = 1, path = "/healthz")

    /**
     * A song's connection ends with the song when it is cut off, so each tap made a new secure one first: some 110 ms of a tap's wait on a real phone, more
     * on mobile data (4q1, 27 Dec). Now a spare one stands open ([spare]). One connection for each song on purpose: over HTTP/2 all share one, and a new
     * song then waited 1.7 s behind the megabytes of the last that were on their way. No limit on a whole call: a song may take minutes.
     */
    fun streamsOver(shared: OkHttpClient): OkHttpClient = shared.newBuilder().protocols(listOf(okhttp3.Protocol.HTTP_1_1)).callTimeout(0, TimeUnit.MILLISECONDS)
        .connectionPool(okhttp3.ConnectionPool(3, 4, TimeUnit.MINUTES)).dispatcher(Dispatcher())
        .connectTimeout(com.ipodemu.playback.StreamTimeouts.CONNECT_MS.toLong(), TimeUnit.MILLISECONDS)
        .readTimeout(com.ipodemu.playback.StreamTimeouts.READ_MS.toLong(), TimeUnit.MILLISECONDS).build()

    private val spareAsked = java.util.Collections.synchronizedMap(java.util.WeakHashMap<OkHttpClient, Long>())

    /** Opens connections to [server] until [want] stand open: one for the next song, one for its jump over the cover ([com.ipodemu.playback.CoverSkip]). Never waits; no answer is no harm. */
    fun spare(server: String, songs: OkHttpClient = streams, now: Long = System.nanoTime() / 1_000_000, want: Int = 2, path: String = "/System/Ping") {
        val missing = want - songs.connectionPool.idleConnectionCount()
        if (server.isBlank() || missing <= 0 || spareAsked[songs]?.let { now - it in 0 until SPARE_EVERY_MS } == true) return
        spareAsked[songs] = now
        try {
            repeat(missing) { songs.newCall(Request.Builder().url(server.trimEnd('/') + path).build()).enqueue(object : Callback {
                override fun onFailure(call: Call, e: IOException) { }
                override fun onResponse(call: Call, response: Response) { try { response.use { it.body?.bytes() } } catch (_: IOException) { } }
            }) }
        } catch (_: IllegalArgumentException) { /* no address yet */ }
    }
    private const val SPARE_EVERY_MS = 300L

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    val gate: JellyfinGate by lazy {
        JellyfinGate(GateConfig(), okGateTransport(client), scope, busy = { com.ipodemu.library.tags.UserActivity.recent() })
    }

    /** Starts the 10 s `FLACieGate` log line (adb logcat -s FLACieGate); safe to call more than once. */
    @Volatile private var logging = false
    fun startLogging() {
        if (logging) return
        logging = true
        scope.launch {
            var last = 0L
            while (true) {
                delay(10_000)
                val s = gate.stats()
                if (s.total != last || s.inFlight > 0) { android.util.Log.d("FLACieGate", s.line()); last = s.total }
            }
        }
    }

    suspend fun get(url: String, token: String?, priority: Priority, kind: String, heavy: Boolean = false, headers: Map<String, String> = emptyMap()): GateResponse =
        gate.execute(GateRequest("GET", url, auth(token) + headers, kind = kind, heavy = heavy), priority)

    suspend fun send(method: String, url: String, headers: Map<String, String>, body: ByteArray?, contentType: String?, priority: Priority, kind: String): GateResponse =
        gate.execute(GateRequest(method, url, headers, body, contentType, kind), priority)

    private fun auth(token: String?): Map<String, String> = if (token == null) emptyMap() else mapOf("Authorization" to JellyfinAuth.header(token))
}
