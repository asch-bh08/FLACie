package com.ipodemu.player

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.spring
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.ipodemu.library.FlacieWebClient
import com.ipodemu.library.Stations
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext

// FLACie's own live stations on the phone (owner, 16 Dec, 1v1 and 1w2; their pick "…"): the web's StationFace, StationTile, StationStrip and StationAskCard

/** The ten pairs of colours a station can have, the web's. */
private val stationColours = listOf(0xFFB3303F to 0xFFF08A4B, 0xFF1F5D8C to 0xFF63C7D6, 0xFF5B3A9E to 0xFFE07AC0, 0xFF96570F to 0xFFF2BD4D, 0xFF1D6B52 to 0xFF8FD19A,
    0xFF7D2C4A to 0xFFE8693C, 0xFF2B3F8F to 0xFF8FA4FF, 0xFF8A2F7D to 0xFFFF9FB0, 0xFF37515A to 0xFFB9D3CF, 0xFF6D3B1F to 0xFFE6B07A).map { Color(it.first) to Color(it.second) }

/** A station's own picture: two colours and a shape of its own, its name big at the foot. */
@Composable
internal fun StationFace(look: Int, name: String, modifier: Modifier = Modifier) {
    val (a, b) = stationColours[Math.floorMod(look, 10)]
    Box(modifier.aspectRatio(1f).clip(RoundedCornerShape(18.dp)).background(a)) {
        Canvas(Modifier.fillMaxSize()) {
            val u = size.width / 100f
            when (Math.floorMod(look, 5)) {
                0 -> drawCircle(b, 30 * u, Offset(74 * u, 26 * u))
                1 -> drawPath(Path().apply { moveTo(-5 * u, 70 * u); quadraticTo(25 * u, 30 * u, 50 * u, 55 * u); quadraticTo(75 * u, 80 * u, 105 * u, 35 * u); lineTo(105 * u, -5 * u); lineTo(-5 * u, -5 * u); close() }, b)
                2 -> drawPath(Path().apply { moveTo(0f, 0f); lineTo(100 * u, 0f); lineTo(0f, 78 * u); close() }, b)
                3 -> for (i in 0..3) { val up = i % 3 * 11; drawRoundRect(b, Offset((8 + i * 22) * u, (30 - up) * u), Size(15 * u, (28 + up) * u), CornerRadius(4 * u)) }
                else -> for (r in listOf(14, 30, 46)) drawCircle(b, r * u, Offset(50 * u, 20 * u), style = Stroke(7 * u))
            }
            drawRect(a.copy(alpha = .86f), Offset(0f, 55 * u), Size(size.width, 45 * u + 1))
        }
        SerifTitle(name, Modifier.align(Alignment.BottomStart).padding(start = 13.dp, end = 11.dp, bottom = 11.dp), size = 25f, color = Color.White, maxLines = 3)
    }
}

@Composable
private fun LiveBadge(text: String, dot: Boolean, modifier: Modifier) = Row(modifier.clip(RoundedCornerShape(8.dp)).background(Color(0xA6000000)).padding(horizontal = 9.dp, vertical = 5.dp),
    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
    if (dot) Box(Modifier.size(8.dp).clip(CircleShape).background(LiveRed))
    KitTxt(text, KitStyle.SMALL, ipod = 12f, color = Color.White, weight = FontWeight.Bold)
}

/** One live station: what is on now and who is listening; a tap joins everyone at the same second and opens Now Playing. */
@Composable
internal fun StationTile(st: Stations.Tile, nav: PlayerNav, modifier: Modifier = Modifier, privately: Boolean = false) {
    val app = LocalApp.current; val sc = LocalScheme.current
    val here = app.stations.view?.id == st.id
    val src = remember { MutableInteractionSource() }
    Column(modifier.lively().semantics(mergeDescendants = true) {
        contentDescription = "${st.name}. ${if (here) "You are on it" else "Join"}. On now: ${st.title} by ${st.artist}"; role = Role.Button
    }.clickable(src, null) { if (!here) app.stations.join(st.id, privately); nav.nowPlaying = true }, verticalArrangement = Arrangement.spacedBy(9.dp)) {
        Box {
            StationFace(st.look, st.name)
            if (here) LiveBadge("You're on", true, Modifier.padding(10.dp)) else if (st.listening > 0) LiveBadge("${st.listening} listening", false, Modifier.padding(10.dp))
        }
        Column {
            KitTxt(st.title, KitStyle.BODY, ipod = 14f, weight = FontWeight.SemiBold, maxLines = 2)
            KitTxt(st.artist, KitStyle.SMALL, ipod = 13f, color = sc.onBgDim, maxLines = 2)
        }
    }
}

