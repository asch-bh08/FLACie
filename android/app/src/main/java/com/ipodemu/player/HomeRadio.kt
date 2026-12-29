package com.ipodemu.player

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.ipodemu.App
import com.ipodemu.library.FlacieWebClient
import com.ipodemu.library.LiveRadio
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/*
 * The radio in Home's half circle (4v0, mockup radio-home A; the web's Home.razor): the stations you saved and play, FLACie's own, then the country's
 * popular ones. It takes the place of the radio strip that stood at the top of Home.
 */

/** One station in the half circle. */
internal data class HomeStation(val id: String, val own: Boolean, val name: String, val dab: LiveRadio.Station?) {
    val key get() = "radio:" + (if (own) "own" else "dab") + ":" + id
    val kind get() = if (own) "Live station" else "DAB radio"
}

internal object HomeRadio {
    /** Yours first, then FLACie's own, then the popular ones: each once, 24 at most, and the one on air always among them. */
    fun stations(yours: List<LiveRadio.Station>, own: List<Pair<String, String>>, near: List<LiveRadio.Station>, on: HomeStation?): List<HomeStation> {
        val l = (yours.map { HomeStation(it.id, false, it.name, it) } + own.take(8).map { HomeStation(it.first, true, it.second, null) } +
            near.map { HomeStation(it.id, false, it.name, it) }).distinctBy { it.key }.take(24)
        return if (on == null || l.any { it.id == on.id }) l else listOf(on) + l
    }
}

private var nearKept: List<LiveRadio.Station> = emptyList()

@Composable
internal fun rememberHomeStations(snap: PlayerSnap): List<HomeStation> {
    val app = LocalApp.current
    LaunchedEffect(Unit) { SavedStations.load(app); FrequentStations.load(app) }
    var near by remember { mutableStateOf(nearKept) }
    LaunchedEffect(Unit) {
        if (near.isNotEmpty()) return@LaunchedEffect
        val country = java.util.Locale.getDefault().country.uppercase(); val web = FlacieWebClient(app.prefs)
        val found = try { withContext(Dispatchers.IO) { if (web.available) web.radioLive(country, "", "").takeIf { it.isNotEmpty() } else null } } catch (_: Exception) { null }
            ?: try { withContext(Dispatchers.IO) { LiveRadio.fetch(country, "", "") } } catch (_: Exception) { emptyList() }
        found.let(LiveRadio::remember); near = found; nearKept = found
    }
    val own = rememberStations(everyMs = 60_000).orEmpty()
    val station = stationOn(app.player.current, snap.breakOn); val dabId = dabOn(station); val view = app.stations.view
    val on = if (station != null && dabId != null) HomeStation(dabId, false, LiveRadio.stationName(station), LiveRadio.stationOf(station))
        else view?.let { HomeStation(it.id, true, it.name, null) }
    return HomeRadio.stations((SavedStations.list + FrequentStations.list).distinctBy { it.id }, own.map { it.id to it.name }, near, on)
}

/** The one that plays, on the phone's player or in a station of FLACie's. */
@Composable
internal fun homeStationOn(snap: PlayerSnap): String? { val app = LocalApp.current; return dabOn(stationOn(app.player.current, snap.breakOn)) ?: app.stations.view?.id }

/** Plays it, or stops it when it is the one on. */
internal fun homeStationPlay(app: App, all: List<HomeStation>, s: HomeStation, on: String?) {
    if (s.id == on) { app.player.toggle(); return }
    if (s.own) app.stations.join(s.id) else s.dab?.let { playDab(app, all.mapNotNull { x -> x.dab }, it) }
}

