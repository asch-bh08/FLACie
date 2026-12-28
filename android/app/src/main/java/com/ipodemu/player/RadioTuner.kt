package com.ipodemu.player

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.snapping.SnapPosition
import androidx.compose.foundation.gestures.snapping.rememberSnapFlingBehavior
import androidx.compose.foundation.interaction.DragInteraction
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.unit.Velocity
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.ipodemu.App
import com.ipodemu.library.LiveRadio
import com.ipodemu.library.Stations
import com.ipodemu.library.Track
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest

// The tuner (4i4, 24 Dec, mockup J), the web's RadioTuner, PlayerTuner and OnAirStrip: the stations on a dial with a needle in the middle, on the Radio page and,
// small, in Now Playing; and the station on air at the top of Home.

internal enum class DialKind(val words: String, val say: String) {
    DAB("DAB radio", "Real stations with presenters, on air now. Change station, but no skipping songs."),
    OWN("Live stations", "Your own library, always playing. Everyone hears the same second."),
    MIX("Mixes", "An endless playlist, only for you. Skip as much as you like."),
}

/** One station on the dial. */
internal data class DialStop(val id: String, val name: String, val kind: DialKind, val logo: String = "")

/** The dial's rules, apart from its drawing (RadioTunerTest). */
internal object Dial {
    /** On a short screen Home's strip stands under the half circle: over it, it pushed the song list and Shuffle beside the name under the player (320 x 640, 25 Dec). */
    fun stripUnder(screenHeight: Int): Boolean = screenHeight < 700

    /** What a station is called on its round face: its first letters, or the number it goes by (Capital FM: CF; Radio 1: R1). The web's RadioTuner.Short. */
    fun short(name: String): String {
        val w = name.split(' ', '-', '_', '.', '/', '(', ')', '&', ',').filter { it.isNotEmpty() && it[0].isLetterOrDigit() }
        return when {
            w.isEmpty() -> "FM"
            w.size == 1 -> w[0].take(2)
            w[1][0].isDigit() -> w[0].take(1) + w[1].takeWhile { it.isDigit() }.take(2)
            else -> w[0].take(1) + w[1].take(1)
        }.uppercase()
    }

    /** The one whose middle is nearest [middle]: (index, start, size) of each shown. */
    fun nearest(shown: List<Triple<Int, Int, Int>>, middle: Int): Int? = shown.minByOrNull { (_, at, w) -> kotlin.math.abs(at + w / 2 - middle) }?.first

    /** How big a stop is drawn: 1 under the needle, .7 from a stop and a half away. */
    fun zoom(off: Float, stop: Float): Float = 1f - .3f * (kotlin.math.abs(off) / (stop * 1.5f)).coerceIn(0f, 1f)

    /** How many of the first stations stand left of the needle when nothing plays (4k7): the dial has stations on both sides from the start. */
    const val LEFT = 6
    /** The place of the [n]th station: the first under the needle (0), then right and left by turns, the rest to the right. The web's LiveRadio.Seat. */
    fun seat(n: Int): Int = if (n > LEFT * 2) n - LEFT else if (n % 2 == 1) (n + 1) / 2 else -(n / 2)
    /** [l] in the order of their places. */
    fun <T> seated(l: List<T>): List<T> = l.withIndex().sortedBy { seat(it.index) }.map { it.value }
    /** Where the first of [n] seated ones stands. */
    fun startOf(n: Int): Int = minOf(LEFT, (n - 1) / 2).coerceAtLeast(0)

    /** Each station keeps the place it first got: a list that comes in later, or a star, never moves the dial under a finger. [places] remembers it. */
    fun keepPlaces(l: List<LiveRadio.Station>, places: MutableMap<String, Int>): List<LiveRadio.Station> {
        val all = l.distinctBy { it.id }; for (x in all) places.getOrPut(x.id) { seat(places.size) }
        return all.sortedBy { places[it.id] }
    }
}

private fun LazyListState.underNeedle(): Int? = layoutInfo.let { i -> Dial.nearest(i.visibleItemsInfo.map { Triple(it.index, it.offset, it.size) }, (i.viewportStartOffset + i.viewportEndOffset) / 2) }

