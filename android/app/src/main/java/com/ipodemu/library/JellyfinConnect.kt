package com.ipodemu.library

import android.os.Handler
import android.os.Looper
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.ipodemu.App
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * Connect, like Spotify Connect, on Jellyfin's own session API: this device reports what it plays (so the web UI, the
 * Windows app or another phone signed in to the same Jellyfin user can see it), accepts remote commands over Jellyfin's
 * WebSocket (play/pause, next, seek, play these songs), and can list, control, take over from and send to the user's
 * other sessions. Only songs Jellyfin has can travel between devices; local files play only where they are.
 * Jams (SyncPlay) listen on the same WebSocket through [listeners].
 */
class JellyfinConnect(private val app: App) {
    /** Another session of this user (or this device, [isSelf]) and what it is playing. */
    data class Session(
        val id: String, val device: String, val client: String, val user: String, val isSelf: Boolean, val controllable: Boolean,
        val itemId: String?, val title: String, val artist: String, val positionMs: Long, val durationMs: Long, val paused: Boolean,
        val queue: List<String>, val queueIndex: Int, val at: Long = System.currentTimeMillis(),
        /** The cover to show: the song's own picture if it has one, else its album's (songs on an album often have none of their own). */
        val artKey: String? = null,
        /** Jellyfin's id for the device, the one its "Where you were" states carry (Devices, owner 25 Nov). */
        val deviceId: String? = null,
        /** When the device last spoke to Jellyfin (ms since 1970), for "Seen 2 min ago"; 0 when not known. */
        val lastSeen: Long = 0,
    )

    var sessions by mutableStateOf<List<Session>>(emptyList()); private set
    var connected by mutableStateOf(false); private set
    /** The phone fit check (PhoneFitTest): made-up devices, shown as a real list would be. Never called by the app. */
    internal fun fitShow(list: List<Session>) { sessions = list }
    /** Extra handlers for WebSocket messages (MessageType, Data); Jams use this for SyncPlay. */
    val listeners = java.util.concurrent.CopyOnWriteArrayList<(String, JSONObject?) -> Unit>()

    private val prefs get() = app.prefs
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val main = Handler(Looper.getMainLooper())
    private val http = OkHttpClient.Builder().connectTimeout(10, TimeUnit.SECONDS).readTimeout(0, TimeUnit.SECONDS).pingInterval(25, TimeUnit.SECONDS).build()
    private var ws: WebSocket? = null
    private var wantSocket = false
    private var reportedItem: String? = null
    private var lastProgressAt = 0L
    private var lastPaused: Boolean? = null
    private var lastPosMs = 0L
    /** The queue Jellyfin was told last: it keeps it, so it is sent again only when it changed (3y8). */
    @Volatile private var toldQueue: List<String>? = null
    private var queueWentLast = false
    /** Reports in a row that never arrived. */
    @Volatile private var lost = 0

    val available: Boolean get() = prefs.hasJellyfinAccount

    /** Called at start and after sign-in/out: opens (or closes) the live connection and starts reporting. */
    fun refresh() {
        if (!available) { stop(); return }
        if (ws == null) { wantSocket = true; scope.launch { postCapabilities(); openSocket() } }
    }

    fun stop() { wantSocket = false; ws?.close(1000, null); ws = null; connected = false; sessions = emptyList(); reportedItem = null }

    // ---- reporting what this device plays ----------------------------------------------------------------------

    private var reporterAttached = false
    /** Hooks the player: a new song, pause/resume and a seek report at once; while playing, progress every 10 s on the screen and once a minute in the pocket (ReportPace). */
    fun attach() {
        if (reporterAttached) return
        reporterAttached = true
        app.player.observe { report(false) }
        main.post(object : Runnable { override fun run() { report(true); main.postDelayed(this, 10_000) } })
    }

