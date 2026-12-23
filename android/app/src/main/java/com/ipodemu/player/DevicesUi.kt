package com.ipodemu.player

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.ipodemu.library.WhereYouWere
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Devices, redone (owner, 25 Nov): the same page as the web's (Devices.razor, devices.css). This device first, then the account's other devices as glass
 * cards tinted by their covers, with labelled actions (Play here, Send to, Previous/Pause/Next), devices that are off now with where they left off, and
 * "…": each device's last day from FLACie Web, so the person can go back to where a device was an hour ago and carry on here.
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
    var filter by remember { mutableStateOf<String?>(null) }
    var status by remember { mutableStateOf<String?>(null) }
    val expanded = remember { mutableStateListOf<String>() }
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
    val liveIds = others.mapNotNull { it.deviceId }.toSet()
    val away = where.filter { it.deviceId !in liveIds && it.deviceId != app.prefs.deviceId && !it.deviceId.startsWith("web:") }
    val dim = Color(0x99FFFFFF)

    fun carryOn(m: WhereYouWere.Moment) {
        status = "Finding the songs…"
        scope.launch {
            val from = where.firstOrNull { d -> d.moments.any { it.id == m.id } }
            val at = try { c.carryOn(withContext(Dispatchers.IO) { web.whereOne(m.id) }, from?.deviceId, from?.moments?.maxByOrNull { it.at }?.id == m.id) } catch (_: Exception) { null }
            status = if (at != null) "Carrying on: ${m.title}, ${WhereYouWere.where(at, m.context)}." else "“${m.title}” isn't in this library, so it can't play here."
        }
    }

    // ONE APP 1k: a Standard page of the frame (the shared top bar, the tab bar, the mini player); its own header only in the iPod theme's overlay
    val frameNav = LocalPlayerNav.current
    FramePage(frameNav, "Your devices") {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        Column(
            Modifier.widthIn(max = 640.dp).fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp).padding(top = 8.dp, bottom = DjSpot.CLEAR_DP.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            if (frameNav == null) Row(verticalAlignment = Alignment.CenterVertically) {
                IconAction(Glyph.BACK, "Back", { ui.devicesOpen = false }, tint = Color.White)
                Title("Your devices", Modifier.padding(start = 4.dp), color = Color.White)
            }
            Small("Everything signed in to this account. Move the music between them, or go back to where any of them was today.", color = dim, maxLines = 4)

            // when nothing plays here, the device that is playing comes first, as in the mockup and the web (owner, 21 Dec, 3l5)
            val thisPhone: @Composable () -> Unit = {
            SectionTitle("This phone")
            DeviceCard(
                name = android.os.Build.MODEL, kind = "Phone", chips = listOf("This device" to ChipTone.YOU, (if (here == null) "Idle" else if (app.player.wantsToPlay) "Playing" else "Paused") to if (here != null && app.player.wantsToPlay) ChipTone.ON else ChipTone.PLAIN),
                song = here?.title, artist = listOfNotNull(here?.artist, app.player.contextName).joinToString(" · "), artKey = here?.artKey,
                progress = here?.let { if (it.durationMs > 0) (app.player.positionMs.toFloat() / it.durationMs).coerceIn(0f, 1f) else null },
                time = here?.let { "${WhereYouWere.clock(app.player.positionMs)} of ${WhereYouWere.clock(it.durationMs)}" },
                live = here != null && app.player.wantsToPlay,
                note = if (here == null) "Nothing playing here. Play here on another device takes its song over at the same second and pauses it there." else "To move it, use Send to on another device's card.",
            ) {}
            }
            val otherDevices: @Composable () -> Unit = {
            SectionTitle("Other devices")
            if (!c.available) Empty("Connect needs a Jellyfin sign-in.", "Sign in with Jellyfin to see and control your other devices.")
            else {
                if (!c.connected) Small("Connecting…", color = dim)
                // nothing under the heading looked broken (owner, 29 Nov, Dad's S22): say so, in the web's words
                else if (others.isEmpty() && away.isEmpty()) Small("No other device is signed in right now. Open FLACie on another phone or on the web with this account and it appears here.", color = dim, maxLines = 4)
                for (s in others) {
                    val playing = s.itemId != null
                    val pos = s.estimatedMs(now)
                    DeviceCard(
                        name = s.device, kind = WhereYouWere.kind(s.device),
                        chips = listOf(WhereYouWere.kind(s.device) to ChipTone.PLAIN, (if (!playing) "Idle" else if (s.paused) "Paused" else "Playing") to if (playing && !s.paused) ChipTone.ON else ChipTone.PLAIN,
                            (if (s.lastSeen > 0) "Seen " + WhereYouWere.ago(s.lastSeen, now) else "Online") to ChipTone.MONO),
                        song = s.title.takeIf { playing }, artist = s.artist, artKey = s.artKey,
                        progress = if (playing && s.durationMs > 0) (pos.toFloat() / s.durationMs).coerceIn(0f, 1f) else null,
                        time = if (playing) "${WhereYouWere.clock(pos)} of ${WhereYouWere.clock(s.durationMs)}" else null,
                        live = playing && !s.paused, note = if (playing) null else "Nothing playing.",
                    ) {
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (playing) GlossPill("Play here", { c.takeOver(s) }, icon = Glyph.PLAY, primary = true, height = 40.dp)
                            // its Now Playing: the same player as this phone's, driving that device (owner, 26 Nov)
                            if (playing && s.controllable) GlossPill("Now Playing", { ui.remoteId = s.id; ui.remoteOpen = true; ui.devicesOpen = false }, icon = Glyph.NOTE, height = 40.dp)
                            if (here != null && s.controllable) GlossPill("Send to " + s.device, { c.sendTo(s) }, icon = Glyph.DEVICES, height = 40.dp)
                        }
                        // its remote: icons on a row of their own under the worded buttons (owner, 28 Nov: "…"), as the web
                        if (playing && s.controllable) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            IconButton(Glyph.PREV, "Previous", { c.command(s, "PreviousTrack") })
                            IconButton(if (s.paused) Glyph.PLAY else Glyph.PAUSE, if (s.paused) "Play" else "Pause", { c.command(s, "PlayPause") })
                            IconButton(Glyph.NEXT, "Next", { c.command(s, "NextTrack") })
                        }
                    }
                }
                for (d in away) {
                    val last = d.moments.first()
                    DeviceCard(
                        name = d.device, kind = d.kind, chips = listOf(d.kind to ChipTone.PLAIN, "Offline" to ChipTone.OFF, ("Seen " + WhereYouWere.ago(d.lastSeen, now)) to ChipTone.MONO),
                        song = last.title, artist = last.artist, artKey = artOf(app, last), progress = null, time = "Left " + WhereYouWere.where(last.positionMs, last.context),
                        live = false, note = null, faded = true,
                    ) { GlossPill("Carry on here", { carryOn(last) }, icon = Glyph.PLAY, primary = true, height = 40.dp) }
                }
                if (others.isEmpty() && away.isEmpty()) Empty("No other device right now.", "Open FLACie on the web, on Windows or on another phone with this account and it shows up here.")
            }
            }
            if (DevicesOrder.othersFirst(here != null)) { otherDevices(); thisPhone() } else { thisPhone(); otherDevices() }

            SectionTitle("Where you were")
            Small("The last 24 hours on each device, newest first. Pick a moment to carry on from there, here.", color = dim, maxLines = 3)
            when {
                !web.available -> Empty("Needs FLACie Web.", "Add your FLACie Web address in Settings to keep where each device was.")
                where.isEmpty() -> Empty(if (whereFailed) "Can't reach FLACie Web just now." else "Nothing yet.", "As you play music on any device signed in to this account, FLACie keeps where you were for a day.")
                else -> {
                    if (where.size > 1) Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        DesignChip("All devices", filter == null, { filter = null })
                        for (d in where) DesignChip(named(app, d), filter == d.deviceId, { filter = d.deviceId })
                    }
                    for (d in where.filter { filter == null || it.deviceId == filter }) {
                        val open = d.deviceId in expanded
                        Glass {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                KindBadge(d.kind, 28.dp)
                                // beside the name when both fit, under it when the name is long: squeezed in it showed "1 momen"
                                FlowRow(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    Body(named(app, d), weight = FontWeight.Bold, color = Color.White)
                                    MonoLabel("${d.moments.size} ${if (d.moments.size == 1) "moment" else "moments"} · last ${WhereYouWere.ago(d.lastSeen, now)}", size = KitTokens.TYPE_LABEL, color = dim)
                                }
                            }
                            for (m in if (open) d.moments else d.moments.take(5)) {
                                // the newest one of a device that still plays that song: where it is now, as that is where Carry on starts (22 Dec, 3k1)
                                val on = com.ipodemu.library.Handover.stillPlaying(c.sessions, d.deviceId)?.takeIf { it.itemId == m.itemId && d.moments.maxByOrNull { x -> x.at }?.id == m.id }
                                MomentRow(m, artOf(app, m), now, on?.let { com.ipodemu.library.Handover.carryOnAt(m.positionMs, m.itemId, true, it, now) }) { carryOn(m) }
                            }
                            if (d.moments.size > 5) GlossPill(if (open) "Show fewer" else "Show all ${d.moments.size}", { if (!expanded.remove(d.deviceId)) expanded.add(d.deviceId) }, height = 36.dp)
                        }
                    }
                }
            }
            status?.let { MonoLabel(it, color = sc.accent, upper = false, maxLines = 3, size = 12f) }
            // Jam and Car mode live here (3r8)
            SectionTitle("Listen together")
            Glass {
                SettingsIndexRow(Glyph.JAM, if (app.jam.inJam) "In a Jam" else "Jam", "Everyone hears the same song") { ui.devicesOpen = false; ui.jamOpen = true }
                SettingsIndexRow(Glyph.CAR, "Car mode", "Big buttons for the road") { ui.devicesOpen = false; ui.carOpen = true }
            }
            Box(Modifier.height(24.dp))
        }
    }
    }
}