/** A station's round face (a mix's is a square): its logo, or its letters on its own colour. */
@Composable
internal fun DialFace(st: DialStop, side: Dp, modifier: Modifier = Modifier) {
    val hue = radioHue(st.name); val shape = if (st.kind == DialKind.MIX) RoundedCornerShape(side * .22f) else CircleShape
    Box(modifier.size(side).clip(shape).background(Brush.linearGradient(listOf(Color.hsl(hue, .62f, .46f), Color.hsl(hue, .55f, .18f)))), contentAlignment = Alignment.Center) {
        KitTxt(Dial.short(st.name), KitStyle.BODY, ipod = side.value * .3f, color = Color.White, weight = FontWeight.ExtraBold)
        if (st.logo.isNotEmpty()) RemoteArtImage(st.logo, Modifier.size(side), corner = side / 2)
    }
}

/**
 * The dial. A drag or a flick moves it and the station it stops on plays ([onTuned]); a tap on a station does the same. [on] is the one playing: the needle goes to it
 * when it changes elsewhere (Next in the player, the car). [mini]: the one in Now Playing.
 */
@Composable
internal fun RadioTuner(stops: List<DialStop>, on: String?, modifier: Modifier = Modifier, mini: Boolean = false, at: LazyListState = rememberLazyListState(), onTuned: (String) -> Unit) {
    val sc = LocalScheme.current; val face = if (mini) 48.dp else 86.dp; val wide = if (mini) 92.dp else 124.dp
    val drags = at.interactionSource
    var byHand by remember { mutableStateOf(false) }
    val list by rememberUpdatedState(stops); val now by rememberUpdatedState(on); val tuned by rememberUpdatedState(onTuned)
    LaunchedEffect(at) { drags.interactions.collectLatest { if (it is DragInteraction.Start) byHand = true } }
    // still for a moment after a finger moved it: that station plays (between the drag and the flick it stands still for a frame too)
    LaunchedEffect(at) { snapshotFlow { at.isScrollInProgress }.collectLatest { moving ->
        if (moving || !byHand) return@collectLatest
        delay(140); byHand = false
        at.underNeedle()?.let(list::getOrNull)?.let { if (it.id != now) tuned(it.id) }
    } }
    var placed by remember { mutableStateOf(false) }
    LaunchedEffect(on, stops.size) {
        val i = stops.indexOfFirst { it.id == on }; if (i < 0 || byHand) return@LaunchedEffect
        if (placed && Tweaks.motion && kotlin.math.abs(at.firstVisibleItemIndex - i) < 12) at.animateScrollToItem(i) else at.scrollToItem(i)
        placed = true
    }
    BoxWithConstraints(modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).dialGlass()
        .drawWithContent {
            drawContent()
            // the needle: a mark at the top and one at the foot, so nothing of a station lies under it (4k7)
            val x = size.width / 2; val w = 4.dp.toPx(); val foot = (if (mini) 14.dp else 28.dp).toPx(); val top = (if (mini) 6.dp else 12.dp).toPx()
            for ((y, h) in listOf(0f to top, size.height - foot to foot)) {
                drawRect(Brush.radialGradient(listOf(Color(0x66FF5A4D), Color.Transparent), Offset(x, y + h / 2), h.coerceAtLeast(4 * w)), Offset(x - 4 * w, y), Size(8 * w, h))
                drawRoundRect(Color(0xFFFF5A4D), Offset(x - w / 2, y), Size(w, h), CornerRadius(w / 2))
            }
        }) {
        val side = ((maxWidth - wide) / 2).coerceAtLeast(0.dp)
        LazyRow(Modifier.fillMaxWidth().nestedScroll(DialKeepsItsDrag).semantics { contentDescription = "Stations: swipe to change station" }, at, contentPadding = PaddingValues(horizontal = side), flingBehavior = rememberSnapFlingBehavior(at, SnapPosition.Center)) {
            itemsIndexed(stops, key = { _, s -> s.id }) { i, st ->
                fun off(): Float { val l = at.layoutInfo; val v = l.visibleItemsInfo.firstOrNull { it.index == i } ?: return Float.MAX_VALUE; return v.offset + v.size / 2f - (l.viewportStartOffset + l.viewportEndOffset) / 2f }
                Column(Modifier.lively().width(wide).clickable(remember { MutableInteractionSource() }, null) { byHand = false; onTuned(st.id) }
                    .semantics(mergeDescendants = true) { contentDescription = "Play ${st.name}"; role = Role.Button; selected = st.id == on }
                    .padding(top = if (mini) 9.dp else 16.dp, start = 4.dp, end = 4.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(if (mini) 2.dp else 6.dp)) {
                    DialFace(st, face, Modifier.graphicsLayer { val z = Dial.zoom(off(), wide.toPx()); scaleX = z; scaleY = z }.then(if (st.id == on) Modifier.border(if (mini) 2.dp else 3.dp, Color.White, if (st.kind == DialKind.MIX) RoundedCornerShape(face * .22f) else CircleShape) else Modifier))
                    KitTxt(st.name, KitStyle.SMALL, ipod = if (mini) 11.5f else 14f, modifier = Modifier.heightIn(min = if (mini) 30.dp else 36.dp).graphicsLayer { alpha = Dial.zoom(off(), wide.toPx()).let { z -> .55f + (z - .7f) * 1.5f } }
                        .wrapContentHeight(Alignment.Top).padding(horizontal = 5.dp),
                        color = Color.White, weight = FontWeight.Bold, maxLines = 2, align = TextAlign.Center)
                    Box(Modifier.width(2.dp).height(if (mini) 10.dp else 18.dp).background(Color(0x99FFFFFF)))
                }
            }
        }
    }
}