    private fun report(tick: Boolean) {
        // plain requests: they go on while the live link is down (a weak signal), so the web still sees what plays here (3k1)
        if (!Handover.shouldReport(available, connected)) return
        val p = app.player
        val t = p.current
        val id = t?.let { app.library.jellyfinIdOf(it) }
        val paused = !p.wantsToPlay
        val pos = p.positionMs
        val now = System.currentTimeMillis(); val since = now - lastProgressAt
        // looked at every ten seconds, said only when something is not as Jellyfin counts it on: a queue that changed, a song that stood still (a call, a weak signal)
        val q = if (id == null) emptyList() else if (tick && !paused || id != reportedItem) window() else null
        when {
            id == null -> if (reportedItem != null) { val old = reportedItem!!; reportedItem = null; post("/Sessions/Playing/Stopped", JSONObject().put("ItemId", old)) }
            id != reportedItem -> { reportedItem = id; lastPaused = paused; lastProgressAt = now; lastPosMs = pos; toldQueue = null; tell("/Sessions/Playing", id, pos, paused, null, q ?: window()) }
            paused != lastPaused || (tick && !paused && (q != toldQueue && lost < 2 || ReportPace.due(since, appOnScreen(), queueWentLast, lost))) ||
                ReportPace.jumped(pos, lastPosMs, since, lastPaused == true) -> {
                val event = if (paused != lastPaused) (if (paused) "Pause" else "Unpause") else "TimeUpdate"
                lastPaused = paused; lastProgressAt = now; lastPosMs = pos
                tell("/Sessions/Playing/Progress", id, pos, paused, event, q ?: window())
            }
        }
    }

    /** The songs around the one playing, as Jellyfin's ids. */
    private fun window(): List<String> =
        // the queue travels as Jellyfin ids, so another device can take over the whole thing
        // a window around the song playing: a 5,000-song shuffle must not be cut at its first 200 songs and lose the current one
        // only those songs are read: with 10,000 queued, reading them all here on every skip stopped the app for six seconds (22 Dec, 40 quick skips)
        app.player.queueWindow((app.player.queueIndex - 20).coerceAtLeast(0), 200).mapNotNull { app.library.jellyfinIdOf(it) }

    private fun tell(path: String, itemId: String, posMs: Long, paused: Boolean, event: String?, q: List<String>) {
        val body = JSONObject().put("ItemId", itemId).put("PositionTicks", posMs * 10_000).put("IsPaused", paused).put("CanSeek", true)
            .put("PlayMethod", "DirectPlay").put("RepeatMode", when (prefs.repeat) { 1 -> "RepeatAll"; 2 -> "RepeatOne"; else -> "RepeatNone" })
            .put("PlaylistItemId", "q${q.indexOf(itemId).coerceAtLeast(0)}")
        if (event != null) body.put("EventName", event)
        // Jellyfin looks up every song of a queue it is sent, and does that again each second until the next report: only a changed one goes along (3y8, 23 Dec)
        queueWentLast = q != toldQueue
        if (queueWentLast) body.put("NowPlayingQueue", JSONArray().also { a -> q.forEachIndexed { i, x -> a.put(JSONObject().put("Id", x).put("PlaylistItemId", "q$i")) } })
        toldQueue = q
        val withQueue = queueWentLast
        scope.launch { if (postNow(path, body)) lost = 0 else { lost++; if (withQueue) toldQueue = null } }   // it never got there: the next one brings it
    }

    private fun postCapabilities() {
        post("/Sessions/Capabilities/Full", JSONObject().put("PlayableMediaTypes", JSONArray().put("Audio"))
            .put("SupportedCommands", JSONArray(listOf("SetVolume", "Mute", "Unmute", "DisplayMessage", "PlayState", "Play", "PlayNext", "PlayMediaSource")))
            .put("SupportsMediaControl", true).put("SupportsPersistentIdentifier", true))
    }

    // ---- the user's sessions -----------------------------------------------------------------------------------

