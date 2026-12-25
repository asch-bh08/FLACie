package com.ipodemu.player

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.selection.selectable
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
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
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.ipodemu.library.WhereYouWere
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Devices, one big device like Home (4d0, 23 Dec): the same page as the web's (Devices.razor, devices.css). The device that plays stands on top with its
 * cover soft behind it and everything it can do; under it all the account's devices as a quiet list, where a tap puts one on top; then the last day of all
 * of them from FLACie Web as one list to carry on from, and Jam and Car mode as two boxes.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun DevicesScreen() {
    val app = LocalApp.current
    val ui = app.ui
    val c = app.connect
    val sc = LocalScheme.current
    val scope = rememberCoroutineScope()
    BackHandler { ui.devicesOpen = false }
    var where by remember { mutableStateOf<List<WhereYouWere.Device>>(emptyList()) }
    var whereFailed by remember { mutableStateOf(false) }
    var whereAnswered by remember { mutableStateOf(false) }
    var filter by remember { mutableStateOf<String?>(null) }
    var picked by remember { mutableStateOf<String?>(null) }
    var wholeDay by remember { mutableStateOf(false) }
    val scroll = rememberScrollState()
    var now by remember { mutableStateOf(System.currentTimeMillis()) }
    val web = remember { com.ipodemu.library.FlacieWebClient(app.prefs) }
    // refresh while open: other devices' positions move, and new moments are kept
    SeenEffect(Unit) { while (true) { c.loadSessions(); delay(4_000) } }
    // the times on the cards move every second, as the bar's does (they stood up to 4 s behind it: 3k1, 22 Dec)
    SeenEffect(Unit) { while (true) { now = System.currentTimeMillis(); delay(1_000) } }
    SeenEffect(Unit) {
        while (true) {
            if (web.available) try { where = withContext(Dispatchers.IO) { web.where() }; whereFailed = false; whereAnswered = true; filter = DevicesOrder.keptFilter(filter, where.map { it.deviceId }) } catch (_: Exception) { whereFailed = true }
            delay(10_000)
        }
    }
    val dim = Color(0x99FFFFFF)
    val here = app.player.current
    val others = c.sessions.filter { !it.isSelf }.sortedWith(compareBy({ !(it.itemId != null && !it.paused) }, { it.itemId == null }, { it.device }))
    val liveIds = others.mapNotNull { it.deviceId }.toSet()
    val away = where.filter { it.moments.isNotEmpty() && it.deviceId !in liveIds && it.deviceId != app.prefs.deviceId && !it.deviceId.startsWith("web:") }
    // this phone first, then the ones that are on (the playing ones before the others), then the ones that are off
    val all = buildList {
        add(ShownDevice("self", "This phone", "Phone", if (here == null) DeviceState.IDLE else if (app.player.wantsToPlay) DeviceState.PLAYING else DeviceState.PAUSED,
            here?.title, listOfNotNull(here?.artist, app.player.contextName).joinToString(" · "), here?.artKey, if (here != null) app.player.positionMs else 0L, here?.durationMs ?: 0L))
        if (c.available) {
            for (s in others) add(ShownDevice("on:" + (s.deviceId ?: s.id), s.device, WhereYouWere.kind(s.device), if (s.itemId == null) DeviceState.IDLE else if (s.paused) DeviceState.PAUSED else DeviceState.PLAYING,
                s.title.takeIf { s.itemId != null }, s.artist, s.artKey.takeIf { s.itemId != null }, s.estimatedMs(now), s.durationMs, session = s))
            for (d in away) { val last = d.moments.first(); add(ShownDevice("on:" + d.deviceId, d.device, d.kind, DeviceState.OFF, last.title, last.artist, artOf(app, last), last.positionMs, 0L, away = d)) }
        }
    }
    val top = all.firstOrNull { it.id == picked } ?: all[DevicesOrder.onTop(all.map { it.state })]
    // its last moment is over a day old: all of them again, not an empty list with no chip to leave it by (the web's Reload)
    filter = DevicesOrder.keptFilter(filter, where.map { it.deviceId })
    val moments = remember(where, filter) { where.filter { filter == null || it.deviceId == filter }.flatMap { d -> d.moments.map { d to it } }.sortedByDescending { it.second.at } }

    val latest = remember(where) { where.flatMap { d -> d.moments.map { d to it } }.maxByOrNull { it.second.at } }

    // the last one pressed counts: pressed twice, the song began twice, and of two the slower one took the music over (24 Dec; as on the web)
    val carrying = remember { arrayOfNulls<kotlinx.coroutines.Job>(1) }; val carryingId = remember { arrayOf("") }
    fun carryOn(m: WhereYouWere.Moment) {
        if (carrying[0]?.isActive == true) { if (carryingId[0] == m.id) return; carrying[0]?.cancel() }
        carryingId[0] = m.id
        ui.say("Finding the songs…", glyph = Glyph.DEVICES)   // (said over the page: under the list it stood out of sight of the row that was pressed)
        carrying[0] = scope.launch {
            val from = where.firstOrNull { d -> d.moments.any { it.id == m.id } }
            val at = try { c.carryOn(withContext(Dispatchers.IO) { web.whereOne(m.id) }, from?.deviceId, from?.moments?.maxByOrNull { it.at }?.id == m.id) } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) { ui.say("Couldn't carry on just now. Try again in a moment.", warn = true); return@launch }
            if (at != null) picked = null   // it plays here now: this phone stands on top
            if (at != null) ui.say("Carrying on: ${m.title}, ${WhereYouWere.where(at, m.context)}", glyph = Glyph.DEVICES) else ui.say("“${m.title}” can't be found, so it can't play here", warn = true)
        }
    }

    // ONE APP 1k: a Standard page of the frame (the shared top bar, the tab bar, the mini player); its own header only in the iPod theme's overlay
    val frameNav = LocalPlayerNav.current
    val wide = androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp >= 600
    Box(Modifier.fillMaxSize()) {
    // the cover of the device on top, behind it and the top bar, going out into the page; it leaves with the page's scroll
    if (top.title != null) CoverBehind(top.artKey, Modifier.fillMaxWidth().height(if (wide) 560.dp else 520.dp).graphicsLayer { translationY = -scroll.value.toFloat() })
    FramePage(frameNav, "Your devices") {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        Column(
            Modifier.widthIn(max = 900.dp).fillMaxSize().verticalScroll(scroll).padding(horizontal = 16.dp).padding(top = 8.dp, bottom = DjSpot.CLEAR_DP.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (frameNav == null) Row(verticalAlignment = Alignment.CenterVertically) {
                IconAction(Glyph.BACK, "Back", { ui.devicesOpen = false }, tint = Color.White)
                Title("Your devices", Modifier.padding(start = 4.dp), color = Color.White)
            }
            val words: @Composable () -> Unit = {
                val s = top.session
                val end = if (wide) Alignment.Start else Alignment.CenterHorizontally
                Column(Modifier.widthIn(max = if (wide) 520.dp else 360.dp).fillMaxWidth(), horizontalAlignment = end, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    WhoLine(top, now)
                    val middle = if (wide) TextAlign.Start else TextAlign.Center
                    val title = top.title ?: "Nothing playing"
                    SerifTitle(title, Modifier.padding(top = 4.dp), size = if (title.length > 44) 28f else if (wide) 52f else 40f, color = Color.White, maxLines = 3, align = middle)
                    if (top.title != null) {
                        if (!top.artist.isNullOrBlank()) Body(top.artist, color = Color(0xC7FFFFFF), maxLines = 2, align = middle)
                        if (top.away != null) Small("Left " + WhereYouWere.where(top.atMs, top.away.moments.first().context), color = Color(0xB3FFFFFF), maxLines = 2, align = middle)
                        else {
                            Box(Modifier.padding(top = 8.dp, bottom = 2.dp).fillMaxWidth().height(4.dp).clip(RoundedCornerShape(2.dp)).background(Color(0x2BFFFFFF))) {
                                Box(Modifier.fillMaxWidth(if (top.ofMs > 0) (top.atMs.toFloat() / top.ofMs).coerceIn(0f, 1f) else 0f).height(4.dp).background(sc.accent))
                            }
                            Small("${WhereYouWere.clock(top.atMs)} of ${WhereYouWere.clock(top.ofMs)}", color = Color(0xB3FFFFFF))
                        }
                    } else if (!top.isSelf) Small("It is on, and ready for a song.", color = dim, maxLines = 4, align = middle)
                    else if (others.any { it.itemId != null }) Small("Play here on another device brings its song over, at the same second, and pauses it there.", color = dim, maxLines = 4, align = middle)
                    if (top.isSelf && here != null && others.any { it.controllable }) Small("To move it, pick a device below.", color = dim, maxLines = 2, align = middle)
                    val between = if (wide) Arrangement.spacedBy(8.dp) else Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally)
                    // nothing plays: the newest moment of the last day, one press away (4e2)
                    if (top.isSelf && here == null) latest?.let { (d, m) ->
                        GlossPill("Carry on with ${m.title}", { carryOn(m) }, Modifier.padding(top = 8.dp), icon = Glyph.PLAY, primary = true, height = 40.dp)
                        Small("${named(app, d)}, ${WhereYouWere.ago(m.at, now)}, ${WhereYouWere.where(m.positionMs, m.context)}", color = Color(0xB3FFFFFF), maxLines = 3, align = middle)
                    }
                    if (s != null || top.away != null) FlowRow(Modifier.fillMaxWidth().padding(top = 8.dp), horizontalArrangement = between, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (s?.itemId != null) GlossPill("Play here", { picked = null; c.takeOver(s) }, icon = Glyph.PLAY, primary = true, height = 40.dp)
                        top.away?.let { d -> GlossPill("Carry on here", { carryOn(d.moments.first()) }, icon = Glyph.PLAY, primary = true, height = 40.dp) }
                        // its Now Playing: the same player as this phone's, driving that device (owner, 26 Nov)
                        if (s?.itemId != null && s.controllable) GlossPill("Now Playing", { ui.remoteId = s.id; ui.remoteOpen = true; ui.devicesOpen = false }, icon = Glyph.NOTE, height = 40.dp)
                        if (here != null && app.library.jellyfinIdOf(here) != null && s != null && s.controllable) GlossPill("Send this phone’s song", { c.sendTo(s) }, icon = Glyph.DEVICES, height = 40.dp)
                    }
                    if (s?.itemId != null && s.controllable) Row(Modifier.fillMaxWidth().padding(top = 4.dp), horizontalArrangement = between) {
                        IconButton(Glyph.PREV, "Previous", { c.command(s, "PreviousTrack") })
                        IconButton(if (s.paused) Glyph.PLAY else Glyph.PAUSE, if (s.paused) "Play" else "Pause", { c.command(s, "PlayPause") })
                        IconButton(Glyph.NEXT, "Next", { c.command(s, "NextTrack") })
                    }
                }
            }
            if (wide) Row(Modifier.fillMaxWidth().padding(vertical = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(32.dp)) { DevicePicture(top, 240.dp, 14.dp); words() }
            else Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp)) { DevicePicture(top, 210.dp, 14.dp); words() }

            if (all.size > 1) {
                SectionTitle("Your devices")
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    for (d in all) DeviceRow(d, d.id == top.id, now) { picked = d.id; scope.launch { scroll.animateScrollTo(0) } }
                }
                if (!c.connected && others.isEmpty()) Small("Connecting…", color = dim)
            } else if (!c.available) { SectionTitle("Other devices need a sign-in"); Small("Sign in with Jellyfin to see and control your other devices.", color = dim, maxLines = 3) }
            else { SectionTitle("Only this phone so far"); Small(if (c.connected) "Open FLACie on a computer, a tablet or another phone with this account, and it shows up here." else "Connecting…", color = dim, maxLines = 4) }

            SectionTitle("Where you were")
            when {
                !web.available -> Small("Add your FLACie Web address in Settings to keep where each device was.", color = dim, maxLines = 3)
                where.isEmpty() -> Small(DevicesOrder.emptyWord(whereAnswered, whereFailed), color = dim, maxLines = 4)
                else -> {
                    Small("The last 24 hours. Pick one to carry on from there, here.", color = dim, maxLines = 2)
                    if (where.size > 1) Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        DesignChip("All", filter == null, { filter = null })
                        // (always in the same order: the newest first moved them under the finger as devices reported)
                        for (d in where.sortedWith(compareBy({ it.deviceId != app.prefs.deviceId }, { it.device }, { it.deviceId }))) DesignChip(named(app, d), filter == d.deviceId, { filter = d.deviceId })
                    }
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        for ((d, m) in if (wholeDay) moments else moments.take(DevicesOrder.FEW)) {
                            // the newest one of a device that still plays that song: where it is now, as that is where Carry on starts (22 Dec, 3k1)
                            val on = com.ipodemu.library.Handover.stillPlaying(c.sessions, d.deviceId)?.takeIf { it.itemId == m.itemId && d.moments.maxByOrNull { x -> x.at }?.id == m.id }
                            MomentRow(m, named(app, d), artOf(app, m), now, on?.let { com.ipodemu.library.Handover.carryOnAt(m.positionMs, m.itemId, true, it, now) }) { carryOn(m) }
                        }
                    }
                    if (moments.size > DevicesOrder.FEW) Box(Modifier.lively().fillMaxWidth().height(48.dp).clip(RoundedCornerShape(14.dp)).clickable(role = Role.Button) { wholeDay = !wholeDay }, contentAlignment = Alignment.Center) {
                        Body(if (wholeDay) "Show fewer" else "The whole last day", color = dim, weight = FontWeight.Medium)
                    }
                }
            }
            // Jam and Car mode live here (3r8)
            SectionTitle("Listen together")
            Row(Modifier.widthIn(max = 640.dp).height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                TogetherBox(Glyph.JAM, if (app.jam.inJam) "In a Jam" else "Jam", "Everyone hears the same song", Modifier.weight(1f)) { ui.devicesOpen = false; ui.jamOpen = true }
                TogetherBox(Glyph.CAR, "Car mode", "Big buttons for the road", Modifier.weight(1f)) { ui.devicesOpen = false; ui.carOpen = true }
            }
            Box(Modifier.height(24.dp))
        }
    }
    }
    }
}

