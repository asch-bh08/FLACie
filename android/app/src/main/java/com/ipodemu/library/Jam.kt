package com.ipodemu.library

import android.os.Handler
import android.os.Looper
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.ipodemu.App
import com.ipodemu.playback.PlayerController
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant

/**
 * Jams: listening together on Jellyfin's SyncPlay. Anyone signed in to the same Jellyfin server can start a Jam or join
 * one; everyone hears the same song at the same moment, and anyone can play, pause, seek, skip or add to the queue.
 * While in a Jam, this device's player hands those actions to the group (see [PlayerController.Interceptor]) and only
 * plays what the group says, when the group says. Only Jellyfin songs can be shared; local files can't be heard elsewhere.
 * Jellyfin users need SyncPlay allowed (Dashboard > Users > the user > SyncPlay access).
 */
class Jam(private val app: App) {
    class Group(val id: String, val name: String, val people: List<String>)
    private class Entry(val itemId: String, val playlistItemId: String)

    var groups by mutableStateOf<List<Group>>(emptyList()); private set
    var groupId by mutableStateOf<String?>(null); private set
    var groupName by mutableStateOf(""); private set
    var people by mutableStateOf<List<String>>(emptyList()); private set
    var status by mutableStateOf<String?>(null); private set
    val inJam: Boolean get() = groupId != null
    /** Asked to start a Jam, or (by a press) to look for one, and no answer yet: the button says so and takes no second press (the web's Jam, the same). */
    var starting by mutableStateOf(false); private set
    var looking by mutableStateOf(false); private set

    private val prefs get() = app.prefs
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val main = Handler(Looper.getMainLooper())
    /** What the last failed look for Jams said (main thread), so that one that works takes its own words away. */
    private var listProblem: String? = null
    private var playlist: List<Entry> = emptyList()
    private var playingIndex = 0
    private var playing = false
    /** Server clock minus this device's clock, so "unpause at When" happens at the same instant everywhere. */
    @Volatile private var offsetMs = 0L
    private var clockJob: Job? = null
    private var commandJob: Job? = null

    init {
        app.connect.listeners.add { type, data -> if (type == "SyncPlayGroupUpdate") onGroupUpdate(data) else if (type == "SyncPlayCommand") onCommand(data) else if (type == "SocketOpen") backInJam() }
    }

    // ---- joining ----------------------------------------------------------------------------------------------

    fun loadGroups() = scope.launch {
        val arr = try { JSONArray(get("/SyncPlay/List")) } catch (e: Exception) { val p = problem(e); main.post { listProblem = p; status = p }; return@launch }
        val out = (0 until arr.length()).map { arr.getJSONObject(it) }.map { o ->
            Group(o.optString("GroupId"), o.optString("GroupName"), o.optJSONArray("Participants")?.let { a -> (0 until a.length()).map { a.getString(it) } } ?: emptyList())
        }
        withContext(Dispatchers.Main) { groups = out; status = JamStatus.afterList(status, listProblem); listProblem = null }
    }

    /** Look again, pressed. The page's own look every five seconds is quiet. */
    fun lookAgain() { if (!looking) { looking = true; loadGroups().invokeOnCompletion { main.post { looking = false } } } }

    /** Starts a Jam with what plays here (if it's on Jellyfin), so the others hear it as soon as they join. */
    fun start() { if (!starting) { starting = true; startOnce().invokeOnCompletion { main.post { starting = false } } } }

    private fun startOnce() = scope.launch {
        leaving = false; setStatus(null)   // (an old word about something else: the web clears it too)
        try { post("/SyncPlay/New", JSONObject().put("GroupName", "${prefs.accountUserName.ifBlank { "FLACie" }}'s Jam")) } catch (e: Exception) { setStatus(problem(e)); return@launch }
        delay(800)
        val (ids, idx, pos) = withContext(Dispatchers.Main) {
            val p = app.player
            val q = p.queueTracks().mapNotNull { app.library.jellyfinIdOf(it) }
            val cur = p.current?.let { app.library.jellyfinIdOf(it) }
            Triple(q, q.indexOf(cur).coerceAtLeast(0), p.positionMs)
        }
        if (ids.isNotEmpty()) try {
            post("/SyncPlay/SetNewQueue", JSONObject().put("PlayingQueue", JSONArray(ids)).put("PlayingItemPosition", idx).put("StartPositionTicks", pos * 10_000))
        } catch (_: Exception) {}
    }

