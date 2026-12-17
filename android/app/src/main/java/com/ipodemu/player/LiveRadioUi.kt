package com.ipodemu.player

import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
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
 * "Your stations" (owner, 13 Dec: "have saved ones"): the account's saved live stations on the server (/api/radio/saved), with the phone's own copy so
 * they show at once and without a connection. A star on a station's row saves it or takes it off.
 */
internal object SavedStations {
    var list by mutableStateOf<List<LiveRadio.Station>>(emptyList()); private set
    private var loaded = false

    private fun file(app: com.ipodemu.App) = java.io.File(app.filesDir, "radio-saved.json")

    fun isSaved(id: String) = list.any { it.id == id }

    /** The phone's copy at once, then the server's (on a background thread). */
    suspend fun load(app: com.ipodemu.App) {
        if (!loaded) {
            loaded = true
            val kept = withContext(Dispatchers.IO) { try { LiveRadio.parseStations(file(app).readText()) } catch (_: Exception) { emptyList() } }
            if (list.isEmpty()) list = kept
            LiveRadio.remember(kept)
        }
        val web = FlacieWebClient(app.prefs)
        if (!web.available) return
        val fromServer = try { withContext(Dispatchers.IO) { web.radioSaved() } } catch (_: Exception) { null } ?: return
        LiveRadio.remember(fromServer)
        list = fromServer
        withContext(Dispatchers.IO) { try { file(app).writeText(LiveRadio.toJson(fromServer)) } catch (_: Exception) { } }
    }

    /** Saves [st] or takes it off: shown at once, kept on the phone, sent to the server behind it. */
    fun toggle(app: com.ipodemu.App, st: LiveRadio.Station) {
        val on = !isSaved(st.id)
        list = if (on) list + st else list.filter { it.id != st.id }
        LiveRadio.remember(listOf(st))
        val copy = list
        Thread({
            try { file(app).writeText(LiveRadio.toJson(copy)) } catch (_: Exception) { }
            val web = FlacieWebClient(app.prefs)
            if (web.available) try { web.setRadioSaved(st.id, on) } catch (_: Exception) { }
        }, "radio-save").apply { isDaemon = true }.start()
        app.ui.say(if (on) "${st.name} saved to Your stations" else "${st.name} taken off Your stations")
    }
}

/** The account's most played live stations (owner, 14 Dec: "have a frequently played radios"): the server counts each listen. */
internal object FrequentStations {
    var list by mutableStateOf<List<LiveRadio.Station>>(emptyList()); private set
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
 * The heart on live radio (owner, 14 Dec: "get the radio song playing like fav that goes into favs, and then also in the fav button add a little
 * menu for fav the radio station or the song playing"): a tap opens a little sheet, the song on air (into Favourites as a Search song is, and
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
    // the app's own sheet, over everything and unfolding from the heart (owner, 17 Dec, 1x4: "that fav button popup open is ugly black border then black
    // srceen": it was drawn inside the player's row of buttons)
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
 * "● LIVE RADIO · Station" in red over the song on air (owner, 13 Dec: "make the now playing very clear that it's live radio not a song"). The dot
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
        androidx.compose.foundation.text.BasicText("DAB RADIO · " + LiveRadio.stationName(t), style = TextStyle(color = LiveRed, fontSize = size.sp, fontWeight = FontWeight.Bold, letterSpacing = .06.sp),
            maxLines = 2)
    }
}

/** The strip in the cover over a station's ad break: its logo, "Ad break", and what a tap does: back to the station ([song] playing), or your song again. */
@Composable
internal fun CoverBreak(station: Track, ending: Boolean, song: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val name = LiveRadio.shortName(station)
    Row(modifier.lively().clip(RoundedCornerShape(14.dp)).background(Color(0xD9101214)).clickable(onClickLabel = if (song) "Back to the radio" else "Play a song instead", onClick = onClick)
        .semantics(mergeDescendants = true) {}.padding(8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Box(Modifier.size(36.dp).clip(RoundedCornerShape(8.dp)).background(Color.hsl(radioHue(station.title), .55f, .26f)), contentAlignment = Alignment.Center) {
            GlyphIcon(Glyph.RADIO, Modifier.size(18.dp), Color.White.copy(alpha = .7f))
            if (!station.artKey.isNullOrEmpty()) RemoteArtImage(station.artKey, Modifier.size(36.dp), corner = 8.dp)
        }
        androidx.compose.foundation.layout.Column(Modifier.weight(1f, fill = false)) {
            KitTxt(if (ending) "Music's back" else "Ad break", KitStyle.BODY, ipod = 15f, weight = FontWeight.Bold, color = Color.White)
            KitTxt(name + if (ending) ", going back now" else " is back soon", KitStyle.SMALL, ipod = 12.5f, color = Color.White.copy(alpha = .8f), maxLines = 2)
        }
        Row(Modifier.clip(RoundedCornerShape(10.dp)).background(Color.White).padding(horizontal = 10.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            GlyphIcon(if (song) Glyph.RADIO else Glyph.NOTE, Modifier.size(16.dp), Color.Black)
            KitTxt(if (song) "Back" else "Song", KitStyle.SMALL, ipod = 13f, weight = FontWeight.Bold, color = Color.Black)
        }
    }
}

/** The LIVE tag on the cover. */
@Composable
internal fun LiveTag(modifier: Modifier = Modifier) {
    Box(modifier.clip(RoundedCornerShape(6.dp)).background(LiveRed).padding(horizontal = 8.dp, vertical = 3.dp)) {
        androidx.compose.foundation.text.BasicText("LIVE", style = TextStyle(color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = 1.sp))
    }
}

/** Where the time goes on a song, in the same row (owner, 13 Dec: "don't change the bar, just change the contents"): LIVE where the time
 *  played is, a full line where the seek bar is (nothing to seek to), "on air" where the length is. The web's player bar does the same. */
@Composable
internal fun LiveTimeNote(color: Color, modifier: Modifier = Modifier) {
    androidx.compose.foundation.layout.Row(modifier.fillMaxWidth().padding(vertical = 10.dp).semantics { contentDescription = "DAB radio, on air now" }, verticalAlignment = Alignment.CenterVertically) {
        androidx.compose.foundation.text.BasicText("● LIVE", style = TextStyle(color = color, fontSize = 13.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = 1.sp))
        Box(Modifier.weight(1f).padding(horizontal = 12.dp).height(4.dp).clip(RoundedCornerShape(2.dp)).background(color.copy(alpha = .55f)))
        androidx.compose.foundation.text.BasicText("on air", style = TextStyle(color = color.copy(alpha = .8f), fontSize = 13.sp, fontWeight = FontWeight.Medium))
    }
}