/** What a device does now. */
enum class DeviceState(val word: String) { PLAYING("Playing"), PAUSED("Paused"), IDLE("Idle"), OFF("Off") }

/** A device as the page shows it: this phone, one Jellyfin sees now ([session]), or one that is off with its last day kept by FLACie Web ([away]). */
private class ShownDevice(
    val id: String, val name: String, val kind: String, val state: DeviceState, val title: String?, val artist: String?, val artKey: String?, val atMs: Long, val ofMs: Long,
    val session: com.ipodemu.library.JellyfinConnect.Session? = null, val away: WhereYouWere.Device? = null,
) {
    val isSelf get() = id == "self"
    fun said(now: Long) = when {
        away != null -> "Off, seen " + WhereYouWere.ago(away.lastSeen, now)
        state == DeviceState.IDLE && session != null && session.lastSeen > 0 && now - session.lastSeen > 120_000 -> "Idle, seen " + WhereYouWere.ago(session.lastSeen, now)
        else -> state.word
    }
}

/** This phone's own past, named so it is clear which one it is. */
private fun named(app: com.ipodemu.App, d: WhereYouWere.Device) = if (d.deviceId == app.prefs.deviceId) d.device + " (this one)" else d.device

/** The picture for a moment: the song in this phone's library has the key this phone knows; a browser's key is the server's own. */
private fun artOf(app: com.ipodemu.App, m: WhereYouWere.Moment): String? =
    m.itemId?.let { app.library.jellyfinTrack(it)?.artKey ?: "jf$it" } ?: m.artKey