    fun join(g: Group) = scope.launch { leaving = false; setStatus(null); try { post("/SyncPlay/Join", JSONObject().put("GroupId", g.id)) } catch (e: Exception) { setStatus(problem(e)) } }

    /** The line to Jellyfin broke and is back: what the group did meanwhile (a pause, another song) was not heard. Joining the group this phone is already in makes
     *  Jellyfin tell its queue and place again (22 Dec, 3h2; the web's Jam.BackInJam). */
    private fun backInJam() { groupId?.let { join(Group(it, groupName, people)) } }

    /** Out of it at the press; the server is told behind it, and again when it can't be reached (4u1: on a slow line the page stood still until it answered,
     *  and a station put on instead was cut loose by the answer). What the group still sends meanwhile is not for this phone any more. */
    fun leave() {
        leaving = true
        if (Looper.myLooper() == Looper.getMainLooper()) left() else main.post { left() }
        scope.launch { for (wait in longArrayOf(2_000, 8_000, 0)) { if (!leaving) break; try { post("/SyncPlay/Leave", null); break } catch (_: Exception) { delay(wait) } } }
    }
    /** Left here, whatever the group still sends; until this phone joins one again. */
    @Volatile private var leaving = false

    private fun left() {
        groupId = null; groupName = ""; people = emptyList(); playlist = emptyList()
        // (only its own hold on the player: a station put on since has one too)
        if (app.player.interceptor === interceptor) { app.player.interceptor = null; app.player.onAutoAdvance = null }
        clockJob?.cancel(); commandJob?.cancel()
    }

    // ---- messages from the group ------------------------------------------------------------------------------

    private fun onGroupUpdate(d: JSONObject?) {
        d ?: return
        val type = d.optString("Type")
        if (type == "GroupJoined") leaving = false else if (leaving) return
        main.post {
            when (type) {
                "GroupJoined" -> {
                    val g = d.optJSONObject("Data")
                    groupId = d.optString("GroupId"); groupName = g?.optString("GroupName").orEmpty()
                    people = g?.optJSONArray("Participants")?.let { a -> (0 until a.length()).map { a.getString(it) } } ?: emptyList()
                    app.player.interceptor = interceptor; app.player.onAutoAdvance = { autoAdvance() }
                    syncClock(); setStatus(null)
                }
                "UserJoined" -> d.optString("Data").takeIf { it.isNotBlank() }?.let { n -> people = (people + n).distinct(); toast("$n joined the Jam") }
                "UserLeft" -> d.optString("Data").takeIf { it.isNotBlank() }?.let { n -> people = people - n; toast("$n left the Jam") }
                "GroupLeft", "NotInGroup" -> left()
                // it ended while this phone was away, or the invite was old: said, as on the web
                "GroupDoesNotExist" -> { left(); setStatus("That Jam is over. Start one, or join another.") }
                "LibraryAccessDenied" -> setStatus("Someone in the Jam can't access these songs in Jellyfin.")
                "PlayQueue" -> d.optJSONObject("Data")?.let { onPlayQueue(it) }
            }
        }
    }

    /** The group's queue changed (new queue, song added, skip): load the group's song here, paused, and say when ready. */
    private fun onPlayQueue(q: JSONObject) {
        val arr = q.optJSONArray("Playlist") ?: return
        val entries = (0 until arr.length()).map { arr.getJSONObject(it) }.map { Entry(it.optString("ItemId"), it.optString("PlaylistItemId")) }
        val idx = q.optInt("PlayingItemIndex").coerceIn(0, (entries.size - 1).coerceAtLeast(0))
        val start = q.optLong("StartPositionTicks") / 10_000
        val sameSong = entries.getOrNull(idx)?.playlistItemId == playlist.getOrNull(playingIndex)?.playlistItemId && playlist.isNotEmpty()
        playlist = entries; playingIndex = idx; playing = q.optBoolean("IsPlaying")
        if (entries.isEmpty()) { app.player.pause(); return }
        scope.launch {
            val tracks = entries.map { e -> app.library.jellyfinTrack(e.itemId) ?: app.connect.streamTrack(e.itemId) }
            if (tracks.any { it == null }) { setStatus("A song in the Jam isn't on this server."); return@launch }
            withContext(Dispatchers.Main) {
                if (!leaving && (!sameSong || q.optString("Reason") == "NewPlaylist")) app.player.playFrom(tracks.filterNotNull(), idx, start, paused = true)
            }
            reportReady(start)
        }
    }

