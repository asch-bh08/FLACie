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
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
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
        val arr = try { JSONArray(get("/Sessions?ControllableByUserId=${prefs.accountUserId}&ActiveWithinSeconds=600")) } catch (e: Exception) { android.util.Log.d("FLACieConnect", "sessions failed: ${e.message}"); withContext(Dispatchers.Main) { noWord() }; return@launch }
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
        withContext(Dispatchers.Main) {
            readAt = System.currentTimeMillis()
            val h = hold?.takeIf { readAt < it.second }
            sessions = if (h == null) out else out.map { x -> if (x.id != h.first) x else sessions.firstOrNull { it.id == x.id }?.let { Handover.held(it, x, readAt) } ?: x }
        }
    }
    /** When the devices were last really read (ms). */
    private var readAt = 0L
    /** The device just told something from here, and until when what it was told counts for more than an older report of it. */
    private var hold: Pair<String, Long>? = null
    private val HOLD_MS = 2_500L

    /** The server gave no word: after half a minute nobody knows whether another device still plays, so its strip goes; the device stays in the list (3k1). */
    private fun noWord() {
        if (System.currentTimeMillis() - readAt > Handover.KNOWN_MS && sessions.any { !it.isSelf && it.itemId != null }) sessions = Handover.unknown(sessions)
    }

    /** What the device will be in a moment, shown at the touch: a button that waits a second for the server feels broken (3k1). Main thread. */
    private fun ahead(s: Session, waiting: Boolean = false) { hold = s.id to System.currentTimeMillis() + if (waiting) 30_000 else HOLD_MS; /* (waiting: until the server took it, however slow the line) */ sessions = sessions.map { if (it.id == s.id) s else it } }

    /** It never got there: what was shown before comes back, and it is said. */
    private suspend fun missed(before: Session) = withContext(Dispatchers.Main) {
        hold = null; sessions = sessions.map { if (it.id == before.id) before else it }
        app.ui.say("Couldn't reach ${before.device}", warn = true)
    }

    /** The device last told something from here: the strip is about that one while it plays (3k1, 24 Dec). */
    @Volatile var driven: String? = null
    /** The device paused from here and the ones that played beside it then: those do not take its strip away, or the next press went to another device (24 Dec). */
    @Volatile var pausedHere: Pair<String, Set<String>>? = null

    /** "PlayPause", "Pause", "Unpause", "NextTrack", "PreviousTrack", "Stop". Main thread. */
    fun command(s: Session, cmd: String): kotlinx.coroutines.Job {
        val was = sessions.firstOrNull { it.id == s.id } ?: s
        val turns = cmd == "PlayPause"
        // said as what is wanted, not as "the other way round": a second press on a slow line undid the first (24 Dec)
        val say = if (turns) Handover.wanted(was.paused) else cmd
        driven = s.id
        if (turns) {
            pausedHere = if (was.paused) null else s.id to sessions.filter { !it.isSelf && it.id != s.id && it.itemId != null && !it.paused }.map { it.id }.toSet()
            ahead(Handover.flipped(was, System.currentTimeMillis()), waiting = true)
        }
        val mine = hold
        return scope.launch {
            val told = postNow("/Sessions/${s.id}/Playing/$say", null)
            // (pressed again meanwhile: that press says what is shown)
            if (turns && !withContext(Dispatchers.Main) { (hold === mine).also { if (it && told) hold = s.id to System.currentTimeMillis() + HOLD_MS } }) return@launch
            if (!told) { pausedHere = null; missed(was); return@launch }
            // read again until the device has said what it plays now, three times at most
            for (wait in longArrayOf(500, 900, 1600)) {
                delay(wait); loadSessions().join()
                if (cmd != "NextTrack" && cmd != "PreviousTrack" || sessions.firstOrNull { it.id == s.id }?.itemId != was.itemId) break
            }
        }
    }

    /** [cmd] to the device whose music was taken over: asked again when it did not get through, or both would play on (3k1, 22 Dec). */
    private suspend fun tell(s: Session, cmd: String) {
        for (wait in longArrayOf(500, 1500, 4000, 0)) { if (postNow("/Sessions/${s.id}/Playing/$cmd", null)) return; delay(wait) }
        android.util.Log.d("FLACieConnect", "$cmd did not reach ${s.device}")
        withContext(Dispatchers.Main) { app.ui.say("Couldn't reach ${s.device}. It may still be playing there.", warn = true) }
    }

    /** Main thread. The place chosen stands at once: it went back to the old one until the next report. */
    fun seek(s: Session, ms: Long): kotlinx.coroutines.Job {
        val was = sessions.firstOrNull { it.id == s.id } ?: s
        ahead(was.copy(positionMs = ms, at = System.currentTimeMillis()))
        return scope.launch { if (!postNow("/Sessions/${s.id}/Playing/Seek?SeekPositionTicks=${ms * 10_000}", null)) missed(was) }
    }

    /** These songs here, by Jellyfin's id: the library's own, the others asked of Jellyfin eight at a time (one after the other, a long queue took a minute to start).
     *  The second is true when the server did not answer for some of them. */
    private suspend fun resolve(ids: List<String>): Pair<Map<String, Track>, Boolean> = kotlinx.coroutines.coroutineScope {
        val gate = kotlinx.coroutines.sync.Semaphore(8); val lost = java.util.concurrent.atomic.AtomicBoolean(false)
        val asked = ids.distinct().map { id ->
            app.library.jellyfinTrack(id)?.let { t -> kotlinx.coroutines.CompletableDeferred<Pair<String, Track>?>(id to t) } ?: async {
                gate.acquire()
                // (once the server is gone, the rest is not waited for one by one)
                try { if (lost.get()) null else streamTrack(id) { lost.set(true) }?.let { id to it } } finally { gate.release() }
            }
        }
        asked.awaitAll().filterNotNull().toMap() to lost.get()
    }

    /** Continues [s]'s queue here from the same second, and stops it there. */
    fun takeOver(s: Session): kotlinx.coroutines.Job {
        // a second tap while the songs are being found is the same wish, not another one
        taking?.takeIf { it.isActive }?.let { return it }
        return scope.launch { take(s) }.also { taking = it }
    }
    private var taking: kotlinx.coroutines.Job? = null

    private suspend fun take(pressed: Session) {
        var s = pressed; val since = System.currentTimeMillis()
        val ids = s.queue.ifEmpty { listOfNotNull(s.itemId) }.toMutableList()
        pressed.itemId?.let { if (it !in ids) ids.add(0, it) }
        // a tap is not left without an answer when finding the songs takes over half a second
        val slow = scope.launch { delay(500); withContext(Dispatchers.Main) { app.ui.say("Finding the songs…", glyph = com.ipodemu.player.Glyph.DEVICES) } }
        val (here, lost) = try { resolve(ids) } finally { slow.cancel() }
        val found = ids.mapNotNull { id -> here[id]?.let { id to it } }
        // the other device may have gone to its next song meanwhile: the old one began here again at its last second (24 Dec). Asked again only when that can be
        val then = System.currentTimeMillis()
        if (then - since > 1_000 || s.durationMs > 0 && Handover.startAt(s.positionMs, s.paused, s.at, then, s.durationMs) >= s.durationMs) kotlinx.coroutines.withTimeoutOrNull(1_500) { loadSessions().join() }
        s = withContext(Dispatchers.Main) { Handover.nowThere(s, sessions.firstOrNull { it.id == s.id }, here.keys) }
        // its place among the songs found: counted in the whole queue, a song missing before it made the next one play (22 Dec)
        val idx = Handover.place(ids, found.map { it.first }, s.itemId)
        // (no answer about the very song that plays: another one began in its place, and the music there was stopped, 24 Dec)
        if (idx < 0 || lost && found[idx].first != s.itemId) { withContext(Dispatchers.Main) { app.ui.say(if (lost) "Couldn't reach your music server, so ${s.device} keeps playing" else "“${s.title}” can't be found, so it can't play here", warn = true) }; return }
        val tracks = found.map { it.second }
        // where the other device is now, not at its last report (3k1: "10s behind")
        val at = Handover.startAt(s.positionMs, s.paused, s.at, System.currentTimeMillis(), s.durationMs)
        withContext(Dispatchers.Main) { app.player.playFrom(tracks, idx, if (found[idx].first == s.itemId) at else 0L, paused = false) }
        if (found[idx].first != s.itemId) withContext(Dispatchers.Main) { app.ui.say("“${s.title}” can't be found, so another song of that queue plays") }
        tell(s, "Stop")
        delay(800); loadSessions()
    }

    /** Devices, "Where you were": plays the queue a device had at that moment, from that song and second, under the name it came from (owner, 25 Nov).
     *  False when not even the song can be found here. */
    suspend fun carryOn(f: WhereYouWere.Full, deviceId: String? = null, newest: Boolean = false): Long? {
        val byPath = app.library.byPath()
        val asked = if (available) resolve(f.queue.filter { '/' !in it && byPath[it] == null }).first else emptyMap()
        val tracks = mutableListOf<Track>(); var at = -1
        f.queue.forEachIndexed { i, k ->
            val t = app.library.jellyfinTrack(k) ?: byPath[k] ?: asked[k]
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
        // a press is not left without an answer on a slow line (as [take])
        val slow = scope.launch { delay(500); withContext(Dispatchers.Main) { app.ui.say("Sending to ${s.device}…", glyph = com.ipodemu.player.Glyph.DEVICES) } }
        val sent = try { postNow("/Sessions/${s.id}/Playing?PlayCommand=PlayNow&ItemIds=${ids.joinToString(",")}&StartIndex=${ids.indexOf(cur).coerceAtLeast(0)}&StartPositionTicks=${pos * 10_000}", null) } finally { slow.cancel() }
        // it stops here only once the other device has it, as on the web
        withContext(Dispatchers.Main) { if (sent) { p.pause(); app.ui.say("Playing on ${s.device}", glyph = com.ipodemu.player.Glyph.DEVICES) } else app.ui.say("Couldn't reach ${s.device}. It's still playing here.", warn = true) }
        delay(1200); loadSessions()
    }

    /** A Jellyfin song this library hasn't listed: streamed by id with whatever Jellyfin says it is. */
    suspend fun streamTrack(id: String, unanswered: () -> Unit = {}): Track? = try {
        val o = JSONObject(get("/Users/${prefs.accountUserId}/Items/$id", "info"))
        TrackTitles.cleanAll(listOf(Track(
            path = "${prefs.accountServer.trimEnd('/')}/Audio/$id/stream?static=true", title = o.optString("Name"), filePath = o.optString("Path"),
            artist = o.optJSONArray("Artists")?.optString(0) ?: o.optString("AlbumArtist"), album = o.optString("Album"), albumArtist = o.optString("AlbumArtist"),
            genre = "", trackNo = o.optInt("IndexNumber"), discNo = o.optInt("ParentIndexNumber"), durationMs = o.optLong("RunTimeTicks") / 10_000, year = o.optInt("ProductionYear"),
            isMusic = true, artKey = artKeyOf(o) ?: "jf$id", mtime = 0, size = 0, source = TrackSource.JELLYFIN,
        ))).first()
    } catch (e: kotlinx.coroutines.CancellationException) { throw e }
    catch (e: Exception) { if (e.message?.startsWith("HTTP 4") != true) unanswered(); null }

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
                "PlayNext" -> p.addNext(tracks)
                "PlayLast" -> p.addToQueue(tracks)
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
    /** What a press on play or pause asks for. */
    fun wanted(paused: Boolean) = if (paused) "Unpause" else "Pause"
    /** The device as it is when its songs have been found: on the next song it is that one that goes on here, when it was [found] too. */
    fun nowThere(pressed: JellyfinConnect.Session, latest: JellyfinConnect.Session?, found: Set<String>) =
        latest?.takeIf { it.itemId != null && (it.itemId == pressed.itemId || it.itemId in found) } ?: pressed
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
    /** How long the last word about another device counts when the server says nothing more. */
    const val KNOWN_MS = 30_000L
    /** [s] with play and pause turned round, where it is now. */
    fun flipped(s: JellyfinConnect.Session, nowMs: Long) = s.copy(paused = !s.paused, positionMs = startAt(s.positionMs, s.paused, s.at, nowMs, s.durationMs), at = nowMs)
    /** Just after a touch: [shown] stays while the server's [read] is still the old state of the same song (paused or not, or another place in it). */
    fun held(shown: JellyfinConnect.Session, read: JellyfinConnect.Session, nowMs: Long): JellyfinConnect.Session {
        fun at(x: JellyfinConnect.Session) = startAt(x.positionMs, x.paused, x.at, nowMs, x.durationMs)
        return if (read.itemId == shown.itemId && (read.paused != shown.paused || kotlin.math.abs(at(read) - at(shown)) > 5_000)) shown else read
    }
    /** The devices when the server has been silent too long: still there, but nobody knows what they play. */
    fun unknown(all: List<JellyfinConnect.Session>) = all.map { if (it.isSelf) it else it.copy(itemId = null, title = "", artist = "", paused = true, queue = emptyList(), queueIndex = 0, artKey = null) }
    /** Reports go by plain requests, so they carry on while the live link is down. */
    fun shouldReport(available: Boolean, linkUp: Boolean): Boolean = available
}

/** Whether what a Jellyfin session plays is a song (Audio), not a film, an episode or a video (3m5). */
fun isMusic(type: String?, mediaType: String?): Boolean = type.equals("Audio", true) || mediaType.equals("Audio", true)