@Composable
private fun SectionTitle(text: String) = Section(text, Modifier.padding(top = 12.dp), color = Color.White)

private fun kindGlyph(kind: String) = if (kind == "Browser" || kind == "Computer") Glyph.IPOD else Glyph.DEVICES

/** The cover of the device on top, soft and going out into the page. */
@Composable
private fun CoverBehind(artKey: String?, modifier: Modifier) {
    Box(modifier.graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen; alpha = .38f }.drawWithContent {
        drawContent()
        drawRect(Brush.verticalGradient(0f to Color.Black, .45f to Color(0xE0000000), .75f to Color(0x55000000), 1f to Color.Transparent), blendMode = BlendMode.DstIn)
    }) { ArtImage(artKey, Modifier.fillMaxSize().blur(18.dp), corner = 0.dp) }
}

/** A device's cover, or its icon on a quiet square when nothing is on it. */
@Composable
private fun DevicePicture(d: ShownDevice, size: androidx.compose.ui.unit.Dp, corner: androidx.compose.ui.unit.Dp) {
    if (d.title != null) ArtImage(d.artKey, Modifier.size(size), thumb = size < 100.dp, corner = corner)
    else Box(Modifier.size(size).clip(RoundedCornerShape(corner)).background(Color(0x12FFFFFF)).border(1.dp, Color(0x1FFFFFFF), RoundedCornerShape(corner)), contentAlignment = Alignment.Center) {
        GlyphIcon(kindGlyph(d.kind), Modifier.size(if (size < 100.dp) 22.dp else 64.dp), Color(0x99FFFFFF))
    }
}

