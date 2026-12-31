package com.ipodemu.player

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.ipodemu.App
import com.ipodemu.library.CoverLookup
import com.ipodemu.library.FlacieWebClient
import com.ipodemu.library.LiveRadio
import com.ipodemu.library.StationSong
import com.ipodemu.library.Track
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

// What each station plays now, in the lists of stations and on the dial, and Up next on a station (4l9, mockup radio-dial-2 A; the web's AirCover and RadioQueue).

/** What the stations on the screen play now, asked for all of them together, and only while they are on the screen. A station nobody can tell of is not in it. */
internal object PlayingNow {
    private const val AGAIN_MS = 10_000L
    private val songs = mutableStateMapOf<String, StationSong>()
    private val wanted = HashMap<String, Int>()
    private val asked = HashSet<String>()
    private val wake = Channel<Unit>(Channel.CONFLATED)
    private var job: kotlinx.coroutines.Job? = null
    private var lost = 0
    private val scope = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.SupervisorJob() + Dispatchers.Main.immediate)

    fun of(id: String?): StationSong? = id?.let { songs[it] }

    /** Keeps [ids] asked for until it is cancelled. */
    suspend fun watch(app: App, ids: List<String>) {
        for (x in ids) wanted[x] = (wanted[x] ?: 0) + 1
        if (job?.isActive != true) job = scope.launch { look(app) }
        wake.trySend(Unit)
        try { awaitCancellation() } finally {
            for (x in ids) { val n = (wanted[x] ?: 1) - 1; if (n <= 0) { wanted.remove(x); asked.remove(x) } else wanted[x] = n }
            if (wanted.isEmpty()) { job?.cancel(); job = null }
        }
    }

    private suspend fun look(app: App) {
        while (true) {
            // new ones on the screen are asked at once (a list being scrolled: together), all of them again every ten seconds
            val new = withTimeoutOrNull(AGAIN_MS) { wake.receive() } != null
            if (new) delay(250)
            val ids = wanted.keys.filter { !new || it !in asked }
            if (ids.isEmpty()) continue
            asked += ids
            val got = withContext(Dispatchers.IO) { val web = FlacieWebClient(app.prefs); if (!web.available) emptyMap<String, StationSong>() else runCatching { ids.chunked(LiveRadio.PLAYING_MAX).map(web::radioPlaying).fold(emptyMap<String, StationSong>()) { a, b -> a + b } }.getOrNull() }
            // an ask lost on the way says nothing about the songs, but they are not kept for long either
            if (got == null) { if (++lost >= 3) songs.clear(); continue }
            lost = 0
            for (x in ids) { val s = got[x]; if (s == null) songs.remove(x) else if (songs[x] != s) songs[x] = s }
        }
    }
}

/** Asks what [ids] play now for as long as this is on the screen; read it with [PlayingNow.of]. */
@Composable
internal fun WatchPlaying(ids: List<String>) { val app = LocalApp.current; if (ids.isNotEmpty()) SeenEffect(ids) { PlayingNow.watch(app, ids) } }

/** What one station plays now; null when it can't be told, or [skip]. */
@Composable
internal fun rememberPlaying(id: String, skip: Boolean = false): StationSong? { if (skip) return null; WatchPlaying(remember(id) { listOf(id) }); return PlayingNow.of(id) }

/** The cover of a song on the radio: your own copy's, else the station's word for it, else the catalogue's. */
@Composable
internal fun AirCover(s: StationSong, size: Dp = 40.dp, modifier: Modifier = Modifier) {
    val app = LocalApp.current
    val art = remember(s.artist, s.title, s.artUrl) { app.library.findSong(s.title, s.artist)?.artKey ?: s.artUrl.ifEmpty { null } ?: CoverLookup.key(s.artist, "", s.title) }
    ArtImage(art, modifier.size(size), thumb = true, corner = if (size > 44.dp) 10.dp else 8.dp)
}

/** The rows under the dial while a station is on, or a song of yours over its adverts. */
internal class RadioRows(val over: List<Track>, val was: List<StationSong>)

@Composable
internal fun rememberRadioRows(station: Track): RadioRows {
    val app = LocalApp.current
    val over by seenEvery(1_000L) { app.player.overAdverts }
    var was by remember(station.path) { mutableStateOf(emptyList<StationSong>()) }
    SeenEffect(station.path) {
        while (true) {
            val at = app.player.stationHeard()
            // (an ask lost on the way: what was on stays)
            if (at != null) withContext(Dispatchers.IO) { runCatching { val web = FlacieWebClient(app.prefs); if (web.available) web.radioWas(at.first, at.second, at.third) else emptyList<StationSong>() }.getOrNull() }?.let { was = it }
            delay(5_000L)
        }
    }
    return RadioRows(over, was)
}