/** The stations, asked for now and again while a page shows them (what is on, and who listens, moves on). Null = not answered yet. */
@Composable
internal fun rememberStations(everyMs: Long = 20_000): List<Stations.Tile>? {
    val app = LocalApp.current
    var list by remember { mutableStateOf(lastStations) }
    SeenEffect(Unit) {
        val web = FlacieWebClient(app.prefs)
        if (!web.available) { list = emptyList(); return@SeenEffect }
        while (true) {
            val got = try { withContext(Dispatchers.IO) { web.stations() } } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) { null }
            if (got != null) { list = got; lastStations = got } else if (list == null) list = emptyList()
            delay(if (got == null) minOf(8_000, everyMs) else everyMs)
        }
    }
    return list
}
private var lastStations: List<Stations.Tile>? = null

/** Radio's row of them: the ones people are on first. */
@Composable
internal fun StationRow(list: List<Stations.Tile>, nav: PlayerNav) = LazyRow(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
    items(list.sortedByDescending { it.listening }.take(12), key = { it.id }) { StationTile(it, nav, Modifier.width(146.dp)) }
}

/** Every live station, shelf by shelf, as big tiles. */
@Composable
fun StationsScreen(nav: PlayerNav) {
    val sc = LocalScheme.current
    val all = rememberStations()
    var privately by rememberSaveable { mutableStateOf(false) }
    FramePage(nav, "Live stations") {
        LazyVerticalGrid(GridCells.Adaptive(128.dp), Modifier.fillMaxSize(), contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 140.dp),
            horizontalArrangement = Arrangement.spacedBy(14.dp), verticalArrangement = Arrangement.spacedBy(18.dp)) {
            item("intro", span = { GridItemSpan(maxLineSpan) }) {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    KitTxt("Your library, always on. Everyone on a station hears the same second of the same song.", KitStyle.SMALL, ipod = 14f, color = sc.onBgDim, maxLines = 4)
                    Row(Modifier.lively().fillMaxWidth().semantics(mergeDescendants = true) { role = Role.Switch; contentDescription = "Join privately, ${if (privately) "on" else "off"}" }.clickable { privately = !privately }
                        .padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Column(Modifier.weight(1f)) {
                            KitTxt("Join privately", KitStyle.BODY, ipod = 15f, weight = FontWeight.Bold)
                            KitTxt("Your own copy of the station: nobody sees you, and your skips only move yours", KitStyle.SMALL, ipod = 13f, color = sc.onBgDim, maxLines = 3)
                        }
                        Switch(privately)
                    }
                }
            }
            if (all == null) item("busy", span = { GridItemSpan(maxLineSpan) }) { ShapeTiles("Tuning in") }
            else if (all.isEmpty()) item("none", span = { GridItemSpan(maxLineSpan) }) {
                KitTxt("No stations yet. They come from FLACie Web and need at least 12 songs that go together.", KitStyle.SMALL, ipod = 14f, color = sc.onBgDim, maxLines = 4) }
            else for ((shelf, its) in all.groupBy { it.shelf }) {
                item("h-$shelf", span = { GridItemSpan(maxLineSpan) }) { KitTxt(shelf, KitStyle.SECTION, ipod = 20f, weight = FontWeight.Bold, maxLines = 2, modifier = Modifier.padding(top = 8.dp)) }
                items(its, key = { it.id }) { StationTile(it, nav, Modifier.fillMaxWidth(), privately) }
            }
        }
    }
}

/** On Now Playing, over the song's name: LIVE and the station. */
@Composable
internal fun StationLine(name: String, size: Float = KitTokens.TYPE_META) = Row(Modifier.semantics(mergeDescendants = true) { contentDescription = "Live station, $name" }, verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(7.dp)) {
    Box(Modifier.size(9.dp).clip(CircleShape).background(LiveRed))
    KitTxt("LIVE · $name", KitStyle.SMALL, ipod = size, color = LiveRed, weight = FontWeight.Bold, maxLines = 2)
}

