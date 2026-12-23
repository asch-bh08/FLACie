package com.ipodemu.player

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.ipodemu.library.Handover
import com.ipodemu.library.JellyfinConnect
import com.ipodemu.library.WhereYouWere
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** One device as the page shows it: this phone, one that is on ([session]) or one that is off with where it left off ([away]). */
internal class ShownDevice(
    val id: String, val name: String, val kind: String, val self: Boolean, val state: String, val title: String?, val artist: String, val context: String?, val artKey: String?,
    val at: Long, val of: Long, val session: JellyfinConnect.Session? = null, val away: WhereYouWere.Moment? = null, val seen: Long = 0,
) {
    val playing get() = state == "Playing"
    fun said(now: Long) = if (away != null) "Off, seen ${WhereYouWere.ago(seen, now)}" else state
}

/** Which device is on top until one is picked (the web's DevicesTop): this one while it plays, else one that plays, else one with a song, this one first. */
object DevicesOrder {
    fun <T> top(all: List<T>, self: (T) -> Boolean, playing: (T) -> Boolean, song: (T) -> Boolean): T =
        all.minBy { d -> (if (playing(d)) 0 else if (song(d)) 2 else 4) + (if (self(d)) 0 else 1) }
}

/**
 * Devices in the look of Home (pick "devices" A, 23 Dec, 4e2; the web's Devices.razor): one device on top with its cover behind it and everything it can do under
 * its song (Play here, Send, Now Playing, its remote), all of them in a quiet list where a tap puts one on top, then where you were on each, one list, newest first.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun DevicesScreen() {
    val app = LocalApp.current
    val ui = app.ui
    val c = app.connect
    val scope = rememberCoroutineScope()
    BackHandler { ui.devicesOpen = false }
    var where by remember { mutableStateOf<List<WhereYouWere.Device>>(emptyList()) }
    var whereFailed by remember { mutableStateOf(false) }
    var filter by remember { mutableStateOf<String?>(null) }
    var whole by remember { mutableStateOf(false) }
    var picked by remember { mutableStateOf<String?>(null) }
    var status by remember { mutableStateOf<String?>(null) }
    var now by remember { mutableStateOf(System.currentTimeMillis()) }
    val web = remember { com.ipodemu.library.FlacieWebClient(app.prefs) }
    // refresh while open: other devices' positions move, and new moments are kept
    SeenEffect(Unit) { while (true) { c.loadSessions(); delay(4_000) } }
    // the times on the cards move every second, as the bar's does (they stood up to 4 s behind it: 3k1, 22 Dec)
    SeenEffect(Unit) { while (true) { now = System.currentTimeMillis(); delay(1_000) } }
    SeenEffect(Unit) {
        while (true) {
            if (web.available) try { where = withContext(Dispatchers.IO) { web.where() }; whereFailed = false } catch (_: Exception) { whereFailed = true }
            delay(10_000)
        }
    }
    val here = app.player.current
    val others = c.sessions.filter { !it.isSelf }.sortedWith(compareBy({ !(it.itemId != null && !it.paused) }, { it.itemId == null }, { it.device }))
    val on = others.mapNotNull { it.deviceId }.toSet()
    val all = buildList {
        add(ShownDevice("self", android.os.Build.MODEL, "Phone", true, if (here == null) "Idle" else if (app.player.wantsToPlay) "Playing" else "Paused", here?.title, here?.artist ?: "",
            app.player.contextName, here?.artKey, app.player.positionMs, here?.durationMs ?: 0))
        for (s in others) { val song = s.itemId != null
            add(ShownDevice(s.deviceId ?: s.id, s.device, WhereYouWere.kind(s.device), false, if (!song) "Idle" else if (s.paused) "Paused" else "Playing", s.title.takeIf { song }, s.artist, null,
                s.artKey.takeIf { song }, s.estimatedMs(now), s.durationMs, session = s)) }
        for (d in where) if (d.deviceId !in on && d.deviceId != app.prefs.deviceId && !d.deviceId.startsWith("web:")) d.moments.firstOrNull()?.let { m ->
            add(ShownDevice(d.deviceId, d.device, d.kind, false, "Off", m.title, m.artist, m.context, artOf(app, m), m.positionMs, m.durationMs, away = m, seen = d.lastSeen)) }
    }
    val top = all.firstOrNull { it.id == picked } ?: DevicesOrder.top(all, { it.self }, { it.playing }, { it.title != null })

    fun carryOn(m: WhereYouWere.Moment) {
        status = "Finding the songs…"
        scope.launch {
            val from = where.firstOrNull { d -> d.moments.any { it.id == m.id } }
            val at = try { c.carryOn(withContext(Dispatchers.IO) { web.whereOne(m.id) }, from?.deviceId, from?.moments?.maxByOrNull { it.at }?.id == m.id) } catch (_: Exception) { null }
            status = if (at != null) "Carrying on: ${m.title}, ${WhereYouWere.where(at, m.context)}." else "“${m.title}” isn't in this library, so it can't play here."
        }
    }

    // a Standard page of the frame (the shared top bar, the tab bar, the mini player); its own header only in the iPod theme's overlay
    val frameNav = LocalPlayerNav.current
    val scroll = rememberScrollState()
    val wide = LocalConfiguration.current.screenWidthDp >= 600
    CoverColouredIf(frameNav != null && LocalStyle.current.modern, top.artKey) {
    val sc = LocalScheme.current
    val dim = sc.onBg.copy(alpha = .72f)
    FramePage(frameNav, "Your devices", behind = if (frameNav == null) null else ({ PageCover(top.artKey, sc.accent) { scroll.value } })) {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        Column(
            Modifier.widthIn(max = 1000.dp).fillMaxSize().verticalScroll(scroll).padding(horizontal = 16.dp).padding(top = 8.dp, bottom = DjSpot.CLEAR_DP.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (frameNav == null) Row(verticalAlignment = Alignment.CenterVertically) {
                IconAction(Glyph.BACK, "Back", { ui.devicesOpen = false }, tint = Color.White)
                Title("Your devices", Modifier.padding(start = 4.dp), color = Color.White)
            }
            val words: @Composable (Modifier) -> Unit = { m -> TopWords(top, m, wide, now, dim, all.any { !it.self && it.title != null }) {
                val s = top.session
                FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp, if (wide) Alignment.Start else Alignment.CenterHorizontally), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    top.away?.let { m -> GlossPill("Carry on here", { carryOn(m) }, icon = Glyph.PLAY, primary = true) }
                    if (s != null && top.title != null) GlossPill("Play here", { c.takeOver(s) }, icon = Glyph.PLAY, primary = true)
                    if (s != null && here != null && s.controllable) GlossPill("Send this phone’s song", { c.sendTo(s) }, icon = Glyph.DEVICES)
                    // its Now Playing: the same player as this phone's, driving that device (owner, 26 Nov)
                    if (s != null && top.title != null && s.controllable) GlossPill("Now Playing", { ui.remoteId = s.id; ui.remoteOpen = true; ui.devicesOpen = false }, icon = Glyph.NOTE)
                }
                if (s != null && top.title != null && s.controllable) Row(Modifier.semantics { contentDescription = "Remote for ${top.name}" }, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    IconButton(Glyph.PREV, "Previous", { c.command(s, "PreviousTrack") })
                    IconButton(if (s.paused) Glyph.PLAY else Glyph.PAUSE, if (s.paused) "Play" else "Pause", { c.command(s, "PlayPause") })
                    IconButton(Glyph.NEXT, "Next", { c.command(s, "NextTrack") })
                }
            } }
            if (wide) Row(Modifier.fillMaxWidth().padding(vertical = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(32.dp)) { DeviceArt(top, 260.dp); words(Modifier.weight(1f)) }
            else Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp)) { DeviceArt(top, 210.dp); words(Modifier.fillMaxWidth()) }
            status?.let { Small(it, color = sc.accent, maxLines = 3) }

            SectionTitle("Your devices")
            if (!c.available) Small("Sign in with Jellyfin to see your other devices here and move the music between them.", color = dim, maxLines = 4)
            else if (!c.connected) Small("Connecting…", color = dim)
            else if (all.size == 1) Small("Only this phone so far. Open FLACie on a computer, a tablet or another phone with this account, and it shows up here.", color = dim, maxLines = 4)
            Grid(all, wide) { d ->
                PageRow(d.name + if (d.self) " (this one)" else "", d.said(now) + (d.title?.let { " · $it" } ?: ""), null, dim, lit = d === top, dot = d.state,
                    said = null, art = { DeviceArt(d, 52.dp) }) { picked = d.id }
            }

            SectionTitle("Where you were")
            when {
                !web.available -> Small("Add your FLACie Web address in Settings to keep where each device was.", color = dim, maxLines = 3)
                where.isEmpty() -> Small(if (whereFailed) "Can't reach FLACie Web just now." else "Nothing yet. As you play music on any device signed in to this account, FLACie keeps where you were for a day.", color = dim, maxLines = 4)
                else -> {
                    if (where.size > 1) Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        DesignChip("All", filter == null, { filter = null; whole = false })
                        for (d in where) DesignChip(named(app, d), filter == d.deviceId, { filter = d.deviceId; whole = false })
                    }
                    val moments = where.filter { filter == null || it.deviceId == filter }.flatMap { d -> d.moments.map { d to it } }.sortedByDescending { it.second.at }
                    Grid(if (whole) moments else moments.take(6), wide) { (d, m) ->
                        // the newest one of a device that still plays that song: where it is now, as that is where Carry on starts (22 Dec, 3k1)
                        val live = Handover.stillPlaying(c.sessions, d.deviceId)?.takeIf { it.itemId == m.itemId && d.moments.maxByOrNull { x -> x.at }?.id == m.id }?.let { Handover.carryOnAt(m.positionMs, m.itemId, true, it, now) }
                        PageRow(m.title, named(app, d) + ", " + WhereYouWere.where(live ?: m.positionMs, m.context), if (live != null) "Now" else WhereYouWere.ago(m.at, now), dim,
                            said = "Carry on from ${m.title}, ${named(app, d)}, ${WhereYouWere.ago(m.at, now)}", art = { ArtImage(artOf(app, m), Modifier.size(52.dp), thumb = true, corner = 8.dp) }) { carryOn(m) }
                    }
                    if (moments.size > 6) Box(Modifier.fillMaxWidth().heightIn(min = 48.dp).clip(RoundedCornerShape(14.dp)).clickable { whole = !whole }, contentAlignment = Alignment.Center) { Small(if (whole) "Show fewer" else "The whole last day", color = dim) }
                }
            }

            // Jam and Car mode live here (3r8)
            SectionTitle("Listen together")
            Row(Modifier.widthIn(max = 640.dp).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                TogetherBox(Glyph.JAM, if (app.jam.inJam) "In a Jam" else "Jam", "Everyone hears the same song", dim, Modifier.weight(1f)) { ui.devicesOpen = false; ui.jamOpen = true }
                TogetherBox(Glyph.CAR, "Car mode", "Big buttons for the road", dim, Modifier.weight(1f)) { ui.devicesOpen = false; ui.carOpen = true }
            }
            Box(Modifier.height(24.dp))
        }
    }
    }
    }
}

/** This phone's own past, named so it is clear which one it is. */
private fun named(app: com.ipodemu.App, d: WhereYouWere.Device) = if (d.deviceId == app.prefs.deviceId) d.device + " (this one)" else d.device

