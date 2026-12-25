package com.ipodemu.library

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.ipodemu.App
import com.ipodemu.playback.DjCue
import com.ipodemu.playback.PlayerController
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Keeps this phone in step with a live station (the web's StationPlayer.cs): it plays the station's song from the station's own second, moves on when the station
 * does, and hands Next to the others as a request. There is no seeking. Pause only stops this phone; play joins again where the station is. Playing anything else
 * leaves. Everything here runs on the main thread except the calls themselves.
 */
class StationPlayer(private val app: App) : PlayerController.Interceptor {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val web get() = FlacieWebClient(app.prefs)
    private val me = app.prefs.deviceId.filter { it.isLetterOrDigit() || it == '-' }.take(36).ifEmpty { "phone" }
    private val player get() = app.player

    /** The station as it is now, or null when this phone isn't on one. */
    var view by mutableStateOf<Stations.View?>(null); private set
    var paused by mutableStateOf(false); private set
    var lost by mutableStateOf(false); private set
    /** The request this phone has answered already: its card goes at once. */
    var answered by mutableLongStateOf(0L); private set
    private var now by mutableLongStateOf(0L)
    val on: Boolean get() = view != null

    private var run: Job? = null
    private var turn = -1; private var alone = false
    private var seenAt = 0L; private var jumpedAt = 0L; private var lead = 300L; private var quietSince = 0L; private var shown = 0L
    private var busy = false; private var line: Stations.Line? = null
    /** The phone's own copy of each of the station's songs lined up, by their id there. */
    private val tracks = LinkedHashMap<String, Track>()
    private var lined: List<String> = emptyList()

    private fun clock() = android.os.SystemClock.elapsedRealtime()
    private fun stationPos(v: Stations.View) = v.positionMs + clock() - seenAt
    /** Seconds until I may go ahead with my request; -1 while the others' phones have not had it. Counts down between answers. */
    val overrideIn: Int get() = view?.ask?.takeIf { it.overrideIn >= 0 }?.let { maxOf(0, it.overrideIn - ((maxOf(now, seenAt) - seenAt) / 1000).toInt()) } ?: -1

    fun join(id: String, privately: Boolean = false) {
        if (!web.available) { app.ui.say("Live stations need FLACie Web. Add its address in Settings.", warn = true); return }
        if (app.jam.inJam) app.jam.leave()
        stop()
        alone = privately; turn = -1; paused = false; lost = false
        val first = scope.launch {
            val v = try { call(id, "beat") } catch (_: Exception) { app.ui.say("Couldn't reach that station. Try again in a minute.", warn = true); return@launch }
            if (!isActive) return@launch
            player.interceptor = this@StationPlayer; player.onAutoAdvance = { look() }
            seen(v); load(v); app.ui.say("${v.name} is on")
            launch { ticks() }
            beats(v.id)
        }
        run = first
    }

    private suspend fun call(id: String, act: String, more: String = ""): Stations.View {
        val q = "p=$me&alone=$alone$more"
        return withContext(Dispatchers.IO) { web.station(id, act, q) }
    }

    /** "Still here", answered by the server when there is news: one quiet question every few seconds, votes and skips at once. */
    private suspend fun beats(id: String) {
        while (true) {
            if (paused) { delay(500); continue }
            val asked = alone
            try {
                val v = call(id, "beat", "&turn=${view?.turn ?: -1}&shown=$shown")
                if (paused || v.alone != asked || asked != alone) continue
                lost = false; seen(v); look()
                // drawn on this phone by its next question, which is what starts the asker's 20 seconds
                shown = v.ask?.id ?: 0
            } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) { if (clock() - seenAt > 12_000) lost = true; delay(2_000) }
        }
    }

    private suspend fun ticks() {
        while (true) {
            delay(1_000); now = clock()
            if (player.interceptor !== this) { stop(); return }
            if (player.wantsToPlay) { quietSince = 0; if (paused) rejoin() }
            else if (quietSince == 0L) quietSince = now
            // stopped for more than a moment: the station plays on without this phone, which no longer counts in a vote
            else if (!paused && now - quietSince > 3_000) { paused = true; view?.let { v -> scope.launch { try { val l = call(v.id, "look"); if (paused && on) seen(l) } catch (_: Exception) { } } } }
            look()
        }
    }

    private fun seen(v: Stations.View) { seenAt = clock(); now = seenAt; view = v; v.line?.let { line = it } }

    private fun idOf(t: Track?): String? = t?.let { c -> tracks.entries.firstOrNull { it.value.path == c.path }?.key }

    /** Looks at where the player is against where the station is, and puts it right. */
    private fun look() {
        val v = view ?: return
        if (paused || busy || turn < 0) return
        val cur = player.current
        val playing = idOf(cur)
        // something else was put on (the car, another device): that leaves the station
        if (cur != null && playing == null) { stop(); return }
        val pos = player.positionMs
        val next = player.queue.let { q -> q.getOrNull(q.indexOfFirst { it.path == cur?.path } + 1) }
        val settled = player.isPlaying && clock() - jumpedAt > 6_000
        when (val s = Stations.follow(playing, pos, player.durationMs - pos, idOf(next), v.song, v.next.firstOrNull(), stationPos(v), lead, settled)) {
            is Stations.Step.Keep -> { if (turn != v.turn) turned(v); if (v.next.map { it.id } != lined) lineUp(v) }
            is Stations.Step.Wait -> { }
            is Stations.Step.Nudge -> { lead = (lead + (stationPos(v) - pos) * 2 / 3).coerceIn(0, 4_000); jumpedAt = clock(); player.rawSeek(s.toMs) }
            // the same song again only after a while: a song that won't load is not asked for every second
            // (paused here a moment ago, by hand or because the server was away: nothing starts by itself, 4j6; `paused` follows after three seconds)
            is Stations.Step.Load -> if (!player.heldStill && (turn != v.turn || clock() - jumpedAt > 15_000)) scope.launch { load(v, byItself = true) }
        }
    }

    private fun turned(v: Stations.View) {
        turn = v.turn
        val l = line; line = null
        // the presenter talks over the start of the song, the same clip for everyone; the DJ button turns it off here
        if (l != null && l.id == v.song.id && stationPos(v) < 4_000 && player.djOn) player.stationSays(DjCue(l.text, l.text, l.clip, false))
    }

    private suspend fun find(s: Stations.Song): Track? = app.library.jellyfinTrack(s.id) ?: tracks[s.id] ?: withContext(Dispatchers.IO) { app.connect.streamTrack(s.id) }

    private suspend fun load(v0: Stations.View, byItself: Boolean = false) {
        if (busy) return
        busy = true
        try {
            val song = find(v0.song)
            val rest = v0.next.mapNotNull { s -> find(s)?.let { s.id to it } }
            val v = view ?: return
            if (byItself && player.heldStill) return   // paused while the songs were looked up
            if (v.turn != v0.turn) return   // moved on while the songs were looked up: the next look takes the new one
            if (song == null) { if (turn != v.turn) { turn = v.turn; jumpedAt = clock(); app.ui.say("This phone can't play “${v.song.title}”. The next one is on its way.") }; return }
            tracks.clear(); tracks[v.song.id] = song; tracks.putAll(rest); lined = v0.next.map { it.id }
            val step = Stations.follow(null, 0, 0, null, v.song, null, stationPos(v), lead, true) as Stations.Step.Load
            jumpedAt = clock(); quietSince = 0
            player.stationPlay(listOf(song) + rest.map { it.second }, step.atMs, v.name)
            turned(v)
        } finally { busy = false }
    }

    /** A change the others agreed to is in Up next at once; the song playing is left alone. */
    private fun lineUp(v: Stations.View) {
        lined = v.next.map { it.id }; busy = true
        scope.launch {
            try {
                val rest = v.next.mapNotNull { s -> find(s)?.let { s.id to it } }
                if (view == null || idOf(player.current) != v.song.id) { lined = emptyList(); return@launch }
                val cur = tracks[v.song.id] ?: return@launch
                tracks.clear(); tracks[v.song.id] = cur; tracks.putAll(rest)
                player.stationUpNext(rest.map { it.second })
            } finally { busy = false }
        }
    }

    private fun rejoin() {
        val v = view ?: return
        paused = false; quietSince = 0; turn = -1
        scope.launch { try { seen(call(v.id, "beat")); lost = false } catch (_: Exception) { lost = true }; view?.let { load(it) } }
    }

    /** Leaves, and tells the station so. The songs lined up stay as an ordinary queue. */
    fun leave() { stop() }
    private fun stop() {
        run?.cancel(); run = null
        val v = view ?: return
        view = null; paused = false; lost = false; turn = -1; shown = 0; line = null; tracks.clear(); lined = emptyList()
        if (player.interceptor === this) { player.interceptor = null; player.onAutoAdvance = null }
        player.stationLeft()
        val q = "p=$me"
        scope.launch(Dispatchers.IO) { try { web.station(v.id, "leave", q) } catch (_: Exception) { } }
    }

    // ---- asking and answering ----

    private fun act(act: String, more: String = "", then: (Stations.View) -> Unit = {}) {
        val v = view ?: return
        if (paused) { app.ui.say("Press play to rejoin first"); return }
        scope.launch {
            val got = try { call(v.id, act, more) } catch (_: Exception) { app.ui.say("Couldn't reach the station", warn = true); return@launch }
            if (view == null || got.alone != alone) return@launch
            seen(got); look(); then(got)
        }
    }
    fun skip() = act("skip") { if (it.ask?.mine == true) app.ui.say("Asked the others to skip") }
    fun answer(yes: Boolean) { val a = view?.ask ?: return; answered = a.id; act("answer", "&ask=${a.id}&yes=$yes") }
    fun goAhead() { val a = view?.ask ?: return; act("override", "&ask=${a.id}") }
    /** My own copy from here on (nobody sees me, my skips move only mine), or back to everyone's. */
    fun setPrivate(privately: Boolean) {
        val v = view ?: return
        if (alone == privately) return
        if (!privately) { join(v.id); return }
        alone = true; act("beat") { turn = it.turn }
    }
    /** Words for the DJ while on a station: a skip, a song, more or less of something. [done] gets what to say, or null when it wasn't about the station. */
    fun ask(words: String, done: (String?) -> Unit) {
        val v = view
        if (v == null || paused) { done(null); return }
        scope.launch {
            // the station can't be reached (FLACie Web down, no signal): the request goes to the phone's own DJ, which plays the song from Jellyfin or the
            // phone as it does with no station (found 19 Dec: "play Song 12" on a station with the server down only said it couldn't reach it)
            val got = try { call(v.id, "ask", "&words=" + java.net.URLEncoder.encode(words, "UTF-8")) } catch (_: Exception) { done(null); return@launch }
            if (view != null && got.alone == alone) { seen(got); look() }
            done(if (got.understood) got.say else null)
        }
    }

    // ---- the player's own buttons ----

    override fun toggle(): Boolean { if (player.wantsToPlay) return false; rejoin(); return true }
    override fun seek(ms: Long): Boolean { app.ui.say("A live station can't be moved along"); return true }
    override fun next(): Boolean { skip(); return true }
    override fun prev(): Boolean { app.ui.say("A live station only goes forwards"); return true }
    override fun skipTo(index: Int): Boolean { app.ui.say("The station picks the order. Skip asks for the next song"); return true }
    override fun play(list: List<Track>, index: Int): Boolean { stop(); return false }
    override fun enqueue(t: Track, next: Boolean): Boolean {
        ask("add ${t.title} by ${t.artist}") { app.ui.say(it ?: "Only songs in the library can go on a station") }
        return true
    }
}
