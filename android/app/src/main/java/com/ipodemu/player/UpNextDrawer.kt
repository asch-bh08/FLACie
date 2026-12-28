package com.ipodemu.player

import com.ipodemu.library.hiRes
import com.ipodemu.library.AudioFacts

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.ipodemu.App
import com.ipodemu.library.Track
import com.ipodemu.library.UpNextMerge
import com.ipodemu.library.matchKey
import com.ipodemu.playback.QueueEdit

/**
 * The panes of the full-screen player, left to right: Lyrics, the cover, Info, Up next. Swipe sideways to move between them (a swipe
 * no longer skips the song: Previous and Next do that); the pills jump straight to a pane and a second press goes back to the cover.
 */
class PaneNav(val pane: String, val toggle: (String) -> Unit, val go: (String) -> Unit, val wide: Boolean = false)
val LocalPane = androidx.compose.runtime.staticCompositionLocalOf<PaneNav?> { null }
/** The player's navigation state, for panes that open an action sheet (the queue's per-song actions). */
val LocalPlayerNav = androidx.compose.runtime.staticCompositionLocalOf<PlayerNav?> { null }

/** Takes the song at queue [index] out of the queue, with an Undo message (the same pattern as removing a song from a playlist). */
/** The name a saved queue gets: where it plays from, "(queue)", and a number when that name is taken (any case), as on the web. */
fun queuePlaylistName(context: String?, taken: List<String>): String {
    val base = (context ?: "My queue") + " (queue)"
    var name = base; var n = 2
    while (taken.any { it.equals(name, ignoreCase = true) }) name = "$base ${n++}"
    return name
}

/** The same queue pressed to be saved twice in a row is one playlist, not a second one called "2" (4s8). */
internal class SavedOnce(private val withinMs: Long = 3_000L) {
    private var last: List<String> = emptyList(); private var at = 0L
    fun again(paths: List<String>, now: Long): Boolean = (paths == last && now - at < withinMs).also { if (!it) { last = paths; at = now } }
}
private val savedOnce = SavedOnce()

/** The queue as it will play (the current song first) becomes a new playlist. */
fun saveQueueAsPlaylist(app: App) {
    val cur = app.player.current ?: return
    val (stations, songs) = QueueSave.split(listOf(cur) + app.player.upNext(10_000).map { it.second })
    // stations go into Your stations, as on the web: a playlist of them was an empty one (owner, 13 Dec, 1a9)
    if (QueueSave.asStations(cur, app.player.breakOn != null)) {
        val new = stations.mapNotNull(com.ipodemu.library.LiveRadio::stationOf).distinctBy { it.id }
        new.filter { !SavedStations.isSaved(it.id) }.forEach { SavedStations.toggle(app, it) }
        app.ui.say(if (new.size == 1) "Saved 1 station to Your stations" else "Saved ${new.size} stations to Your stations")
        return
    }
    if (savedOnce.again(songs.map { it.path }, android.os.SystemClock.elapsedRealtime())) return
    val name = queuePlaylistName(app.player.contextName, app.userData.playlists.toList().map { it.name })
    val pl = app.userData.createPlaylist(name)
    app.userData.addToPlaylist(pl.id, songs.map { it.path })
    app.ui.say("Saved the queue as “$name”")
}

fun removeFromQueueWithUndo(app: App, index: Int) {
    val r = app.player.removeAt(index)
    if (r == null) { if (app.player.hasQueue && !app.player.canEditQueue) app.ui.say("A Jam's queue is shared; it cannot be changed from here", warn = true); return }
    app.ui.say("Removed “${r.track.title}” from the queue", "Undo") { app.player.undoRemoval(r) }
}

/**
 * What Up next adds to a song's menu (reachable with touch and with the d-pad / gamepad, which have no drag): to the top, up, down, remove. [pos] is its
 * place among the [count] upcoming songs shown ([more] when further ones follow); the current song can only be removed.
 */