/** Under the song's name: who is listening, private or with everyone; while a request of mine waits, who it waits for and when I may go ahead. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun StationStrip(ink: Color) {
    val st = LocalApp.current.stations
    val v = st.view ?: return
    FlowRow(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(Modifier.align(Alignment.CenterVertically), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
            GlyphIcon(if (v.alone) Glyph.SHIELD else Glyph.JAM, Modifier.size(18.dp), ink)
            KitTxt(Stations.who(v, st.paused, st.lost), KitStyle.SMALL, ipod = 14f, color = ink, maxLines = 3)
        }
        val a = v.ask?.takeIf { it.mine }
        // invite someone to this station (2c6): only the one everyone shares can be joined
        // (the two beside each other: on a small phone each had a row of its own, and the cover over them was as small as a stamp, 4t1)
        val small = androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp < 360
        if (!v.alone || a == null) FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (!v.alone) InviteButton("station", v.id, v.name)
            if (a == null) SmallButton(if (v.alone) "Join everyone" else "Go private", { st.setPrivate(!v.alone) }, padX = if (small) 10.dp else KitTokens.chipPadX)
        }
        if (a != null) {
            KitTxt((if (a.waiting.isNotEmpty()) "Waiting for " + Stations.names(a.waiting) else "Asked") + " · ${a.yes} of ${a.needed}", KitStyle.SMALL, ipod = 14f, color = ink, weight = FontWeight.SemiBold, maxLines = 3,
                modifier = Modifier.align(Alignment.CenterVertically).semantics { liveRegion = LiveRegionMode.Polite })
            val left = st.overrideIn
            if (left >= 0) { val what = if (a.kind == "skip") "Skip anyway" else "Do it anyway"; SmallButton(if (left > 0) "$what in $left s" else what, { st.goAhead() }, selected = left == 0, enabled = left == 0) }
        }
    }
}

/** Someone else on my station asks to skip or change something: on top of whatever page I am on, with two answers. */
@Composable
internal fun StationAskCard(modifier: Modifier = Modifier) {
    val st = LocalApp.current.stations
    val v = st.view; val a = v?.ask?.takeIf { !it.mine && it.id != st.answered && !st.paused }
    // what it said stays on it while it slides away
    var last by remember { mutableStateOf<Pair<String, Stations.Ask>?>(null) }
    if (v != null && a != null && last?.second !== a) last = v.name to a
    AnimatedVisibility(a != null, modifier.widthIn(max = 460.dp), enter = slideInVertically(spring(dampingRatio = .7f, stiffness = 300f)) { -it * 2 } + fadeIn(), exit = slideOutVertically { -it * 2 } + fadeOut()) {
        val (name, ask) = last ?: return@AnimatedVisibility
        val skip = ask.kind == "skip"
        Column(Modifier.padding(12.dp).clip(RoundedCornerShape(18.dp)).background(Color(0xF714272B)).padding(16.dp).semantics { liveRegion = LiveRegionMode.Assertive }, verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                KitTxt(if (skip) "${ask.by} wants to skip this song" else "${ask.by} asks: ${ask.what}", KitStyle.BODY, ipod = 16f, color = Color.White, weight = FontWeight.Bold, maxLines = 4)
                KitTxt("$name · ${ask.yes} of ${ask.needed} said yes", KitStyle.SMALL, ipod = 13f, color = Color.White.copy(alpha = .75f), maxLines = 3)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                for ((yes, word) in listOf(true to if (skip) "Skip it" else "Yes", false to if (skip) "Keep it" else "No"))
                    Box(Modifier.weight(1f).lively().clip(RoundedCornerShape(KitTokens.rButtonSmall)).background(if (yes) LocalScheme.current.accent else Color.White.copy(alpha = .14f))
                        .semantics(mergeDescendants = true) { role = Role.Button }.clickable { st.answer(yes) }.padding(vertical = 13.dp), contentAlignment = Alignment.Center) {
                        KitTxt(word, KitStyle.BODY, ipod = 15f, color = if (yes) Color(DesignColour.readableOn(LocalScheme.current.accent.toArgb())) else Color.White, weight = FontWeight.Bold)
                    }
            }
        }
    }
}