private enum class ChipTone { PLAIN, YOU, ON, OFF, MONO }

/** This phone's own past, named so it is clear which one it is. */
private fun named(app: com.ipodemu.App, d: WhereYouWere.Device) = if (d.deviceId == app.prefs.deviceId) d.device + " (this one)" else d.device

/** The picture for a moment: the song in this phone's library has the key this phone knows; a browser's key is the server's own. */
private fun artOf(app: com.ipodemu.App, m: WhereYouWere.Moment): String? =
    m.itemId?.let { app.library.jellyfinTrack(it)?.artKey ?: "jf$it" } ?: m.artKey

@Composable
private fun SectionTitle(text: String) = Section(text, Modifier.padding(top = 12.dp), color = Color.White)

@Composable
private fun KindBadge(kind: String, size: androidx.compose.ui.unit.Dp = 34.dp) {
    Box(Modifier.size(size).clip(CircleShape).background(Color(0x14FFFFFF)).border(1.dp, Kit.glassRim, CircleShape), contentAlignment = Alignment.Center) {
        GlyphIcon(if (kind == "Browser" || kind == "Computer") Glyph.IPOD else Glyph.DEVICES, Modifier.size(size * .5f), Color.White)
    }
}

/** The kit's glass card. */
@Composable
private fun Glass(modifier: Modifier = Modifier, content: @Composable () -> Unit) = GlassCard(modifier) { content() }