    /** Lists this user's other active sessions (last 10 minutes) and what each plays. */
    fun loadSessions() = scope.launch {
        val arr = try { JSONArray(get("/Sessions?ControllableByUserId=${prefs.accountUserId}&ActiveWithinSeconds=600")) } catch (e: Exception) { android.util.Log.d("FLACieConnect", "sessions failed: ${e.message}"); return@launch }
        val out = (0 until arr.length()).map { arr.getJSONObject(it) }.filter { it.optString("UserId").equals(prefs.accountUserId, true) }   // only this account's devices (an admin is shown everyone's)
            .map { o ->
                // only music counts as playing there: a film in Jellyfin's own player showed as music (owner, 21 Dec, 3m5; the web's Connect.IsMusic)
                val np = o.optJSONObject("NowPlayingItem")?.takeIf { isMusic(it.optString("Type"), it.optString("MediaType")) }; val ps = o.optJSONObject("PlayState")
                val q = o.optJSONArray("NowPlayingQueue")?.let { a -> (0 until a.length()).map { a.getJSONObject(it).optString("Id") } } ?: emptyList()
                Session(
                    o.optString("Id"), o.optString("DeviceName"), o.optString("Client"), o.optString("UserName"),
                    o.optString("DeviceId") == prefs.deviceId, o.optBoolean("SupportsRemoteControl"),
                    np?.optString("Id"), np?.optString("Name").orEmpty(), np?.optJSONArray("Artists")?.optString(0) ?: np?.optString("AlbumArtist").orEmpty(),
                    (ps?.optLong("PositionTicks") ?: 0) / 10_000, (np?.optLong("RunTimeTicks") ?: 0) / 10_000, ps?.optBoolean("IsPaused") ?: true,
                    q, q.indexOf(np?.optString("Id")).coerceAtLeast(0),
                    // the library's own cover for that song, as everywhere else (the web's ConnectCover; 3g4), else
                    // the cover FLACie Web shows for it first (owner, 13 Dec, 1b3: one cover per song), else the same rule as the listing: the album's picture
                    artKey = np?.let { n -> app.library.jellyfinTrack(n.optString("Id"))?.artKey ?: LibraryFixes.artFor(n.optString("Id")) ?: artKeyOf(n) ?: ("jf" + n.optString("Id")) },
                    deviceId = o.optString("DeviceId").takeIf { it.isNotBlank() },
                    lastSeen = try { java.time.Instant.parse(o.optString("LastActivityDate")).toEpochMilli() } catch (_: Exception) { 0L },
                )
            }
            .sortedWith(compareBy({ !it.isSelf }, { it.itemId == null }, { it.device }))
        withContext(Dispatchers.Main) { sessions = out }
    }

    /** "PlayPause", "Pause", "Unpause", "NextTrack", "PreviousTrack", "Stop". */
    fun command(s: Session, cmd: String) = scope.launch { post("/Sessions/${s.id}/Playing/$cmd", null); delay(600); loadSessions() }

    /** [cmd] to the device whose music was taken over: asked again when it did not get through, or both would play on (3k1, 22 Dec). */
    private suspend fun tell(s: Session, cmd: String) {
        for (wait in longArrayOf(500, 1500, 4000, 0)) { if (postNow("/Sessions/${s.id}/Playing/$cmd", null)) return; delay(wait) }
        android.util.Log.d("FLACieConnect", "$cmd did not reach ${s.device}")
    }

    fun seek(s: Session, ms: Long) = scope.launch { post("/Sessions/${s.id}/Playing/Seek?SeekPositionTicks=${ms * 10_000}", null) }