@Composable
private fun StateDot(state: DeviceState) = Box(Modifier.size(8.dp).then(
    if (state == DeviceState.OFF) Modifier.border(1.5.dp, Color(0x73FFFFFF), CircleShape)
    else Modifier.background(when (state) { DeviceState.PLAYING -> Kit.green; DeviceState.PAUSED -> Kit.amber; else -> Color(0x73FFFFFF) }, CircleShape)))

/** "Living room PC, Playing": the device on top, its icon, its dot and what it does. */
@Composable
private fun WhoLine(d: ShownDevice, now: Long) = Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
    GlyphIcon(kindGlyph(d.kind), Modifier.size(20.dp), Color(0xDEFFFFFF))
    Body(d.name, Modifier.weight(1f, fill = false), weight = FontWeight.SemiBold, color = Color(0xDEFFFFFF), maxLines = 2)
    StateDot(d.state)
    Body(d.said(now), color = Color(0xDEFFFFFF))
}

/** One of the account's devices: its cover or icon, its name and what it does. A tap puts it on top. */
@Composable
private fun DeviceRow(d: ShownDevice, on: Boolean, now: Long, onPick: () -> Unit) {
    Row(Modifier.lively().fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(if (on) Color(0x17FFFFFF) else Color.Transparent).selectable(on, role = Role.Button, onClick = onPick).padding(8.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
        DevicePicture(d, 52.dp, 8.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Body(d.name, weight = FontWeight.SemiBold, color = if (on) LocalScheme.current.accent else Color.White, maxLines = 2)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (d.title != null) GlyphIcon(kindGlyph(d.kind), Modifier.size(14.dp), Color(0x99FFFFFF))
                StateDot(d.state)
                Small(d.said(now) + when { d.title != null -> ", " + d.title; d.isSelf -> ", " + android.os.Build.MODEL; else -> "" }, color = Color(0x99FFFFFF), maxLines = 2)
            }
        }
    }
}