fun upNextPlace(app: App, index: Int, pos: Int, count: Int, more: Boolean, current: Boolean): List<SheetItem> = buildList {
    if (!current && app.player.canEditQueue) {
        val a = QueueEdit.rowActions(pos, count, more)
        if (a.top) add(SheetItem("Move to top", Glyph.CHEVRON) { app.player.moveUpNext(index, QueueEdit.Step.TOP) })
        if (a.up) add(SheetItem("Move up", Glyph.CHEVRON) { app.player.moveUpNext(index, QueueEdit.Step.UP) })
        if (a.down) add(SheetItem("Move down", Glyph.CHEVRON) { app.player.moveUpNext(index, QueueEdit.Step.DOWN) })
    }
    add(SheetItem("Remove from the queue", Glyph.CLOSE) { removeFromQueueWithUndo(app, index) })
}
val PANES = listOf("lyrics", "art", "viz", "info", "queue")
/** The tabs of the wide layout, in the web's order. */
val SIDE_PANES = listOf("queue", "lyrics", "viz", "info")

/** The panes as pages of a pager: they follow the finger and settle with a spring, and the pills glide to a page. */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
fun PanePager(nav: PaneNav, modifier: Modifier = Modifier, order: List<String> = PANES, page: @Composable (String) -> Unit) {
    // the effects below live as long as the pager does, so they must read the CURRENT pane, not the one they started with (that stale copy left a pill lit after a swipe)
    val navNow by androidx.compose.runtime.rememberUpdatedState(nav)
    val pager = androidx.compose.foundation.pager.rememberPagerState(initialPage = order.indexOf(nav.pane).coerceAtLeast(0)) { order.size }
    // a pill moves the pager; a finger moves the pager and then tells the pill. Neither fights the other: the pager is only driven while it is still, and only reports once it has come to rest
    androidx.compose.runtime.LaunchedEffect(nav.pane) { val i = order.indexOf(navNow.pane); if (i >= 0 && !pager.isScrollInProgress && pager.currentPage != i) pager.animateScrollToPage(i) }
    androidx.compose.runtime.LaunchedEffect(pager) { androidx.compose.runtime.snapshotFlow { pager.targetPage }.collect { p -> if (order[p] != navNow.pane) navNow.go(order[p]) } }
    androidx.compose.foundation.pager.HorizontalPager(pager, modifier, pageSpacing = 12.dp, beyondViewportPageCount = 0, flingBehavior = androidx.compose.foundation.pager.PagerDefaults.flingBehavior(pager, snapPositionalThreshold = 0.25f)) { p ->
        Box(Modifier.fillMaxSize().graphicsLayer {
            // the page slides away a little and fades as it leaves the centre
            val off = kotlin.math.abs(pager.currentPage - p + pager.currentPageOffsetFraction).coerceIn(0f, 1f)
            alpha = 1f - 0.45f * off; scaleX = 1f - 0.04f * off; scaleY = 1f - 0.04f * off
        }, contentAlignment = Alignment.Center) { page(order[p]) }
    }
}