/** The dial's glass: the page's colour comes through it (4k7). */
private fun Modifier.dialGlass() = background(Color(0x8C0B0D0F)).background(Brush.verticalGradient(listOf(Color(0x17FFFFFF), Color(0x08FFFFFF)))).border(1.dp, Color(0x26FFFFFF), RoundedCornerShape(24.dp))

/** ● ON AIR, LIVE or MIX, over a station's name. */
@Composable
internal fun AirWord(word: String, dot: Boolean, modifier: Modifier = Modifier, size: Float = 11f) = Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
    if (dot) Box(Modifier.size(8.dp).clip(CircleShape).background(LiveRed))
    KitTxt(word, KitStyle.SMALL, ipod = size, weight = FontWeight.ExtraBold)
}

/** Play and Stop on the radio: a square for Stop, since a station has no pause to come back to. */
@Composable
internal fun RadioPlay(playing: Boolean, name: String, size: Dp = 48.dp, pause: Boolean = false, onClick: () -> Unit) {
    val sc = LocalScheme.current; val ink = Color(DesignColour.readableOn(sc.accent.toArgb()))
    Box(Modifier.lively().size(size).clip(RoundedCornerShape(14.dp)).background(sc.accent).semantics { contentDescription = (if (!playing) "Play " else if (pause) "Pause " else "Stop ") + name; role = Role.Button }.clickable(onClick = onClick), contentAlignment = Alignment.Center) {
        if (playing && !pause) Box(Modifier.size(size * .34f).clip(RoundedCornerShape(3.dp)).background(ink)) else GlyphIcon(if (playing) Glyph.PAUSE else Glyph.PLAY, Modifier.size(size * .46f), ink)
    }
}


internal fun dabOn(t: Track?): String? = t?.takeIf(LiveRadio::isLive)?.let { LiveRadio.idOf(it.path) ?: LiveRadio.stationOf(it)?.id }
/** The station listened to; over its adverts, with a song of your own in their place, it still is that one (25 Dec: the page forgot it, and Stop and Save went away). */
internal fun stationOn(current: Track?, breakOn: Track?): Track? = current?.takeIf(LiveRadio::isLive) ?: breakOn
/** What stands over the station's name. */
internal fun airWord(playing: Boolean, onBreak: Boolean, ending: Boolean, still: String = "STOPPED"): String =
    if (!playing) still else if (!onBreak) "ON AIR" else if (ending) "MUSIC’S BACK" else "AD BREAK"
private fun songLine(title: String, artist: String) = listOf(title, artist).filter { it.isNotBlank() }.joinToString(" · ")
/** The song on air of the station playing, once it has said one. */
internal fun airLine(app: App): String = app.player.onAir?.takeIf { app.player.onAirPath == app.player.current?.path }?.let { songLine(it.title, it.artist).ifEmpty { it.says.orEmpty() } }.orEmpty()