    /** Waits until the song is buffered, then tells the group this device is ready (the group then unpauses everyone). */
    private suspend fun reportReady(posMs: Long) {
        repeat(40) { if (withContext(Dispatchers.Main) { app.player.buffered }) return@repeat; delay(250) }
        val e = playlist.getOrNull(playingIndex) ?: return
        try {
            post("/SyncPlay/Ready", JSONObject().put("When", Instant.ofEpochMilli(serverNow()).toString()).put("PositionTicks", posMs * 10_000)
                .put("IsPlaying", playing).put("PlaylistItemId", e.playlistItemId))
        } catch (_: Exception) {}
    }

    /** Play, pause, seek at the server instant [When], corrected for this device's clock. */
    private fun onCommand(d: JSONObject?) {
        d ?: return
        if (leaving) return
        val whenMs = try { Instant.parse(d.optString("When")).toEpochMilli() } catch (_: Exception) { serverNow() }
        val posMs = d.optLong("PositionTicks") / 10_000
        val cmd = d.optString("Command")
        commandJob?.cancel()
        commandJob = scope.launch {
            val wait = whenMs - serverNow()
            if (wait > 0) delay(wait)
            val late = (serverNow() - whenMs).coerceAtLeast(0)
            withContext(Dispatchers.Main) {
                val p = app.player
                when (cmd) {
                    "Unpause" -> { playing = true; p.rawSeek(posMs + late); if (!p.waitsForPlay) p.resume() }
                    "Pause", "Stop" -> { playing = false; p.pause(); p.rawSeek(posMs) }
                    "Seek" -> { p.pause(); p.rawSeek(posMs) }
                }
            }
            if (cmd == "Seek") reportReady(posMs)
            if (cmd == "Unpause") keepInLine(posMs, whenMs)
        }
    }

    /** After the group unpauses, until its next command: a second on, a few seconds on and then every 15 s this phone checks where it is against where the group is, and
     *  goes back into line when it is off (a start that landed late, a stall on a weak signal, a call that held the music: 3h2; the web's Jam.KeepInLine). */
    private suspend fun keepInLine(posMs: Long, whenMs: Long) {
        val song = playlist.getOrNull(playingIndex)?.playlistItemId
        val line = JamLine(posMs, whenMs)
        while (true) {
            delay(line.waitMs())
            if (!inJam || playlist.getOrNull(playingIndex)?.playlistItemId != song) return   // (the next song has its own unpause)
            withContext(Dispatchers.Main) {
                val p = app.player
                // ahead: the music waits for the group, which is exact; a seek back takes a moment of its own and could land ahead again
                val ahead = if (playing && p.isPlaying) line.hold(serverNow(), p.positionMs) else null
                if (ahead != null) { p.pause(); delay(ahead); if (playing) p.resume() }
                else if (playing && p.wantsToPlay) line.look(serverNow(), if (p.isPlaying) p.positionMs else null, p.durationMs)?.let { p.rawSeek(it) }
            }
        }
    }

    /** A song ended here: ask the group to move on. Every device asks; the group moves once (later asks name an old song). */
    private fun autoAdvance() {
        app.player.pause()
        val e = playlist.getOrNull(playingIndex) ?: return
        scope.launch { try { post("/SyncPlay/NextItem", JSONObject().put("PlaylistItemId", e.playlistItemId)) } catch (_: Exception) {} }
    }

    // ---- this device's buttons go to the group -----------------------------------------------------------------