/** The queue as a pane of the player: where it comes from, the song now playing, then what comes next, each with its download note. */
@Composable
fun QueuePanel(snap: PlayerSnap, modifier: Modifier = Modifier) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    app.userData.rev
    val nav = LocalPlayerNav.current
    // the whole playlist (owner, 12 Nov: "…"): the songs already played above the one playing, every song to come below
    val next = remember(snap.track?.path, snap.index, snap.shuffle, snap.repeat, snap.count, snap.rev) { app.player.upNext(2000) }
    val before = remember(snap.track?.path, snap.index, snap.shuffle, snap.count, snap.rev) { app.player.playedBefore() }
    val more = next.size >= 2000
    val from = app.player.contextName ?: "Your queue"
    val cur = snap.track
    val plan = rememberUpNextPlan(next, snap.count, snap.rev, snap.track?.path)
    // the queue sits on a slightly raised card, so the player beside it stands out
    // the song playing and what is next come first; the played songs are at the end, the latest first (owner, 10 Dec: "…")
    val listState = androidx.compose.foundation.lazy.rememberLazyListState()
    // your song over a station's adverts: the way back first, then the other stations (the web's the same; owner, 17 Dec, 1y0)
    val off = snap.breakOn
    if (cur != null && off != null) {
        val others = next.filter { com.ipodemu.library.LiveRadio.isLive(it.second) && it.second.path != off.path }
        LazyColumn(modifier.clip(RoundedCornerShape(18.dp)).background(Color(0x14FFFFFF)), state = listState, contentPadding = PaddingValues(12.dp)) {
            item(key = "dial") { PlayerTuner(snap, Modifier.padding(bottom = 16.dp)) }   // the dial lives here, not on the cover's page (4s2)
            item { KitTxt("Your song during the adverts", KitStyle.SMALL, ipod = 12f, modifier = Modifier.padding(start = 4.dp, bottom = 6.dp), color = sc.onBgDim) }
            item { DrawerRow(cur, current = true, onClick = {}) }
            item { KitTxt("Then back to", KitStyle.SMALL, ipod = 12f, modifier = Modifier.padding(start = 4.dp, top = 16.dp, bottom = 6.dp), color = sc.onBgDim) }
            item { StationQueueRow(off, false, if (snap.breakEnding) "Ad break over: its music is back" else "Ad break: when its music is back") { app.player.backToRadio() } }
            if (others.isNotEmpty()) item { KitTxt("Radio stations · ${others.size}", KitStyle.SMALL, ipod = 12f, modifier = Modifier.padding(start = 4.dp, top = 16.dp, bottom = 6.dp), color = sc.onBgDim) }
            items(others, key = { "br-" + it.second.path }) { p -> StationQueueRow(p.second, false, p.second.artist.removePrefix("DAB radio · ")) { app.player.skipTo(p.first) } }
        }
        return
    }
    // live radio: Up next is a list of stations, made for them (owner, 13 Dec: "…")
    if (cur != null && com.ipodemu.library.LiveRadio.isLive(cur)) {
        LazyColumn(modifier.clip(RoundedCornerShape(18.dp)).background(Color(0x14FFFFFF)), state = listState, contentPadding = PaddingValues(12.dp)) {
            item(key = "dial") { PlayerTuner(snap, Modifier.padding(bottom = 16.dp)) }   // the dial lives here, not on the cover's page (4s2)
            item { KitTxt("On air now", KitStyle.SMALL, ipod = 12f, modifier = Modifier.padding(start = 4.dp, bottom = 6.dp), color = sc.onBgDim) }
            item {
                val oa = app.player.onAir.takeIf { app.player.onAirPath == cur.path }
                StationQueueRow(cur, true, oa?.let { it.says ?: if (it.title.isBlank()) null else (if (it.artist.isNotEmpty()) it.artist + " – " else "") + it.title } ?: cur.artist) {}
            }
            if (next.isEmpty()) item { KitTxt("More stations are on the Radio page.", KitStyle.SMALL, ipod = 13f, modifier = Modifier.padding(4.dp), color = sc.onBgDim) }
            else item { KitTxt("Radio stations · ${next.size}", KitStyle.SMALL, ipod = 12f, modifier = Modifier.padding(start = 4.dp, top = 16.dp, bottom = 6.dp), color = sc.onBgDim) }
            items(next, key = { "st-" + it.second.path }) { p -> StationQueueRow(p.second, false, p.second.artist.removePrefix("DAB radio · ") + (if (p.second.genre.isNotEmpty()) " · " + p.second.genre else "")) { app.player.skipTo(p.first) } }
        }
        return
    }
    val keys = remember(next) { QueueKeys.of(next.map { it.second.path }) }   // (up to 2,000 of them: once per change of the queue, not at every redraw)
    LazyColumn(modifier.clip(RoundedCornerShape(18.dp)).background(Color(0x14FFFFFF)), state = listState, contentPadding = PaddingValues(start = 12.dp, end = 12.dp, top = 12.dp, bottom = 12.dp)) {
        if (app.stations.on) item(key = "dial") { PlayerTuner(snap, Modifier.padding(bottom = 16.dp)) }   // the dial lives here, not on the cover's page (4s2)
        item {
            Row(Modifier.padding(start = 8.dp, top = 2.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Txt("Playing from", size = KitTokens.SMALL, color = sc.onBgDim)
                    Txt(from, size = 18f, weight = FontWeight.Bold, maxLines = 2)
                }
                // Save: the queue, in play order, as a new playlist; just "Save" when the full words would crush the list's name (QueueFit)
                val cfg = androidx.compose.ui.platform.LocalConfiguration.current
                val paneW = if (cfg.screenWidthDp >= 600) cfg.screenWidthDp / 2 else cfg.screenWidthDp
                if (cur != null && next.isNotEmpty() && !app.stations.on) DesignChip(QueueFit.saveLabel(paneW.toFloat(), cfg.fontScale), false, { saveQueueAsPlaylist(app) }, Modifier.semantics { contentDescription = "Save the queue as a playlist" }, icon = Glyph.PLUS)   // a word with the plus: a bare + read as "add a song" (owner, 9 Nov: fewer bare icons)
            }
        }
        // (a station goes on by itself: nothing to add, nothing of yours to save; the web's the same, 4l0)
        if (!app.stations.on) item {
            var on by remember { androidx.compose.runtime.mutableStateOf(app.prefs.autoplay) }
            Row(Modifier.lively().fillMaxWidth().clickable { on = !on; app.prefs.autoplay = on }.padding(horizontal = 4.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Txt("Autoplay", size = 15f, weight = FontWeight.SemiBold)
                    Txt("Add similar songs to the end of the queue", size = KitTokens.SMALL, color = sc.onBgDim, maxLines = 3)
                }
                SwitchPill(on)
            }
        }
        if (cur != null) item { DrawerRow(cur, current = true, onClick = {}, onMore = nav?.let { n -> { openTrackSheet(app, n, cur, upNextPlace(app, snap.index, -1, next.size, more, true)) } }) }
        if (next.isEmpty()) item { Txt(if (app.prefs.autoplay) "Nothing after this song." else "Nothing after this song. Turn Autoplay on to keep the music going.", Modifier.padding(horizontal = 4.dp, vertical = 8.dp), size = 14f, color = sc.onBgDim) }
        // keyed by the song, so a moved or removed song glides (QueueKeys)
        itemsIndexed(next, key = { pos, _ -> keys[pos] }) { pos, p ->
            // no signal: songs that aren't on the phone are dimmed; the player plays the ones that are first and comes back to these
            val dim = snap.signal == com.ipodemu.playback.SignalState.OFFLINE && !remember(p.second.path, snap.signal, snap.rev) { app.player.onPhone(p.second) }
            Column(Modifier.fillMaxWidth().glide(this@itemsIndexed).then(if (dim) Modifier.alpha(KitTokens.DISABLED) else Modifier)) {
                if (p.first == plan.dividerBefore) AutoplayDivider()
                DrawerRow(p.second, current = false, onMore = nav?.let { n -> { openTrackSheet(app, n, p.second, upNextPlace(app, p.first, pos, next.size, more, false)) } },
                    onUp = if (pos > 0) ({ app.player.moveInQueue(p.first, next[pos - 1].first) }) else null,
                    onDown = if (pos < next.size - 1) ({ app.player.moveInQueue(p.first, next[pos + 1].first) }) else null,
                    onRemove = { removeFromQueueWithUndo(app, p.first) }) { app.player.skipTo(p.first) }
            }
        }
        // Autoplay suggestions still being fetched: display only (not queue items, so the indices and actions above are untouched)
        if (plan.dividerAtEnd) item(key = "ap-divider") { AutoplayDivider() }
        items(plan.pending, key = { "ap-" + it.pending.key }) { PendingDrawerRow(it) }
        if (before.isNotEmpty()) item(key = "played-divider") { Txt("Played · ${before.size} ${if (before.size == 1) "song" else "songs"}", Modifier.padding(start = 4.dp, end = 4.dp, top = 16.dp, bottom = 8.dp), size = KitTokens.SMALL, weight = FontWeight.Bold, color = sc.onBgDim) }
        items(before.asReversed(), key = { "played-" + it.first }) { p -> Box(Modifier.alpha(.55f)) { DrawerRow(p.second, current = false) { app.player.skipTo(p.first) } } }
    }
}