/** The picture for a moment: the song in this phone's library has the key this phone knows; a browser's key is the server's own. */
private fun artOf(app: com.ipodemu.App, m: WhereYouWere.Moment): String? =
    m.itemId?.let { app.library.jellyfinTrack(it)?.artKey ?: "jf$it" } ?: m.artKey

@Composable
private fun SectionTitle(text: String) = Section(text, Modifier.padding(top = 20.dp), color = Color.White)

/** A device's song's cover, or its own icon in a quiet box when nothing plays there. */
@Composable
private fun DeviceArt(d: ShownDevice, size: Dp) {
    val r = if (size > 100.dp) 14.dp else 8.dp
    if (d.title != null) ArtImage(d.artKey, (if (size > 100.dp) Modifier.size(size).coverShadow(14.dp, 14.dp) else Modifier.size(size)), thumb = size < 100.dp, full = size > 100.dp, corner = r)
    else Box(Modifier.size(size).clip(RoundedCornerShape(r)).background(Color(0x14FFFFFF)).border(1.dp, Color(0x24FFFFFF), RoundedCornerShape(r)), contentAlignment = Alignment.Center) {
        GlyphIcon(if (d.kind == "Browser" || d.kind == "Computer") Glyph.IPOD else Glyph.DEVICES, Modifier.size(size * .34f), LocalScheme.current.onBgDim)
    }
}