/** "No other device right now": the web's form (owner, 13 Dec, 1b7: "…"): a dashed rounded box, the device icon on the left,
 *  the words beside it, not a centred empty page. */
@Composable
private fun Empty(title: String, text: String) {
    val sc = LocalScheme.current
    val line = sc.onBg.copy(alpha = .22f)
    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp).clip(RoundedCornerShape(18.dp))
        .drawBehind {
            val r = 18.dp.toPx(); val w = 1.5.dp.toPx()
            drawRoundRect(line, topLeft = androidx.compose.ui.geometry.Offset(w / 2, w / 2), size = androidx.compose.ui.geometry.Size(size.width - w, size.height - w),
                cornerRadius = androidx.compose.ui.geometry.CornerRadius(r, r),
                style = androidx.compose.ui.graphics.drawscope.Stroke(w, pathEffect = androidx.compose.ui.graphics.PathEffect.dashPathEffect(floatArrayOf(6.dp.toPx(), 5.dp.toPx()))))
        }
        .padding(horizontal = 18.dp, vertical = 20.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        GlyphIcon(Glyph.DEVICES, Modifier.size(26.dp), sc.onBgDim)
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            KitTxt(title, KitStyle.BODY, ipod = 16f, weight = FontWeight.Bold, color = sc.onBg, maxLines = 3)
            KitTxt(text, KitStyle.SMALL, ipod = 14f, color = sc.onBgDim, maxLines = 6)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Chips(chips: List<Pair<String, ChipTone>>) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        for ((text, tone) in chips) StatusTag(text, when (tone) { ChipTone.YOU -> StatusTone.ACCENT; ChipTone.ON -> StatusTone.ON; ChipTone.OFF -> StatusTone.OFF; else -> StatusTone.PLAIN })
    }
}