    private val interceptor = object : PlayerController.Interceptor {
        override fun toggle(): Boolean { app.player.playAsked(); send(if (app.player.wantsToPlay) "/SyncPlay/Pause" else "/SyncPlay/Unpause", null); return true }
        override fun seek(ms: Long): Boolean { send("/SyncPlay/Seek", JSONObject().put("PositionTicks", ms * 10_000)); return true }
        override fun next(): Boolean { app.player.playAsked(); playlist.getOrNull(playingIndex)?.let { send("/SyncPlay/NextItem", JSONObject().put("PlaylistItemId", it.playlistItemId)) }; return true }
        override fun prev(): Boolean { app.player.playAsked(); playlist.getOrNull(playingIndex)?.let { send("/SyncPlay/PreviousItem", JSONObject().put("PlaylistItemId", it.playlistItemId)) }; return true }
        override fun skipTo(index: Int): Boolean { app.player.playAsked(); playlist.getOrNull(index)?.let { send("/SyncPlay/SetPlaylistItem", JSONObject().put("PlaylistItemId", it.playlistItemId)) }; return true }
        override fun play(list: List<Track>, index: Int): Boolean {
            val ids = list.map { app.library.jellyfinIdOf(it) }
            val picked = ids.getOrNull(index)
            val shared = ids.filterNotNull()
            if (picked == null || shared.isEmpty()) { toast("Only songs on Jellyfin can play in a Jam"); return true }
            app.player.playAsked(); send("/SyncPlay/SetNewQueue", JSONObject().put("PlayingQueue", JSONArray(shared)).put("PlayingItemPosition", shared.indexOf(picked)).put("StartPositionTicks", 0))
            return true
        }
        override fun enqueue(t: Track, next: Boolean): Boolean {
            val id = app.library.jellyfinIdOf(t) ?: run { toast("Only songs on Jellyfin can join a Jam's queue"); return true }
            send("/SyncPlay/Queue", JSONObject().put("ItemIds", JSONArray().put(id)).put("Mode", if (next) "QueueNext" else "Queue"))
            toast(if (next) "Playing next in the Jam" else "Added to the Jam")
            return true
        }
    }

    private fun send(path: String, body: JSONObject?) = scope.launch { try { post(path, body) } catch (e: Exception) { setStatus(problem(e)) } }

    // ---- clock ---------------------------------------------------------------------------------------------------

    private fun serverNow() = System.currentTimeMillis() + offsetMs

    /** NTP-style: three samples of the server's clock, keeping the one with the shortest round trip; again each minute. */
    private fun syncClock() {
        clockJob?.cancel()
        clockJob = scope.launch {
            while (true) {
                var best: Pair<Long, Long>? = null
                repeat(3) {
                    try {
                        val t0 = System.currentTimeMillis()
                        val o = JSONObject(get("/GetUtcTime"))
                        val t3 = System.currentTimeMillis()
                        val t1 = Instant.parse(o.getString("RequestReceptionTime")).toEpochMilli()
                        val t2 = Instant.parse(o.getString("ResponseTransmissionTime")).toEpochMilli()
                        val rtt = (t3 - t0) - (t2 - t1); val off = ((t1 - t0) + (t2 - t3)) / 2
                        if (best == null || rtt < best!!.first) best = rtt to off
                    } catch (_: Exception) {}
                }
                best?.let { offsetMs = it.second }
                delay(60_000)
            }
        }
    }

    // ---- plumbing ----------------------------------------------------------------------------------------------

    private fun setStatus(s: String?) = main.post { status = s }
    private fun toast(m: String) = main.post { app.ui.sayAnywhere(app, m, glyph = com.ipodemu.player.Glyph.JAM) }
    private fun problem(e: Exception) = if (e.message?.contains("403") == true) "Your Jellyfin user isn't allowed to use SyncPlay. An admin can turn it on in Dashboard > Users." else "The Jam could not start. Check your connection and try again."