/** "Over the adverts": the one or two songs of yours that play over them. */
internal fun androidx.compose.foundation.lazy.LazyListScope.overRows(rows: RadioRows, nowPath: String?, station: Track) {
    if (rows.over.isEmpty()) return
    item { SerifTitle("Over the adverts", Modifier.padding(start = 4.dp, top = 16.dp, bottom = 6.dp), size = 24f, maxLines = 2) }
    items(rows.over.size) { i ->
        val t = rows.over[i]
        RadioSongRow(StationSong(t.artist, t.title), t.artist + if (t.path == nowPath) " · on now" else " · from your library", station, t)
    }
}

/** "Was on": what the station had on before, the latest first. */
internal fun androidx.compose.foundation.lazy.LazyListScope.wasRows(rows: RadioRows, station: Track) {
    if (rows.was.isEmpty()) return
    item { SerifTitle("Was on", Modifier.padding(start = 4.dp, top = 16.dp, bottom = 6.dp), size = 24f) }
    items(rows.was.size) { i -> val s = rows.was[i]; RadioSongRow(s, s.artist + " · " + LiveRadio.agoWords(s.ago), station, null) }
}

@Composable
private fun RadioSongRow(s: StationSong, sub: String, station: Track, mine: Track?) {
    val app = LocalApp.current; val sc = LocalScheme.current; val nav = LocalPlayerNav.current
    Row(Modifier.lively().fillMaxWidth().clip(RoundedCornerShape(14.dp)).semantics(mergeDescendants = true) { contentDescription = "Play ${s.title}: $sub. The station stops"; role = Role.Button }
        .clickable(enabled = nav != null) { nav?.sheet = radioSongAsk(app, s, LiveRadio.stationName(station), mine) }.padding(8.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        if (mine != null) ArtImage(mine.artKey, Modifier.size(52.dp), thumb = true, corner = 10.dp) else AirCover(s, 52.dp)
        Column(Modifier.weight(1f)) {
            KitTxt(s.title, KitStyle.BODY, ipod = 15f, weight = FontWeight.SemiBold, maxLines = 4)
            KitTxt(sub, KitStyle.SMALL, ipod = 12.5f, color = sc.onBgDim, maxLines = 4)
        }
    }
}

/** Said before a song takes the station's place; the web's words. */
internal fun radioSongAsk(app: App, s: StationSong, station: String, mine: Track?): SheetSpec = SheetSpec("Play ${s.title}?", "$station stops. After this song your queue goes on as always.", listOf(
    SheetItem("Play the song", Glyph.PLAY) { playFromRadio(app, s, mine) },
    SheetItem("Keep the radio", Glyph.RADIO) {},
))

/** The station goes on until the song can play: one that can't be had stops nothing. */
private fun playFromRadio(app: App, s: StationSong, mine: Track?) {
    val from = "From the radio"
    val own = mine ?: app.library.findSong(s.title, s.artist)
    if (own != null) {
        // the one on over the adverts goes on from where it is
        val at = if (app.player.current?.path == own.path) app.player.positionMs else 0L
        app.player.play(listOf(own), 0, context = from)
        if (at > 0) app.player.seekTo(at)
        return
    }
    fun no() = app.ui.say("“${s.title}” can't be played right now, so the radio stays on", warn = true)
    if (!FlacieWebClient(app.prefs).available || !app.player.online()) { no(); return }
    val station = app.player.stationHeard()?.first
    app.ui.say("Finding “${s.title}”…")
    kotlinx.coroutines.CoroutineScope(Dispatchers.Main.immediate).launch {
        val facts = withContext(Dispatchers.IO) { withTimeoutOrNull(8_000L) { runCatching { FlacieWebClient(app.prefs).radioSong(s.title, s.artist)?.song }.getOrNull() } }
        app.library.downloadAndStream(s.artist, s.title, facts?.album.orEmpty(), facts?.durationMs ?: 0L, s.artUrl.ifEmpty { null }, noStream = { no() }) { t ->
            // (something else chosen meanwhile: that stays on)
            if (app.player.stationHeard()?.first == station) app.player.play(listOf(t), 0, context = from)
        }
    }
}