/** The song on it where that is known, else what kind of station it is. */
private fun homeLine(app: App, snap: PlayerSnap, s: HomeStation, on: String?): String {
    if (s.own) return app.stations.view?.takeIf { it.id == s.id }?.song?.let { listOf(it.title, it.artist).filter(String::isNotBlank).joinToString(" · ") }.orEmpty()
    if (s.id == on && snap.breakOn == null) airLine(app).takeIf { it.isNotEmpty() }?.let { return it }
    return listOfNotNull(s.dab?.country?.takeIf { it.isNotEmpty() }, s.dab?.tags?.firstOrNull()?.takeIf { it.isNotEmpty() }).joinToString(" · ")
}

/** Under the half circle: the picked one's name, Save, and the way to the Radio page. */
@Composable
internal fun HomeRadioName(s: HomeStation, snap: PlayerSnap, nav: PlayerNav) {
    val app = LocalApp.current; val sc = LocalScheme.current; val line = homeLine(app, snap, s, homeStationOn(snap))
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        KitTxt(s.name, KitStyle.BODY, ipod = 24f, weight = FontWeight.Bold, maxLines = 3, align = androidx.compose.ui.text.style.TextAlign.Center)
        KitTxt(if (line.isEmpty()) s.kind else "${s.kind} · $line", KitStyle.SMALL, ipod = 14f, color = sc.onBgDim, maxLines = 3, align = androidx.compose.ui.text.style.TextAlign.Center)
        Row(Modifier.padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            s.dab?.let { StationStar(it, sc.onBg, Modifier.size(48.dp)) }
            Box(Modifier.lively().size(48.dp).clip(RoundedCornerShape(14.dp)).semantics { contentDescription = "The Radio page"; role = Role.Button }.clickable { nav.push(Screen.Radio) },
                contentAlignment = Alignment.Center) { GlyphIcon(Glyph.RADIO, Modifier.size(22.dp), sc.onBg) }
        }
    }
}

/** The stations where the songs of a playlist would be, with Show all. A press turns the half circle to it and plays it. */
@Composable
internal fun HomeRadioList(all: List<HomeStation>, pick: String?, snap: PlayerSnap, nav: PlayerNav, rows: Int, onPick: (HomeStation) -> Unit) {
    val app = LocalApp.current; val sc = LocalScheme.current; val on = homeStationOn(snap)
    Column(Modifier.fillMaxWidth().padding(horizontal = 12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.weight(1f)) { Section("Radio stations", maxLines = 2) }
            Box(Modifier.lively().heightIn(min = 44.dp).clickable { nav.push(Screen.Radio) }.padding(horizontal = 6.dp), contentAlignment = Alignment.Center) {
                KitTxt("Show all", KitStyle.SMALL, ipod = 14f, color = sc.accent, weight = FontWeight.SemiBold)
            }
        }
        if (all.isEmpty()) KitTxt("Finding stations", KitStyle.SMALL, ipod = 14f, color = sc.onBgDim, modifier = Modifier.padding(8.dp))
        for (s in all.take(rows)) {
            val playing = s.id == on && snap.playing; val line = homeLine(app, snap, s, on)
            Row(Modifier.lively().fillMaxWidth().heightIn(min = 60.dp).clip(RoundedCornerShape(14.dp)).background(if (s.key == pick) sc.onBg.copy(alpha = .1f) else Color.Transparent)
                .semantics(mergeDescendants = true) { contentDescription = "Play ${s.name}"; role = Role.Button; selected = s.key == pick }.clickable { onPick(s); if (!playing) homeStationPlay(app, all, s, if (s.id == on) null else on) }
                .padding(horizontal = 8.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                StationPictureBox(s.name, Modifier.size(48.dp), logo = s.dab?.favicon.orEmpty(), corner = 10.dp)
                Column(Modifier.weight(1f)) {
                    KitTxt(s.name, KitStyle.BODY, ipod = 15f, weight = FontWeight.Bold, maxLines = 3)
                    KitTxt(line.ifEmpty { s.kind }, KitStyle.SMALL, ipod = 13f, color = sc.onBgDim, maxLines = 3)
                }
                if (playing) AirWord("ON AIR", dot = true)
            }
        }
    }
}