    /** Continues [s]'s queue here from the same second, and stops it there. */
    fun takeOver(s: Session) = scope.launch {
        val ids = s.queue.ifEmpty { listOfNotNull(s.itemId) }.toMutableList()
        if (s.itemId != null && s.itemId !in ids) ids.add(0, s.itemId)
        val found = ids.mapNotNull { id -> (app.library.jellyfinTrack(id) ?: streamTrack(id))?.let { id to it } }
        // its place among the songs found: counted in the whole queue, a song missing before it made the next one play (22 Dec)
        val idx = Handover.place(ids, found.map { it.first }, s.itemId)
        if (idx < 0) { withContext(Dispatchers.Main) { app.ui.say("“${s.title}” isn't in this library, so it can't play here", warn = true) }; return@launch }
        val tracks = found.map { it.second }
        // where the other device is now, not at its last report (3k1: "10s behind")
        val at = Handover.startAt(s.positionMs, s.paused, s.at, System.currentTimeMillis(), s.durationMs)
        withContext(Dispatchers.Main) { app.player.playFrom(tracks, idx, if (found[idx].first == s.itemId) at else 0L, paused = false) }
        tell(s, "Stop")
        delay(800); loadSessions()
    }

    /** Devices, "Where you were": plays the queue a device had at that moment, from that song and second, under the name it came from (owner, 25 Nov).
     *  False when not even the song can be found here. */
    suspend fun carryOn(f: WhereYouWere.Full, deviceId: String? = null, newest: Boolean = false): Long? {
        val byPath = app.library.byPath()
        val tracks = mutableListOf<Track>(); var at = -1
        f.queue.forEachIndexed { i, k ->
            val t = app.library.jellyfinTrack(k) ?: byPath[k] ?: if ('/' !in k && available) streamTrack(k) else null
            if (t != null) { if (i == f.index) at = tracks.size; tracks += t }
        }
        if (at < 0) {
            val m = f.moment
            val t = m.itemId?.let { app.library.jellyfinTrack(it) ?: if (available) streamTrack(it) else null } ?: m.path?.let { byPath[it] } ?: return null
            tracks.add(0, t); at = 0
        }
        // the device still plays: from where it is now, and it is paused (3k1: it began at the last saved second, and both played)
        val there = Handover.stillPlaying(sessions, deviceId)
        val from = Handover.carryOnAt(f.moment.positionMs, f.moment.itemId, newest, there, System.currentTimeMillis())
        withContext(Dispatchers.Main) { app.player.playFrom(tracks, at, from); app.player.contextName = f.moment.context }
        there?.let { scope.launch { tell(it, "Pause"); delay(600); loadSessions() } }
        return from
    }

    /** Sends what plays here to [s] (same song, same second) and pauses it here. */
    fun sendTo(s: Session) = scope.launch {
        val p = app.player
        val q = withContext(Dispatchers.Main) { p.queueTracks() }
        val all = q.mapNotNull { app.library.jellyfinIdOf(it) }
        val cur = withContext(Dispatchers.Main) { p.current }?.let { app.library.jellyfinIdOf(it) } ?: return@launch
        // the ids travel in the URL, so only a window around the current song (a whole shuffled library would not fit)
        val from = (all.indexOf(cur).coerceAtLeast(0) - 5).coerceAtLeast(0)
        val ids = all.drop(from).take(100)
        val pos = withContext(Dispatchers.Main) { p.positionMs }
        val sent = postNow("/Sessions/${s.id}/Playing?PlayCommand=PlayNow&ItemIds=${ids.joinToString(",")}&StartIndex=${ids.indexOf(cur).coerceAtLeast(0)}&StartPositionTicks=${pos * 10_000}", null)
        // it stops here only once the other device has it, as on the web
        withContext(Dispatchers.Main) { if (sent) { p.pause(); app.ui.say("Playing on ${s.device}") } else app.ui.say("Couldn't reach ${s.device}. It's still playing here.", warn = true) }
        delay(1200); loadSessions()
    }

