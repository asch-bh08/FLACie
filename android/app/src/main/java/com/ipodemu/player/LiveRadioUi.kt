package com.ipodemu.player

import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.basicMarquee
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.ipodemu.library.FlacieWebClient
import com.ipodemu.library.LiveRadio
import com.ipodemu.library.Track
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** The red of live radio (the web's LIVE RADIO line). */
internal val LiveRed = Color(0xFFE5484D)

/**
 * "Your stations" (owner, 13 Dec: "…"): the account's saved live stations on the server (/api/radio/saved), with the phone's own copy so
 * they show at once and without a connection. A star on a station's row saves it or takes it off.
 */
internal object SavedStations {
    var list by mutableStateOf<List<LiveRadio.Station>>(emptyList()); private set
    private var loaded = false

    /** Each account has its own stars: they are not shown to, or sent for, the next one signing in here (3s4, 24 Dec). */
    private fun of(app: com.ipodemu.App) = app.prefs.accountUserId.let { if (it.isBlank()) "" else "-$it" }
    private fun file(app: com.ipodemu.App): java.io.File {
        val own = java.io.File(app.filesDir, "radio-saved${of(app)}.json")
        // the list kept before this was per account is the signed-in account's
        val old = java.io.File(app.filesDir, "radio-saved.json")
        if (own != old && !own.exists() && old.exists()) old.renameTo(own)
        return own
    }

    /** Written whole, with a good copy beside it (4k3): the app stopped half way through a write left no stations at all without a connection. */
    private val files = HashMap<String, com.ipodemu.library.KeptText>()
    /** The file's one keeper, which has always read it before it writes: one that never did wrote over a file it could not read. Not on the main thread. */
    private fun copyOf(file: java.io.File) = files.getOrPut(file.path) { com.ipodemu.library.KeptText(file, { org.json.JSONArray(it); true }).also { it.read() } }
    private fun stored(file: java.io.File): List<LiveRadio.Station> = synchronized(files) { try { copyOf(file).read()?.let(LiveRadio::parseStations) } catch (_: Exception) { null } ?: emptyList() }
    private fun keep(file: java.io.File, stations: List<LiveRadio.Station>) { synchronized(files) { try { copyOf(file).write(LiveRadio.toJson(stations)) } catch (_: Exception) { } } }
    /** The file whose stations are in [list]; until then a star is joined to what the file holds. */
    @Volatile private var ready: String? = null

    /** Signed out: nothing of that account's list stays on screen. */
    fun forget() { list = emptyList(); loaded = false; ready = null }

    fun isSaved(id: String) = list.any { it.id == id }

    /**
     * Stars the server has not been told of yet (no signal, a restart), by station: saved or taken off. They are sent again each time the list is
     * read, and stay on the list until then: the server's list used to put a station saved with no signal straight back off (22 Dec, 3v2).
     */
    private fun waiting(app: com.ipodemu.App): android.content.SharedPreferences {
        val own = app.getSharedPreferences("radio-waiting${of(app)}", 0)
        if (of(app).isNotEmpty()) app.getSharedPreferences("radio-waiting", 0).let { old ->
            if (old.all.isNotEmpty()) { own.edit().apply { for ((id, on) in old.all) putBoolean(id, on == true) }.apply(); old.edit().clear().apply() }
        }
        return own
    }

    private fun send(app: com.ipodemu.App, web: FlacieWebClient, id: String, on: Boolean) {
        try { web.setRadioSaved(id, on) } catch (_: Exception) { return }
        // (changed again meanwhile: that one still has to go)
        val w = waiting(app); synchronized(this) { if (w.contains(id) && w.getBoolean(id, on) == on) w.edit().remove(id).apply() }
    }

    /** The server's list with what it has not heard yet put right; [known] is the phone's own list, for the stations it has just saved. */
    internal fun merged(server: List<LiveRadio.Station>, known: List<LiveRadio.Station>, waiting: Map<String, Boolean>): List<LiveRadio.Station> =
        server.filter { waiting[it.id] != false } + known.filter { k -> waiting[k.id] == true && server.none { it.id == k.id } }

    /** The phone's copy at once, then the server's (on a background thread). */
    suspend fun load(app: com.ipodemu.App) {
        // signed out or changed over while this waits for the server: the answer is the person's before, not for this one's list or file
        val who = of(app); val mine = file(app)
        if (!loaded) {
            loaded = true
            val kept = withContext(Dispatchers.IO) { stored(mine) }
            if (of(app) != who) return
            list = merged(kept, list, waiting(app).all.mapValues { it.value == true })   // (a star pressed meanwhile stays)
            ready = mine.path
            LiveRadio.remember(kept)
        }
        val web = FlacieWebClient(app.prefs)
        if (!web.available) return
        val told = try { withContext(Dispatchers.IO) { for ((id, on) in waiting(app).all) send(app, web, id, on == true); web.radioSaved() } } catch (_: Exception) { null } ?: return
        if (of(app) != who) return
        val fromServer = merged(told, list, waiting(app).all.mapValues { it.value == true })
        LiveRadio.remember(fromServer)
        list = fromServer
        withContext(Dispatchers.IO) { keep(mine, fromServer) }
    }

    /** Saves [st] or takes it off: shown at once, kept on the phone, sent to the server behind it. */
    fun toggle(app: com.ipodemu.App, st: LiveRadio.Station) {
        val on = !isSaved(st.id)
        val kept = file(app)
        list = if (on) list + st else list.filter { it.id != st.id }
        LiveRadio.remember(listOf(st))
        val copy = list
        synchronized(this) { waiting(app).edit().putBoolean(st.id, on).apply() }
        Thread({
            keep(kept, if (ready == kept.path) copy else merged(stored(kept), copy, mapOf(st.id to on)))
            val web = FlacieWebClient(app.prefs)
            if (web.available) send(app, web, st.id, on)
        }, "radio-save").apply { isDaemon = true }.start()
        app.ui.say(if (on) "${st.name} saved to Your stations" else "${st.name} taken off Your stations")
    }
}

/** The account's most played live stations (owner, 14 Dec: "…"): the server counts each listen. */
internal object FrequentStations {
    var list by mutableStateOf<List<LiveRadio.Station>>(emptyList()); private set
    fun forget() { list = emptyList() }
    suspend fun load(app: com.ipodemu.App) {
        val web = FlacieWebClient(app.prefs)
        if (!web.available) return
        val got = try { withContext(Dispatchers.IO) { web.radioFrequent() } } catch (_: Exception) { null } ?: return
        LiveRadio.remember(got)
        list = got
    }
}

/** ☆ / ★: save a live station to Your stations, or take it off. */
@Composable
internal fun StationStar(st: LiveRadio.Station, tint: Color, modifier: Modifier = Modifier) {
    val app = LocalApp.current
    val on = SavedStations.isSaved(st.id)
    Box(modifier.lively().size(44.dp).clip(RoundedCornerShape(12.dp)).semantics { contentDescription = if (on) "Take ${st.name} off Your stations" else "Save ${st.name} to Your stations"; role = Role.Button }
        .clickable { SavedStations.toggle(app, st) }, contentAlignment = Alignment.Center) {
        androidx.compose.foundation.text.BasicText(if (on) "★" else "☆", style = TextStyle(color = if (on) LiveRed else tint, fontSize = 24.sp))
    }
}

/**
 * The heart on live radio (owner, 14 Dec: "…"): a tap opens a little sheet, the song on air (into Favourites as a Search song is, and
 * saved to the library) or the station (Your stations). Lit when either is. The web's is the same (LiveHeart.razor).
 */
@Composable
internal fun LiveHeart(st: LiveRadio.Station, onAir: LiveRadio.OnAir?, tint: Color, lit: Color, modifier: Modifier = Modifier) {
    val app = LocalApp.current
    var open by remember { mutableStateOf<SheetSpec?>(null) }
    val song = onAir?.takeIf { it.artist.isNotBlank() && it.title.isNotBlank() }
    val songFav = song != null && app.userData.isFavorite(app.library.findSong(song.title, song.artist) ?: catalogStub(app, song.artist, song.title, "", 0))
    val stationFav = SavedStations.isSaved(st.id)
    val on = songFav || stationFav
    val nav = LocalPlayerNav.current
    // the app's own sheet, over everything and unfolding from the heart (owner, 17 Dec, 1x4: "…": it was drawn inside the player's row of buttons)
    val show = {
        val items = ArrayList<SheetItem>()
        if (song != null) items += SheetItem(if (songFav) "Remove the song from liked songs" else "Add the song to liked songs", if (songFav) Glyph.HEART_FILLED else Glyph.HEART,
            tile = true, detail = song.title + " · " + song.artist) { heartCatalog(app, song.artist, song.title, "", 0) }
        items += SheetItem(if (stationFav) "Remove from your stations" else "Add to your stations", if (stationFav) Glyph.HEART_FILLED else Glyph.RADIO,
            tile = true, detail = st.name) { SavedStations.toggle(app, st) }
        val s = SheetSpec("Like", null, items)
        if (nav != null) nav.sheet = s else open = s
    }
    Box(modifier.lively(sparks = true).size(44.dp).clip(RoundedCornerShape(12.dp)).semantics { contentDescription = "Like"; role = Role.Button }
        .clickable(onClick = show), contentAlignment = Alignment.Center) {
        GlyphIcon(if (on) Glyph.HEART_FILLED else Glyph.HEART, Modifier.size(24.dp), if (on) lit else tint)
    }
    open?.let { ActionSheet(it.title, null, it.items) { open = null } }
}

/**
 * "● LIVE RADIO · Station" in red over the song on air (owner, 13 Dec: "…"). The dot
 * pulses a few times when the station starts, then rests (never with animations off).
 */
@Composable
internal fun LiveRadioLine(t: Track, modifier: Modifier = Modifier, size: Float = 13f) {
    val dot = remember { Animatable(1f) }
    // the saved stations name the station for Info and the star after a restart, before the Radio page is opened
    val app = LocalApp.current
    LaunchedEffect(Unit) { SavedStations.load(app) }
    LaunchedEffect(t.path) {
        if (!Tweaks.motion) return@LaunchedEffect
        repeat(4) { dot.animateTo(.25f, tween(450)); dot.animateTo(1f, tween(450)) }
    }
    Row(modifier.semantics(mergeDescendants = true) { contentDescription = "DAB radio, ${LiveRadio.stationName(t)}" }, verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Box(Modifier.size((size * .62f).dp).alpha(dot.value).clip(CircleShape).background(LiveRed))
        androidx.compose.foundation.text.BasicText("DAB RADIO · " + LiveRadio.stationName(t), style = TextStyle(fontFamily = LocalStyle.current.font, color = LiveRed, fontSize = size.sp, fontWeight = FontWeight.Bold, letterSpacing = .06.sp),
            maxLines = 2)
    }
}

/** The LIVE tag on the cover. */
@Composable
internal fun LiveTag(modifier: Modifier = Modifier) {
    Box(modifier.clip(RoundedCornerShape(6.dp)).background(LiveRed).padding(horizontal = 8.dp, vertical = 3.dp)) {
        androidx.compose.foundation.text.BasicText("ON AIR", style = TextStyle(fontFamily = LocalStyle.current.font, color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = 1.sp))
    }
}

/** What [OnAirTags] says: ON AIR with the station's own quality after it, as "FLAC 16-bit / 44.1 kHz" does; STOPPED while it does not play. */
internal fun onAirWords(playing: Boolean, quality: String?): Pair<String, String> = airWord(playing, onBreak = false, ending = false) to quality.orEmpty().trim()

/** A station on the air, where a song has its quality label (4s9, 4t3): ON AIR, always red, with its live circle; the station's quality beside it steps aside first where room is short. */
@Composable
internal fun OnAirTags(t: Track, playing: Boolean, ground: Color, ink: Color, modifier: Modifier = Modifier) {
    val (word, quality) = onAirWords(playing, LiveRadio.stationOf(t)?.quality); val on = if (playing) Color.White else ink
    WholeRow(modifier.semantics(mergeDescendants = true) { contentDescription = if (playing) "On air now" else "Stopped" }, gap = 8.dp) {
        Row(Modifier.clip(RoundedCornerShape(Kit.rFormat)).background(if (playing) LiveRed else ground).padding(start = 7.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(8.dp).clip(CircleShape).background(on)); FormatTag(word, bg = Color.Transparent, fg = on)
        }
        if (quality.isNotEmpty()) FormatTag(quality, bg = ground, fg = ink)
    }
}

/** The top of Now Playing on a station: DAB RADIO and the station's name, red, on two lines, so a small phone has room for both (4t3). */
@Composable
internal fun StationTop(t: Track) {
    val app = LocalApp.current; LaunchedEffect(Unit) { SavedStations.load(app) }   // (they name the station after a restart, before the Radio page is opened)
    androidx.compose.foundation.layout.Column(Modifier.semantics(mergeDescendants = true) { contentDescription = "DAB radio, ${LiveRadio.stationName(t)}" }, horizontalAlignment = Alignment.CenterHorizontally) {
        SText("DAB RADIO", family = SleeveFonts.mono, size = 10f, color = LiveRed, spacing = .14f, maxLines = 1)
        SText(LiveRadio.stationName(t), Modifier.basicMarquee(iterations = Int.MAX_VALUE, initialDelayMillis = 1500), family = SleeveFonts.sans, size = 14f, color = LiveRed, maxLines = 1)
    }
}
