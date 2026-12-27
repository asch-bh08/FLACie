package com.ipodemu.player

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.clickable
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.ipodemu.App
import com.ipodemu.library.LiveRadio
import com.ipodemu.library.Stations

/**
 * The stations in Home's half circle (4m1, 27 Dec), its third choice beside Playlists and Quick picks: the ones you play and saved, then FLACie's own. Until then
 * they stood in a strip of their own over it (4i4). The web has the same (HomeStations.cs). Made afresh as Home is drawn, so what is on the air is always today's.
 */
internal class HomeStations(private val app: App, private val snap: PlayerSnap, private val dab: List<LiveRadio.Station>, private val own: List<Stations.Tile>, val stops: List<DialStop>, val onId: String?) {
    /** The half circle's key of a station, and the station of a key. */
    fun of(key: String?): DialStop? = if (key == null || !key.startsWith(KEY)) null else key.substring(KEY.length).let { id -> stops.firstOrNull { it.id == id } }
    fun isOn(s: DialStop?) = s != null && s.id == onId
    fun plays(s: DialStop?) = isOn(s) && snap.playing

    /** What it is, for the line under its name: on air, or which kind of radio. */
    fun kind(s: DialStop): String = if (s.kind == DialKind.OWN) (if (plays(s)) "Live" else "Live station") else airKind(plays(s), snap.breakOn != null, snap.breakEnding)
    /** The song on it now, else what it plays. */
    fun line(s: DialStop): String = if (s.kind == DialKind.OWN) (if (isOn(s)) app.stations.view?.song?.let { songLine(it.title, it.artist) } else own.firstOrNull { it.id == s.id }?.let { songLine(it.title, it.artist) }).orEmpty().ifEmpty { OWN_LINE }
        else (if (!isOn(s)) "" else if (snap.breakOn != null) snap.track?.let { songLine(it.title, it.artist) }.orEmpty() else airLine(app)).ifEmpty { tags(s) }
    /** What a station plays and how well, without asking what is on it. */
    fun tags(s: DialStop): String = if (s.kind == DialKind.OWN) OWN_LINE else dab.firstOrNull { it.id == s.id }?.let { d -> listOf(d.tags.firstOrNull()?.replaceFirstChar(Char::uppercase).orEmpty(), d.quality).filter { it.isNotEmpty() }.joinToString(" · ") }.orEmpty()
    fun about(s: DialStop): List<String> = listOf(kind(s), line(s))

    /** Plays it, the others after it, so Next in the player changes station too; the one that is on stops, or goes on. */
    fun press(s: DialStop) { if (isOn(s)) app.player.toggle() else if (s.kind == DialKind.OWN) app.stations.join(s.id) else dab.firstOrNull { it.id == s.id }?.let { playDab(app, dab, it) } }

    fun items(): List<InfinityItem> = stops.map { s -> InfinityItem(KEY + s.id, null, s.name, tags(s), play = { press(s) }, rows = { emptyList() }, open = {}, now = isOn(s), first = { null }, station = s) }

    companion object {
        const val KEY = "st:"
        private const val OWN_LINE = "Your library, always on"
        /** "On air", or what is heard instead (the web's HomeStations.Kind). */
        fun airKind(playing: Boolean, onBreak: Boolean, ending: Boolean): String = if (!playing) "DAB radio" else if (!onBreak) "On air" else if (ending) "Music’s back" else "Ad break"
        /** [l] in the order they were first seen, the new ones behind: playing one made it the most played, and the half circle was a station further than its name. */
        fun keepOrder(l: List<DialStop>, places: MutableMap<String, Int>): List<DialStop> { val all = l.distinctBy { it.id }; for (x in all) places.getOrPut(x.id) { places.size }; return all.sortedBy { places[it.id] } }
        /** The two after [at], round to the first again: the ones to go to from here. */
        fun after(count: Int, at: Int): List<Int> = (1..2).map { (at + it) % count.coerceAtLeast(1) }.distinct().filter { it != at && it < count }
    }
}

private val homePlaces = HashMap<String, Int>()

/** Home's stations as they are now; none on an iPod or a watch (LocalHardware). */
@Composable
internal fun rememberHomeStations(snap: PlayerSnap): HomeStations {
    val app = LocalApp.current
    if (LocalHardware.current) return HomeStations(app, snap, emptyList(), emptyList(), emptyList(), null)
    LaunchedEffect(Unit) { SavedStations.load(app); FrequentStations.load(app) }
    val dab = remember(FrequentStations.list, SavedStations.list) { (FrequentStations.list + SavedStations.list).distinctBy { it.id }.take(30) }
    val own = rememberStations(everyMs = 60_000).orEmpty()
    val station = stationOn(app.player.current, snap.breakOn); val dabId = dabOn(station); val view = app.stations.view
    val stops = buildList {
        station?.takeIf { dabId != null && dab.none { it.id == dabId } }?.let { add(DialStop(dabId!!, LiveRadio.stationName(it), DialKind.DAB, LiveRadio.stationOf(it)?.favicon.orEmpty())) }
        dab.mapTo(this) { DialStop(it.id, it.name, DialKind.DAB, it.favicon) }; own.mapTo(this) { DialStop(it.id, it.name, DialKind.OWN) }
        view?.takeIf { v -> own.none { it.id == v.id } }?.let { add(DialStop(it.id, it.name, DialKind.OWN)) }
    }
    return HomeStations(app, snap, dab, own, HomeStations.keepOrder(stops, homePlaces), dabId ?: view?.id)
}

/** One station in a list: its cover, its name, and what it is or plays. A tap plays it; on the one that plays, it stops. */
@Composable
internal fun StationLine(s: DialStop, home: HomeStations, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val sc = LocalScheme.current; val on = home.isOn(s)
    val about = listOf(home.kind(s), if (on) home.line(s) else home.tags(s)).filter { it.isNotEmpty() }.joinToString(" · ")
    Row(modifier.lively().fillMaxWidth().heightIn(min = 48.dp).clickable(onClick = onClick).semantics(mergeDescendants = true) { role = Role.Button; contentDescription = (if (home.plays(s)) "Stop " else "Play ") + s.name + ", " + about }
        .padding(horizontal = 16.dp, vertical = 3.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        DialFace(s, 42.dp, Modifier.clearAndSetSemantics { }, corner = 8.dp)
        Column(Modifier.weight(1f)) {
            KitTxt(s.name, KitStyle.BODY, ipod = 15f, weight = FontWeight.SemiBold, color = if (on) sc.accent else sc.onBg, maxLines = 2)
            KitTxt(about, KitStyle.SMALL, ipod = 13f, color = sc.onBgDim)
        }
    }
}