    /** A Jellyfin song this library hasn't listed: streamed by id with whatever Jellyfin says it is. */
    suspend fun streamTrack(id: String): Track? = try {
        val o = JSONObject(get("/Users/${prefs.accountUserId}/Items/$id", "info"))
        TrackTitles.cleanAll(listOf(Track(
            path = "${prefs.accountServer.trimEnd('/')}/Audio/$id/stream?static=true", title = o.optString("Name"), filePath = o.optString("Path"),
            artist = o.optJSONArray("Artists")?.optString(0) ?: o.optString("AlbumArtist"), album = o.optString("Album"), albumArtist = o.optString("AlbumArtist"),
            genre = "", trackNo = o.optInt("IndexNumber"), discNo = o.optInt("ParentIndexNumber"), durationMs = o.optLong("RunTimeTicks") / 10_000, year = o.optInt("ProductionYear"),
            isMusic = true, artKey = artKeyOf(o) ?: "jf$id", mtime = 0, size = 0, source = TrackSource.JELLYFIN,
        ))).first()
    } catch (_: Exception) { null }

    // ---- the live connection -----------------------------------------------------------------------------------

    private fun openSocket() {
        val base = prefs.accountServer.trimEnd('/').replaceFirst("http", "ws")
        val req = Request.Builder().url("$base/socket?ApiKey=${prefs.accountToken}&deviceId=${prefs.deviceId}").build()
        ws = http.newWebSocket(req, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                android.util.Log.d("FLACieConnect", "socket open"); reconnectAttempt = 0
                main.post { connected = true; reportedItem = null; report(false) }; loadSessions()
                // the library may have changed while the socket was down: whoever follows the library (Library) catches up with one delta
                for (l in listeners) try { l("SocketOpen", null) } catch (_: Exception) {}
            }
            override fun onMessage(webSocket: WebSocket, text: String) {
                val m = try { JSONObject(text) } catch (_: Exception) { return }
                val type = m.optString("MessageType"); val data = m.optJSONObject("Data")
                when (type) {
                    "ForceKeepAlive", "KeepAlive" -> webSocket.send("""{"MessageType":"KeepAlive"}""")
                    "Playstate" -> main.post { onPlaystate(data) }
                    "Play" -> onPlay(data)
                    "Sessions" -> loadSessions()
                }
                for (l in listeners) try { l(type, data) } catch (_: Exception) {}
            }
            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) { android.util.Log.d("FLACieConnect", "socket closed $code $reason"); dropped() }
            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) { android.util.Log.d("FLACieConnect", "socket failed ${t.message} ${response?.code}"); dropped() }
        })
    }

    @Volatile private var reconnectAttempt = 0
    @Volatile private var reconnecting = false

    /** Seconds before reconnect attempt [n]: 2, 4, 8 ... capped at 60, with jitter so many phones do not return at the same second. Pure. */
    internal fun reconnectDelayMs(n: Int, random: Double = Math.random()): Long = reconnectDelay(n, random)

    private fun dropped() {
        ws = null; main.post { connected = false }
        // reconnect after a network change or server restart, with growing waits (a down server is not asked every 5 s forever)
        if (wantSocket && !reconnecting) {
            reconnecting = true
            val wait = reconnectDelayMs(reconnectAttempt++)
            scope.launch {
                delay(wait)
                reconnecting = false
                if (wantSocket && ws == null && available) openSocket()
            }
        }
    }

    private fun onPlaystate(d: JSONObject?) {
        val p = app.player
        when (d?.optString("Command")) {
            "PlayPause" -> p.toggle()
            "Pause" -> p.pause()
            "Unpause" -> p.resume()
            "NextTrack" -> p.next()
            "PreviousTrack" -> p.prev()
            "Stop" -> p.pause()
            "Seek" -> p.seekTo(d.optLong("SeekPositionTicks") / 10_000)
        }
    }

    private fun onPlay(d: JSONObject?) = scope.launch {
        val ids = d?.optJSONArray("ItemIds")?.let { a -> (0 until a.length()).map { a.getString(it) } } ?: return@launch
        val tracks = ids.mapNotNull { app.library.jellyfinTrack(it) ?: streamTrack(it) }
        if (tracks.isEmpty()) return@launch
        withContext(Dispatchers.Main) {
            val p = app.player
            when (d.optString("PlayCommand")) {
                "PlayNext" -> tracks.reversed().forEach { p.addNext(it) }
                "PlayLast" -> tracks.forEach { p.addToQueue(it) }
                else -> p.playFrom(tracks, d.optInt("StartIndex").coerceIn(0, tracks.lastIndex), d.optLong("StartPositionTicks") / 10_000)
            }
        }
    }

    // ---- plumbing ----------------------------------------------------------------------------------------------

    // same client and device as the sign-in, so this is one session in Jellyfin, not a second
    private fun auth() = "MediaBrowser Client=\"${AccountSync.CLIENT}\", Device=\"${android.os.Build.MODEL.replace("\"", "")}\", DeviceId=\"${prefs.deviceId}\", Version=\"${AccountSync.VERSION}\", Token=\"${prefs.accountToken}\""

    // every request goes through the one Jellyfin gate (the socket above is the only thing that does not)
    private suspend fun get(path: String, kind: String = "session"): String {
        val r = JellyfinNet.gate.execute(GateRequest("GET", prefs.accountServer.trimEnd('/') + path, mapOf("Authorization" to auth()), kind = kind), Priority.VISIBLE)
        if (!r.ok) throw java.io.IOException("HTTP ${r.code}"); return r.text
    }

    fun post(path: String, body: JSONObject?) = scope.launch { postNow(path, body) }

    /** True when the server took it. */
    private suspend fun postNow(path: String, body: JSONObject?): Boolean {
        try {
            val r = JellyfinNet.send("POST", prefs.accountServer.trimEnd('/') + path, mapOf("Authorization" to auth()), (body?.toString() ?: "").toByteArray(), "application/json", Priority.VISIBLE, "report")
            if (!r.ok) android.util.Log.d("FLACieConnect", "post ${path.take(40)} -> HTTP ${r.code}")
            return r.ok
        } catch (e: kotlinx.coroutines.CancellationException) { throw e }
        catch (e: Exception) { android.util.Log.d("FLACieConnect", "post $path failed: ${e.message}"); return false }
    }
}