@Composable
private fun Dot(state: String, dim: Color) = Box(Modifier.size(8.dp).clip(CircleShape).then(if (state == "Off") Modifier.border(1.5.dp, dim, CircleShape)
    else Modifier.background(when (state) { "Playing" -> Color(0xFF5FD38A); "Paused" -> Color(0xFFFFC247); else -> dim.copy(alpha = .5f) })))

/** The device on top: which one, its song, how far, then [actions]. */
@Composable
private fun TopWords(d: ShownDevice, modifier: Modifier, wide: Boolean, now: Long, dim: Color, songElsewhere: Boolean, actions: @Composable () -> Unit) {
    val align = if (wide) TextAlign.Start else TextAlign.Center
    Column(modifier.widthIn(max = 560.dp), horizontalAlignment = if (wide) Alignment.Start else Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        @OptIn(ExperimentalLayoutApi::class)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Body(d.name, weight = FontWeight.Bold, color = Color.White, maxLines = 2, align = align)
            Row(Modifier.align(Alignment.CenterVertically), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) { Dot(d.state, dim); Small(d.said(now), color = dim) }
        }
        SerifTitle(d.title ?: "Nothing playing", size = if (wide) 48f else 36f, color = Color.White, maxLines = 3, align = align)
        val under = if (d.title != null) listOfNotNull(d.artist.takeIf { it.isNotBlank() }, d.context?.takeIf { it.isNotBlank() }).joinToString(" · ")
            else if (!d.self) "It is on, and ready for a song." else if (songElsewhere) "Play here on another device brings its song over, at the same second." else "Whatever you play here shows up on your other devices."
        if (under.isNotEmpty()) Small(under, color = dim, maxLines = 3, align = align)
        if (d.title != null) {
            if (d.of > 0) Box(Modifier.padding(top = 4.dp).fillMaxWidth().widthIn(max = 420.dp).height(4.dp).clip(RoundedCornerShape(2.dp)).background(Color(0x33FFFFFF))) {
                Box(Modifier.fillMaxWidth((d.at.toFloat() / d.of).coerceIn(0f, 1f)).height(4.dp).background(LocalScheme.current.accent))
            }
            Small((if (d.away != null) "Left at " else "") + WhereYouWere.clock(d.at) + if (d.of > 0) " of ${WhereYouWere.clock(d.of)}" else "", color = dim)
        }
        actions()
    }
}