    private fun auth() = "MediaBrowser Client=\"${AccountSync.CLIENT}\", Device=\"${android.os.Build.MODEL.replace("\"", "")}\", DeviceId=\"${prefs.deviceId}\", Version=\"${AccountSync.VERSION}\", Token=\"${prefs.accountToken}\""

    // through the one Jellyfin gate; a Jam's commands and clock pings are time-critical, so they go first
    private suspend fun get(path: String): String {
        val r = JellyfinNet.gate.execute(GateRequest("GET", prefs.accountServer.trimEnd('/') + path, mapOf("Authorization" to auth()), kind = "jam"), Priority.PLAYING)
        if (!r.ok) throw java.io.IOException("HTTP ${r.code}"); return r.text
    }

    private suspend fun post(path: String, body: JSONObject?) {
        val r = JellyfinNet.send("POST", prefs.accountServer.trimEnd('/') + path, mapOf("Authorization" to auth()), (body?.toString() ?: "").toByteArray(), "application/json", Priority.PLAYING, "jam")
        if (!r.ok) throw java.io.IOException("HTTP ${r.code}")
    }
}

/** The red line on the Jam page. */
object JamStatus {
    /** After the list of Jams was read: the words of a failed read go (they stood for good after one blip), anything else stays. */
    fun afterList(status: String?, listProblem: String?): String? = if (status == listProblem) null else status
}

/** After the group unpauses: where the group is now, and the seek that puts this phone back in line when it is off by more than a little (the web's
 *  JamDrift, the same rule; owner, 20 Dec, 3h2). */
object JamDrift {
    const val PHONE_TOLERANCE_MS = 150L
    /** When to look next: soon after a start or a seek, then every 15 seconds. */
    fun checkAfterMs(round: Int, tries: Int): Long = if (round <= 0 || tries in 1..2) 1200 else if (round < 3) 3000 else 15_000
    fun expected(groupPosMs: Long, whenMs: Long, nowMs: Long): Long = groupPosMs + maxOf(0L, nowMs - whenMs)
    fun fix(expectedMs: Long, actualMs: Long, toleranceMs: Long): Long? = if (kotlin.math.abs(expectedMs - actualMs) > toleranceMs) expectedMs else null
}

/** One stretch of playing in a Jam, from the group's unpause at [whenMs] (server time) at [groupPosMs]: when to look, and where to seek if the phone is off. Each seek
 *  teaches the next one how far ahead to aim (a seek takes a moment to sound). After three in a row that did not help the phone is left alone: a skip every
 *  few seconds is worse to listen to. */
class JamLine(private val groupPosMs: Long, private val whenMs: Long) {
    private var round = 0
    private var tries = 0
    private var aim = 0L
    private var far = false
    fun waitMs(): Long = JamDrift.checkAfterMs(round, tries)

    /** How long to hold the music when the phone is ahead of the group by more than a little, else null (22 Dec, 3h2: a seek aimed ahead for a slow load that
     *  then loaded at once left the phone 1.5 s ahead, for good). */
    fun hold(nowMs: Long, actualMs: Long): Long? {
        val ahead = actualMs - JamDrift.expected(groupPosMs, whenMs, nowMs)
        if (ahead <= JamDrift.PHONE_TOLERANCE_MS || ahead > MAX_HOLD_MS) return null
        round = 0; tries = 0; aim = 0
        return ahead
    }

    /** [actualMs] is where the phone is, null while it is still loading. The place to seek to, or null to leave it. */
    fun look(nowMs: Long, actualMs: Long?, durationMs: Long): Long? {
        if (actualMs == null) { round = 0; return null }   // still loading: looked at again soon
        round++
        val group = JamDrift.expected(groupPosMs, whenMs, nowMs)
        if (JamDrift.fix(group, actualMs, JamDrift.PHONE_TOLERANCE_MS) == null) { tries = 0; far = false; return null }
        // a big jump that comes by itself is a stall, not a seek's miss (the web's JamAim: 3h2, 23 Dec)
        val jumped = kotlin.math.abs(group - actualMs) > STALL_MS
        val stall = jumped && !far
        far = jumped
        if (stall) tries = 0
        if (tries >= 3) return null
        if (tries++ > 0 && !stall) aim = (aim + group - actualMs).coerceIn(0, 1500)   // still off after a seek: that seek's aim was off by this much
        val to = group + aim
        return if (durationMs > 0 && to > durationMs - 1500) null else to   // the song is all but over
    }

    private companion object { const val MAX_HOLD_MS = 4_000L; const val STALL_MS = 800L }
}