/** Taking the music over from another device (owner, 20 Dec, 3k1). The web's Handover has the same rules. Pure. */
object Handover {
    /** Where the song [item] of the queue [ids] is among those [found] here; when it isn't, the one that came after it (else the last). -1: none found. */
    fun place(ids: List<String>, found: List<String>, item: String?): Int {
        if (found.isEmpty()) return -1
        found.indexOf(item).let { if (it >= 0) return it }
        val here = found.toSet()
        return ids.take(ids.indexOf(item).coerceAtLeast(0)).count { it in here }.coerceAtMost(found.lastIndex)
    }
    fun startAt(posMs: Long, paused: Boolean, asOfMs: Long, nowMs: Long, durationMs: Long): Long {
        val at = posMs + if (paused) 0L else maxOf(0L, nowMs - asOfMs)
        return if (durationMs > 0) minOf(at, durationMs) else at
    }
    /** The device a "Where you were" moment comes from, when it is playing right now: carrying on from there pauses it. */
    fun stillPlaying(sessions: List<JellyfinConnect.Session>, deviceId: String?): JellyfinConnect.Session? =
        if (deviceId == null) null else sessions.firstOrNull { !it.isSelf && it.itemId != null && !it.paused && it.deviceId == deviceId }
    /** Where a moment carries on: where the device is now when it still plays that song and the moment is its newest, else the moment's own second. */
    fun carryOnAt(momentMs: Long, momentItem: String?, newest: Boolean, playing: JellyfinConnect.Session?, nowMs: Long): Long =
        if (newest && playing != null && playing.itemId == momentItem) startAt(playing.positionMs, playing.paused, playing.at, nowMs, playing.durationMs) else momentMs
    /** Reports go by plain requests, so they carry on while the live link is down. */
    fun shouldReport(available: Boolean, linkUp: Boolean): Boolean = available
}

/** Whether what a Jellyfin session plays is a song (Audio), not a film, an episode or a video (3m5). */
fun isMusic(type: String?, mediaType: String?): Boolean = type.equals("Audio", true) || mediaType.equals("Audio", true)