/** A station in live radio's Up next: its logo, name and country / genre, LIVE on the one on air; a tap switches to it. */
@Composable
private fun StationQueueRow(t: Track, current: Boolean, sub: String, onClick: () -> Unit) {
    val sc = LocalScheme.current
    Row(Modifier.lively().fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(if (current) sc.accent.copy(alpha = .16f) else Color.Transparent)
        .semantics { contentDescription = (if (current) "On air: " else "Switch to ") + t.title }.clickable(onClick = onClick).padding(8.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Box(Modifier.size(52.dp).clip(RoundedCornerShape(12.dp)).background(Color.hsl(radioHue(t.title), .55f, .26f)), contentAlignment = Alignment.Center) {
            GlyphIcon(Glyph.RADIO, Modifier.size(24.dp), Color.White.copy(alpha = .7f))
            if (!t.artKey.isNullOrEmpty()) RemoteArtImage(t.artKey, Modifier.size(52.dp), corner = 12.dp)
        }
        Column(Modifier.weight(1f)) {
            KitTxt(t.title, KitStyle.BODY, ipod = 15f, weight = FontWeight.SemiBold, maxLines = 2)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                if (current) LiveTag()
                KitTxt(sub, KitStyle.SMALL, ipod = 12.5f, color = sc.onBgDim, maxLines = 2)
            }
        }
        if (!current) GlyphIcon(Glyph.RADIO, Modifier.size(20.dp), sc.onBgDim)
    }
}