/** Plays [st] with the rest of [list] after it, so Next and Previous change station (owner, 13 Dec). */
internal fun playDab(app: App, list: List<LiveRadio.Station>, st: LiveRadio.Station) {
    val url = if (com.ipodemu.library.FlacieWebClient(app.prefs).available) app.prefs.flacieWebUrl else ""
    app.player.play(list.map { LiveRadio.asTrack(it, url) }, list.indexOfFirst { it.id == st.id }.coerceAtLeast(0), context = "DAB radio")
}

/** The Radio page's top: three kinds, what the kind is, its dial, and what is on. [dab] null: the lists are still coming. */
@Composable
internal fun RadioTune(dab: List<LiveRadio.Station>?, own: List<Stations.Tile>?, mixes: List<Triple<String, String, String>>, start: String?, snap: PlayerSnap, onHue: (Float) -> Unit = {}, ask: DialKind? = null, onAgain: () -> Unit) {
    val app = LocalApp.current; val sc = LocalScheme.current
    var picked by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf(ask) }
    val dabId = dabOn(stationOn(app.player.current, snap.breakOn)); val ownOn = app.stations.view; val ctx = app.player.contextName
    val mixId = if (snap.track == null || dabId != null || ownOn != null) null else mixes.firstOrNull { it.second == ctx }?.first
    // it opens on the kind that plays, until you pick one yourself
    val kind = picked ?: if (dabId != null) DialKind.DAB else if (ownOn != null) DialKind.OWN else if (mixId != null) DialKind.MIX else DialKind.DAB
    val stops: List<DialStop>? = when (kind) {
        DialKind.DAB -> dab?.map { DialStop(it.id, it.name, kind, it.favicon) }
        DialKind.OWN -> own?.map { DialStop(it.id, it.name, kind) }?.let(Dial::seated)
        DialKind.MIX -> Dial.seated(mixes.map { DialStop(it.first, it.second, kind) })
    }
    val on = when (kind) { DialKind.DAB -> dabId; DialKind.OWN -> ownOn?.id; DialKind.MIX -> mixId }
    fun tune(id: String) { when (kind) {
        DialKind.DAB -> dab?.firstOrNull { it.id == id }?.let { playDab(app, dab, it) }
        DialKind.OWN -> app.stations.join(id)
        DialKind.MIX -> mixes.firstOrNull { it.first == id }?.let { startRadio(app, id, it.second.removeSuffix(" Radio"), playAs = it.second) }
    } }
    // the page wears the colour of the station under the needle
    val hueNow by rememberUpdatedState(onHue)
    if (stops.isNullOrEmpty()) LaunchedEffect(kind) { hueNow(radioHue(kind.words)) }
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        TabChips(DialKind.entries.map { it.words }, kind.words, { w -> picked = DialKind.entries.first { it.words == w } })
        KitTxt(kind.say, KitStyle.SMALL, ipod = 13f, color = sc.onBgDim, maxLines = 4)
        if (stops.isNullOrEmpty()) {
            Box(Modifier.fillMaxWidth().heightIn(min = 170.dp).clip(RoundedCornerShape(24.dp)).dialGlass().padding(20.dp), contentAlignment = Alignment.Center) {
                if (stops == null) BusyLine("Finding stations", sc.onBgDim)
                else Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    KitTxt(if (kind == DialKind.OWN) "No live stations yet. They come from FLACie Web and start once at least 12 songs in your library go together." else "The station list didn't answer.",
                        KitStyle.SMALL, ipod = 14f, color = sc.onBgDim, maxLines = 5, align = TextAlign.Center)
                    if (kind == DialKind.DAB) SmallButton("Try again", onAgain)
                }
            }
            return@Column
        }
        // nothing on: the first one is under the needle, with stations on both sides of it
        val first = if (kind == DialKind.DAB) stops.indexOfFirst { it.id == start }.coerceAtLeast(0) else Dial.startOf(stops.size)
        val at = androidx.compose.runtime.saveable.rememberSaveable(kind, saver = androidx.compose.foundation.lazy.LazyListState.Saver) { androidx.compose.foundation.lazy.LazyListState(stops.indexOfFirst { it.id == on }.takeIf { it >= 0 } ?: first) }   // (never key(...) { remember... }: OddPhoneTest)
        val seen by rememberUpdatedState(stops)
        var rests by remember(kind) { mutableStateOf(stops[first]) }
        LaunchedEffect(at) { snapshotFlow { at.underNeedle() to at.isScrollInProgress }.collectLatest { (i, moving) ->
            val s = i?.let(seen::getOrNull) ?: return@collectLatest
            hueNow(radioHue(s.name)); if (!moving) rests = s
        } }
        androidx.compose.runtime.key(kind) { RadioTuner(stops, on, at = at, onTuned = ::tune) }
        val shown = stops.firstOrNull { it.id == on }; val playing = shown != null && snap.playing
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Column(Modifier.weight(1f)) {
                if (shown == null) { SerifTitle(rests.name, size = 32f, maxLines = 3); KitTxt("Press Play, or turn the dial", KitStyle.SMALL, ipod = 14f, color = sc.onBgDim, maxLines = 2) }
                else {
                    val over = kind == DialKind.DAB && snap.breakOn != null
                    AirWord(when { kind == DialKind.MIX -> "MIX"; kind == DialKind.DAB -> airWord(playing, over, snap.breakEnding); !playing -> "STOPPED"; else -> "LIVE" }, dot = playing && kind != DialKind.MIX && !over)
                    SerifTitle(shown.name, size = 32f, maxLines = 3)
                    val line = when (kind) {
                        DialKind.DAB -> listOf(if (over) snap.track?.let { songLine(it.title, it.artist) }.orEmpty() else airLine(app), dab?.firstOrNull { it.id == on }?.quality.orEmpty()).filter { it.isNotEmpty() }.joinToString(" · ")
                        DialKind.OWN -> ownOn?.song?.let { songLine(it.title, it.artist) }.orEmpty()
                        DialKind.MIX -> snap.track?.let { songLine(it.title, it.artist) }.orEmpty()
                    }
                    if (line.isNotEmpty()) KitTxt(line, KitStyle.SMALL, ipod = 13f, color = sc.onBgDim, maxLines = 3)
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (kind == DialKind.DAB) dab?.firstOrNull { it.id == on }?.let { StationStar(it, sc.onBgDim) }
                RadioPlay(playing, shown?.name ?: rests.name, 60.dp, pause = kind == DialKind.MIX) { if (shown != null) app.player.toggle() else tune(rests.id) }
            }
        }
    }
}