/** One under the other on a phone, two beside each other where there is room. */
@Composable
private fun <T> Grid(items: List<T>, wide: Boolean, row: @Composable (T) -> Unit) = Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
    if (!wide) items.forEach { row(it) }
    else items.chunked(2).forEach { two -> Row(horizontalArrangement = Arrangement.spacedBy(20.dp)) { two.forEach { Box(Modifier.weight(1f)) { row(it) } }; if (two.size == 1) Box(Modifier.weight(1f)) } }
}

/** A row with nothing round it: the cover, two lines, and when it was at the end. The whole row is the button. */
@Composable
private fun PageRow(title: String, sub: String, end: String?, dim: Color, lit: Boolean = false, dot: String? = null, said: String?, art: @Composable () -> Unit, onClick: () -> Unit) {
    val shape = RoundedCornerShape(14.dp)
    Row(Modifier.fillMaxWidth().heightIn(min = 64.dp).clip(shape).background(if (lit) Color(0x1AFFFFFF) else Color.Transparent).focusRing(shape)
        .semantics(mergeDescendants = true) { role = Role.Button; if (dot != null) selected = lit; if (said != null) contentDescription = said }.clickable(onClick = onClick).padding(6.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        art()
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Body(title, weight = FontWeight.SemiBold, color = Color.White, maxLines = 2)
            Row(horizontalArrangement = Arrangement.spacedBy(7.dp), verticalAlignment = Alignment.CenterVertically) { if (dot != null) Dot(dot, dim); Small(sub, color = dim, maxLines = 2) }
        }
        if (end != null) Small(end, color = dim)
    }
}

@Composable
private fun TogetherBox(glyph: Glyph, title: String, what: String, dim: Color, modifier: Modifier, onClick: () -> Unit) =
    Column(modifier.clip(RoundedCornerShape(16.dp)).background(Color(0x0DFFFFFF)).semantics(mergeDescendants = true) { role = Role.Button }.clickable(onClick = onClick).padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        GlyphIcon(glyph, Modifier.padding(bottom = 6.dp).size(26.dp), LocalScheme.current.accent)
        Body(title, weight = FontWeight.SemiBold, color = Color.White)
        Small(what, color = dim, maxLines = 3)
    }