/** The merge of the queue with the suggestions Autoplay is fetching, for display (see [UpNextMerge]); redraws as they start, land or fail. */
@Composable
fun rememberUpNextPlan(next: List<Pair<Int, Track>>, queueCount: Int, queueRev: Int, current: String?): UpNextMerge.Plan {
    val app = LocalApp.current
    val ap = app.autoplay
    ap.rev                              // a suggestion was asked for, landed or was given up
    app.library.tags.structRev          // a download started, finished or failed
    val queueKeys = remember(queueCount, queueRev, current) { app.player.queueTracks().mapTo(HashSet()) { it.matchKey } }
    val now = System.currentTimeMillis()
    return UpNextMerge.plan(next, queueKeys, { ap.isAutoplay(it) }, ap.pending()) { k -> app.library.tags.statusOf(k, now) }
}

/** "Autoplay · up next after this": the divider above the songs Autoplay added (and above the ones it is still fetching). */
@Composable
fun AutoplayDivider() {
    val sc = LocalScheme.current
    Txt(UpNextMerge.DIVIDER, Modifier.padding(start = 4.dp, end = 4.dp, top = 16.dp, bottom = 8.dp), size = KitTokens.SMALL, weight = FontWeight.Bold, color = sc.onBgDim)
}

/** A suggestion that is being fetched: cover, title, artist and its tag. Not playable, not removable, not focusable. */
@Composable
fun PendingDrawerRow(r: UpNextMerge.PendingRow) {
    val sc = LocalScheme.current
    val p = r.pending
    val narrow = RowRoom.narrow(LocalRowRoom.current, androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp)
    Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        RemoteArtImage(p.artUrl, Modifier.size(46.dp), corner = 7.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Txt(p.title, size = 15f, weight = FontWeight.SemiBold, color = sc.onBg, maxLines = 2)
            Txt(listOf(p.artist, p.album).filter { it.isNotEmpty() }.joinToString(" · "), size = KitTokens.SMALL, color = sc.onBgDim, maxLines = 2)
            DownloadTagLine(p.key, null, compact = narrow)
        }
        val cfg = androidx.compose.ui.platform.LocalConfiguration.current
        if (p.durationMs > 0 && ListFit.showTime(cfg.screenWidthDp.toFloat(), cfg.fontScale)) Txt(fmtTime(p.durationMs), size = KitTokens.SMALL, color = sc.onBgDim)
    }
}