/** The dial in Now Playing while a station is on: the stations of the queue it plays from, or FLACie's own when one of those is on. */
@Composable
internal fun PlayerTuner(snap: PlayerSnap, modifier: Modifier = Modifier) {
    val app = LocalApp.current; val own = app.stations.view
    if (own != null) {
        val all = rememberStations()?.map { DialStop(it.id, it.name, DialKind.OWN) }.orEmpty()
        if (all.size > 1) RadioTuner(all, own.id, modifier, mini = true) { app.stations.join(it) }
        return
    }
    // (your own song over a station's adverts: the needle stays on the station)
    val cur = stationOn(app.player.current, snap.breakOn) ?: return
    val all = remember(snap.rev, snap.count) { app.player.queue.filter(LiveRadio::isLive).distinctBy { it.path }.map { DialStop(it.path, LiveRadio.stationName(it), DialKind.DAB, LiveRadio.stationOf(it)?.favicon ?: it.artKey?.takeIf { k -> k.startsWith("http") }.orEmpty()) } }
    if (all.size > 1) RadioTuner(all, cur.path, modifier, mini = true) { id -> app.player.queue.indexOfFirst { it.path == id }.takeIf { it >= 0 }?.let(app.player::skipTo) }
}

/** The radio at the top of Home: the station on air, else the one you'd go back to. Play or stop it, the next station; a tap on it opens Radio. */
@Composable
internal fun OnAirStrip(nav: PlayerNav, snap: PlayerSnap, modifier: Modifier = Modifier) {
    val app = LocalApp.current; val sc = LocalScheme.current
    LaunchedEffect(Unit) { SavedStations.load(app); FrequentStations.load(app) }
    val dab = remember(FrequentStations.list, SavedStations.list) { (FrequentStations.list + SavedStations.list).distinctBy { it.id }.take(30) }
    val own = rememberStations(everyMs = 60_000).orEmpty()
    var at by remember { mutableStateOf<String?>(null) }
    val station = stationOn(app.player.current, snap.breakOn); val dabId = dabOn(station); val view = app.stations.view; val on = dabId ?: view?.id
    val all = buildList {
        station?.takeIf { dabId != null && dab.none { it.id == dabId } }?.let { add(DialStop(dabId!!, LiveRadio.stationName(it), DialKind.DAB, LiveRadio.stationOf(it)?.favicon.orEmpty())) }
        view?.takeIf { v -> own.none { it.id == v.id } }?.let { add(DialStop(it.id, it.name, DialKind.OWN)) }
        dab.mapTo(this) { DialStop(it.id, it.name, DialKind.DAB, it.favicon) }; own.mapTo(this) { DialStop(it.id, it.name, DialKind.OWN) }
    }
    val st = all.firstOrNull { it.id == (on ?: at) } ?: all.firstOrNull(); val here = st != null && st.id == on; val playing = here && snap.playing
    fun play(s: DialStop) { at = s.id; if (s.kind == DialKind.OWN) app.stations.join(s.id) else dab.firstOrNull { it.id == s.id }?.let { playDab(app, dab, it) } }
    val line = when {
        st == null -> "DAB radio, live stations and mixes"
        st.kind == DialKind.OWN -> (if (here) view?.song?.let { songLine(it.title, it.artist) } else own.firstOrNull { it.id == st.id }?.let { songLine(it.title, it.artist) }).orEmpty().ifEmpty { "Your library, always on" }
        else -> (if (!here) "" else if (snap.breakOn != null) snap.track?.let { songLine(it.title, it.artist) }.orEmpty() else airLine(app)).ifEmpty { dab.firstOrNull { it.id == st.id }?.let { d -> listOf(d.tags.firstOrNull()?.replaceFirstChar(Char::uppercase).orEmpty(), d.quality).filter { it.isNotEmpty() }.joinToString(" · ") }.orEmpty().ifEmpty { "DAB radio" } }
    }
    Row(modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(KitTokens.glassFill).border(1.dp, KitTokens.glassRim, RoundedCornerShape(18.dp)).padding(start = 10.dp, end = 8.dp, top = 8.dp, bottom = 8.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(Modifier.lively().weight(1f).semantics(mergeDescendants = true) { contentDescription = "Radio. ${st?.name ?: "Pick a station"}. $line"; role = Role.Button }.clickable { nav.push(Screen.Radio) },
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            if (st != null) DialFace(st, 46.dp) else Box(Modifier.size(46.dp).clip(CircleShape).background(KitTokens.glassFill), contentAlignment = Alignment.Center) { GlyphIcon(Glyph.RADIO, Modifier.size(22.dp), sc.onBg) }
            Column(Modifier.weight(1f)) {
                AirWord(if (st == null) "RADIO" else if (st.kind == DialKind.OWN) (if (playing) "LIVE" else "LIVE STATION") else airWord(playing, snap.breakOn != null, snap.breakEnding, still = "DAB RADIO"), dot = playing && (st?.kind != DialKind.DAB || snap.breakOn == null), size = 11f)
                KitTxt(st?.name ?: "Pick a station", KitStyle.BODY, ipod = 15f, weight = FontWeight.Bold)
                KitTxt(line, KitStyle.SMALL, ipod = 13f, color = sc.onBgDim)
            }
        }
        if (st != null) {
            // on the air the next one plays; else it is only shown, and Play starts it
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                if (all.size > 1) IconAction(Glyph.NEXT, "Next station", { val n = all[(all.indexOfFirst { it.id == st.id } + 1) % all.size]; if (on != null) play(n) else at = n.id }, size = 44.dp, iconScale = .5f)
                RadioPlay(playing, st.name, 46.dp) { if (here) app.player.toggle() else play(st) }
            }
        }
    }
}

/** A drag past the last station stays on the dial: what was left of it went to the player, which turned to its next page (Visualisers, 25 Dec). Up and down go through. */
private object DialKeepsItsDrag : NestedScrollConnection {
    override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource) = Offset(available.x, 0f)
    override suspend fun onPostFling(consumed: Velocity, available: Velocity) = Velocity(available.x, 0f)
}