/** One moment in "Where you were": the cover, the song, on which device and where in it, and when. A tap carries on from there. */
@Composable
private fun MomentRow(m: WhereYouWere.Moment, device: String, art: String?, now: Long, live: Long?, onCarryOn: () -> Unit) {
    Row(Modifier.lively().fillMaxWidth().clip(RoundedCornerShape(14.dp)).clickable(role = Role.Button, onClick = onCarryOn)
        .semantics { contentDescription = "Carry on from ${m.title}, $device, ${WhereYouWere.where(live ?: m.positionMs, m.context)}, ${if (live != null) "now" else WhereYouWere.ago(m.at, now)}" }.padding(8.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
        ArtImage(art, Modifier.size(52.dp), thumb = true, corner = 8.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Body(m.title, weight = FontWeight.SemiBold, color = Color.White, maxLines = 2)
            Small(device + ", " + WhereYouWere.where(live ?: m.positionMs, m.context) + if (m.paused && live == null) ", paused" else "", color = Color(0x99FFFFFF), maxLines = 2)
        }
        Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Small(if (live != null) "Now" else WhereYouWere.ago(m.at, now), color = Color(0x99FFFFFF), weight = FontWeight.Medium)
            if (live == null) MonoLabel(java.text.SimpleDateFormat("HH:mm", java.util.Locale.ROOT).format(java.util.Date(m.at)), size = 11f, color = Color(0x99FFFFFF), upper = false)
        }
    }
}

/** Jam or Car mode: a box with its icon, its name and a line. */
@Composable
private fun TogetherBox(icon: Glyph, name: String, line: String, modifier: Modifier, onClick: () -> Unit) {
    Column(modifier.lively().fillMaxHeight().clip(RoundedCornerShape(16.dp)).background(Color(0x0DFFFFFF)).clickable(role = Role.Button, onClick = onClick).padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        GlyphIcon(icon, Modifier.padding(bottom = 8.dp).size(24.dp), LocalScheme.current.accent)
        Body(name, weight = FontWeight.SemiBold, color = Color.White, maxLines = 2)
        Small(line, color = Color(0x99FFFFFF), maxLines = 3)
    }
}

/** Which device stands on top until one is picked, the first being this phone: this one when it has a song, else one that plays, else a paused one, else this one. */
object DevicesOrder {
    const val FEW = 6
    /** The filter after a new answer: all of them again when the picked device's last moment is over a day old, not an empty list (with one device left the chips are gone too). As the web. */
    fun keptFilter(filter: String?, devices: List<String>) = filter?.takeIf { it in devices }
    /** What "Where you were" says with nothing to list: before the first answer it must not claim there is nothing (a slow line). */
    fun emptyWord(answered: Boolean, failed: Boolean) = when {
        failed -> "Can't reach FLACie Web just now."
        !answered -> "Looking…"
        else -> "Nothing yet. As you play music on any device signed in to this account, FLACie keeps where you were for a day."
    }
    fun onTop(states: List<DeviceState>): Int = if (states[0] != DeviceState.IDLE) 0
        else states.indexOf(DeviceState.PLAYING).takeIf { it >= 0 } ?: states.indexOf(DeviceState.PAUSED).coerceAtLeast(0)
}