@Composable
private fun DrawerRow(t: Track, current: Boolean, onMore: (() -> Unit)? = null, onUp: (() -> Unit)? = null, onDown: (() -> Unit)? = null,
                      onRemove: (() -> Unit)? = null, onClick: () -> Unit) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    // in a narrow column (the Fold open's 50/50 panel is ~200 dp) the gaps, the cover and More shrink and the time steps aside, so the name keeps
    // its line (sweep 5 Dec: "Song / 102" broken over two lines)
    androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxWidth()) {
    val narrow = maxWidth < 300.dp
    val roomW = maxWidth.value
    val moves = onRemove != null && !narrow && UpNextFit.rowMoves(roomW, androidx.compose.ui.platform.LocalDensity.current.fontScale)
    Row(Modifier.lively().fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(if (current) sc.accent.copy(alpha = .14f) else Color.Transparent).clickable(onClick = onClick).then(if (current) Modifier.drawBehind { drawRect(sc.accent, size = androidx.compose.ui.geometry.Size(3.dp.toPx(), size.height)) } else Modifier).padding(horizontal = if (narrow) 8.dp else 12.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(if (narrow) 8.dp else if (moves) 10.dp else 16.dp)) {
        Box(Modifier.size(if (narrow) 40.dp else 46.dp)) {
            ArtImage(t.artKey, Modifier.fillMaxSize(), thumb = true, corner = 7.dp)
            if (current) Box(Modifier.fillMaxSize().clip(RoundedCornerShape(7.dp)).background(Color(0x77000000)), contentAlignment = Alignment.Center) { EqualizerBars(Modifier.size(20.dp), LocalApp.current.player.wantsToPlay, Color.White) }
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Txt(t.title, size = 15f, weight = FontWeight.SemiBold, color = if (current) sc.accent else sc.onBg, maxLines = 2)
            // two lines even in the Fold's narrow panel: one line cut the album off mid-word (fit check, 21 Dec; the owner's no-cut rule)
            Txt(queueRowSubtitle(t.artist, t.album), size = KitTokens.SMALL, color = sc.onBgDim, maxLines = 2)
            // the song lists' label (codec, Hi-Res, ✓ kept offline), as on every list (3k9)
            rememberRowLabel(t)?.let { PlTag(it, if (t.hiRes) TagKind.HIRES else TagKind.PLAIN, small = true) }
            DownloadTagLine(t, compact = RowRoom.narrow(LocalRowRoom.current, androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp))
        }
        DownloadedMark(t.path, 14.dp)
        // the time steps aside at big text on a narrow phone, as in the song lists (ListFit)
        val cfg = androidx.compose.ui.platform.LocalConfiguration.current
        // only when the title keeps its room: on a phone at big text they squeezed it to nothing, the row went blank and tall (owner, 13 Dec, "Bugg");
        // they are in the row's ⋯ too (Move up / Move down / Remove)
        // (and the row counts, not only the screen: beside the player on a 1000 dp tablet the name had 34 dp left, 26 Dec)
        if (t.durationMs > 0 && !narrow && !(moves && (cfg.screenWidthDp < 420 || roomW < 480f)) && ListFit.showTime(cfg.screenWidthDp.toFloat(), cfg.fontScale)) Txt(fmtTime(t.durationMs), size = KitTokens.SMALL, color = sc.onBgDim)
        // move up, move down and remove on the row itself, as the web's Up next (plan D6, 13 Dec); quiet, like More
        if (moves) {
            val ink = sc.onBgDim.copy(alpha = sc.onBgDim.alpha * .8f)
            for ((label, go, turn) in listOf(Triple("Move ${t.title} up", onUp, 180f), Triple("Move ${t.title} down", onDown, 0f))) {
                Box(Modifier.size(40.dp).clip(RoundedCornerShape(50)).semantics { contentDescription = label }.then(if (go != null) Modifier.lively().clickable(onClick = go) else Modifier),
                    contentAlignment = Alignment.Center) { GlyphIcon(Glyph.DOWN, Modifier.size(16.dp).graphicsLayer { rotationZ = turn }, if (go != null) ink else ink.copy(alpha = ink.alpha * .35f)) }
            }
            Box(Modifier.lively().size(40.dp).clip(RoundedCornerShape(50)).semantics { contentDescription = "Remove ${t.title}" }.clickable(onClick = onRemove!!),
                contentAlignment = Alignment.Center) { GlyphIcon(Glyph.CLOSE, Modifier.size(16.dp), ink) }
        }
        if (onMore != null) Box(
            Modifier.lively().size(if (narrow) 44.dp else 48.dp).clip(RoundedCornerShape(50)).semantics { contentDescription = "More for ${t.title}" }.clickable(onClick = onMore),
            contentAlignment = Alignment.Center,
        ) { GlyphIcon(Glyph.MORE, Modifier.size(18.dp), sc.onBgDim.copy(alpha = sc.onBgDim.alpha * .7f)) }   // quieter than the song itself (owner, 9 Nov: the row buttons were too loud)
    }
    }
}

/** Whether an Up next row has room for its ↑ ↓ ✕: cover and gaps (~70 dp), the title at least 150 dp at the text size, the three (120) and ⋯ (48). */
object UpNextFit { fun rowMoves(widthDp: Float, fontScale: Float): Boolean = widthDp >= 70f + 150f * fontScale + 120f + 48f }

/** The line under a queue row's title: artist and album joined by a middle dot (written as · so a file saved in the wrong encoding can never garble it). */
fun queueRowSubtitle(artist: String, album: String): String = listOf(artist, album).filter { it.isNotEmpty() }.joinToString(" · ")