/** A device: kind, name and chips, then its song (cover, serif title, artist, progress, time) washed in the cover's colours, then its actions. */
@Composable
private fun DeviceCard(
    name: String, kind: String, chips: List<Pair<String, ChipTone>>, song: String?, artist: String?, artKey: String?, progress: Float?, time: String?,
    live: Boolean, note: String?, faded: Boolean = false, actions: @Composable () -> Unit,
) {
    val sc = LocalScheme.current
    val shape = RoundedCornerShape(22.dp)
    Box(Modifier.fillMaxWidth().clip(shape).background(Kit.glassFill).border(1.dp, if (live) sc.accent.copy(alpha = .55f) else Kit.glassRim, shape)) {
        // the cover's colours, blurred behind the card (a plain faint fill on phones too old to blur)
        if (song != null) ArtImage(artKey, Modifier.matchParentSize().blur(48.dp).alpha(if (faded) .14f else .3f), thumb = true, corner = 0.dp)
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                KindBadge(kind)
                Body(name, weight = FontWeight.Bold, color = Color.White, maxLines = 1)
            }
            Chips(chips)
            if (song != null) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                ArtImage(artKey, Modifier.size(64.dp), thumb = true, corner = 12.dp)
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    SerifTitle(song, size = 22f, color = Color.White, italicWords = -1)
                    if (!artist.isNullOrBlank()) Small(artist, color = Color(0xB3FFFFFF), maxLines = 1)
                    if (progress != null) Box(Modifier.padding(top = 4.dp).fillMaxWidth().height(3.dp).clip(RoundedCornerShape(2.dp)).background(Kit.glassRim)) {
                        Box(Modifier.fillMaxWidth(progress).height(3.dp).background(sc.accent))
                    }
                    if (time != null) MonoLabel(time, size = 11f, color = Color(0x99FFFFFF), upper = false)
                }
            }
            if (note != null) Small(note, color = Color(0x99FFFFFF), maxLines = 3)
            actions()
        }
    }
}

/** One moment in "Where you were": when (relative, then the clock), the cover, the song and where in it, and Carry on. */
@Composable
private fun MomentRow(m: WhereYouWere.Moment, art: String?, now: Long, live: Long?, onCarryOn: () -> Unit) {
    val sc = LocalScheme.current
    Column(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Column(Modifier.width(64.dp)) {
                Label(if (live != null) "Now" else WhereYouWere.ago(m.at, now), color = sc.accent, maxLines = 2)
                MonoLabel(java.text.SimpleDateFormat("HH:mm", java.util.Locale.ROOT).format(java.util.Date(m.at)), size = KitTokens.TYPE_LABEL, color = Color(0x99FFFFFF), upper = false)
            }
            ArtImage(art, Modifier.size(44.dp), thumb = true, corner = 8.dp)
            Column(Modifier.weight(1f)) {
                Body(m.title, weight = FontWeight.SemiBold, color = Color.White, maxLines = 1)
                KitTxt(m.artist + " · " + WhereYouWere.where(live ?: m.positionMs, m.context) + if (m.paused && live == null) " · paused" else "", KitStyle.SMALL, ipod = 12.5f, color = Color(0x99FFFFFF), maxLines = 2)
            }
            // Carry on: a play button at the row's end (its name is its description), as the web
            IconButton(Glyph.PLAY, "Carry on from ${m.title}", onCarryOn)
        }
    }
}

/** Which comes first on Devices (3l5, the mockup): the other devices when nothing plays on this one, so the one that is playing is at the top. */
object DevicesOrder { fun othersFirst(playingHere: Boolean) = !playingHere }
