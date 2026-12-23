package com.ipodemu.player

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Spacer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.role
import androidx.compose.foundation.layout.heightIn
import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.clickable
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.runtime.derivedStateOf
import com.ipodemu.library.offline.DownloadMark
import com.ipodemu.library.offline.DownloadMarks
import com.ipodemu.library.offline.DownloadedList
import com.ipodemu.library.offline.DownloadsOverview
import com.ipodemu.library.offline.ListSpec
import com.ipodemu.library.Track
import com.ipodemu.library.offline.KeepStatus
import com.ipodemu.library.offline.OfflineEntry
import com.ipodemu.library.offline.OfflineMath
import com.ipodemu.library.offline.OfflineReason
import com.ipodemu.library.offline.OfflineState

private val LIMITS = listOf(1, 2, 5, 10, 20, 50, 0)

/** Settings > Offline and storage: what is kept on the phone, what is on its way, the switches, and a way to let it all go. */
@Composable
fun OfflineScreen(nav: PlayerNav) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    val prefs = app.prefs
    val m = app.offline
    // read here so the screen follows every change of the downloads
    val entries = m.entries
    val used = m.usedBytes
    var tick by androidx.compose.runtime.remember { androidx.compose.runtime.mutableIntStateOf(0) }
    @Suppress("UNUSED_EXPRESSION") tick

    Column(Modifier.fillMaxSize().pageGround()) {
        TopBar("Offline and storage", nav, showBack = true)
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
            LazyColumn(Modifier.widthIn(max = 620.dp).fillMaxSize(), contentPadding = PaddingValues(bottom = 30.dp)) {
                item { SectionHeader("Offline music") }
                item {
                    Card {
                        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Body("${OfflineMath.songs(m.doneCount)}, ${OfflineMath.formatBytes(used)}", weight = FontWeight.SemiBold)
                            Small("${OfflineMath.formatBytes(m.freeBytes)} free on the phone", color = sc.onBgDim)
                            val pending = m.pendingCount; val failed = m.failedCount
                            if (pending > 0) Small(m.statusLine.ifEmpty { "$pending waiting to download" }, color = sc.accent)
                            if (failed > 0) Small("$failed failed", color = sc.onBgDim)
                            // what the once-a-version check of the songs already here found (2g2), so it is plain it ran
                            if (m.checkedLine.isNotEmpty()) Small(m.checkedLine, color = sc.onBgDim, maxLines = 3)
                        }
                    }
                }
                item { SectionHeader("Settings") }
                item {
                    Card {
                        OfflineRow("Pause downloads", toggle = prefs.offlinePaused) { prefs.offlinePaused = !prefs.offlinePaused; tick++; if (!prefs.offlinePaused) m.kick() }
                        OfflineRow("Wi-Fi only", toggle = prefs.offlineWifiOnly) { prefs.offlineWifiOnly = !prefs.offlineWifiOnly; tick++; m.kick() }
                        val quality = com.ipodemu.library.offline.OfflineQuality.of(prefs.offlineKbps)
                        OfflineRow("Download quality", value = quality.label) {
                            qualitySetting(app, nav) { tick++; app.offlineSyncSoon() }
                        }
                        OfflineRow("Keep liked songs offline", toggle = prefs.offlineAutoFavorites) { prefs.offlineAutoFavorites = !prefs.offlineAutoFavorites; tick++; app.offlineSyncSoon() }
                        FavouritesReadyLine()
                        OfflineRow("Liked songs limit", value = if (prefs.offlineLimitGb == 0) "No limit" else "${prefs.offlineLimitGb} GB") {
                            prefs.offlineLimitGb = LIMITS[(LIMITS.indexOf(prefs.offlineLimitGb).coerceAtLeast(0) + 1) % LIMITS.size]; tick++; app.offlineSyncSoon()
                        }
                    }
                }
                // waiting for Wi-Fi: one tap sends what waits over mobile data this time (owner, 3 Dec: the waiting song couldn't be got at)
                if (m.pendingCount > 0 && m.waitReason() == com.ipodemu.library.offline.OfflineManager.WAIT_WIFI)
                    item { Card { OfflineRow("Download now on mobile data") { m.downloadNow(); tick++ } } }
                if (m.failedCount > 0) item { Card { OfflineRow("Try the failed ones again") { m.retryFailed() } } }
                // what each album takes, biggest first: a tap offers to remove that album's downloads
                val albums = OfflineMath.byAlbum(entries)
                if (albums.size > 1) {
                    item { SectionHeader("By album") }
                    item {
                        Card {
                            albums.take(12).forEach { a ->
                                OfflineRow("${a.album} · ${a.artist}", value = "${OfflineMath.songs(a.songs)}, ${OfflineMath.formatBytes(a.bytes)}") {
                                    nav.sheet = SheetSpec("Remove “${a.album}”?", "${OfflineMath.songs(a.songs)}, ${OfflineMath.formatBytes(a.bytes)}", listOf(
                                        SheetItem("Remove", Glyph.CLOSE) { m.remove(a.paths) }, SheetItem("Keep it", Glyph.CHECK) { }))
                                }
                            }
                        }
                    }
                }
                item { SectionHeader("Offline music") }
                if (entries.isEmpty()) item { Box(Modifier.fillMaxWidth().padding(24.dp)) { Small("Nothing yet. Open a song's menu and choose Save offline, or switch on Keep liked songs offline.", color = sc.onBgDim) } }
                // a tap plays on down the list as it is shown (it went the way the songs were saved: the newest, on top, had nothing after it)
                val shown = OfflineMath.newestFirst(entries)
                items(shown, key = { it.key }) { e ->
                    Box(Modifier.fillMaxWidth().glide(this)) { OfflineEntryRow(e, onPlay = { play(app, shown, e) }, onRemove = { askRemove(nav, m, e) }, onRetry = { m.enqueue(listOf(e.toTrack()), e.reason) }) }
                }
                if (entries.isNotEmpty()) item { Card { OfflineRow("Remove all downloads") { nav.sheet = SheetSpec("Remove all downloads?", "${OfflineMath.songs(m.doneCount)}, ${OfflineMath.formatBytes(used)}", listOf(
                    SheetItem("Remove all", Glyph.CLOSE) { m.removeAll() }, SheetItem("Keep them", Glyph.CHECK) { })) } } }
            }
        }
    }
}

/** A downloaded playlist or album as a row of the Downloads section: where a tap goes, the songs it plays, and (for a playlist kept up to date) the id that is kept. */
private class Shelf(val list: DownloadedList, val to: Screen, val paths: List<String>, val keptId: String?)

/**
 * The little mark on a song that is on the phone (Spotify's green arrow, in the app's accent), or a dim one while it is on its way. It asks the in-memory list only, through a
 * derived state that follows the downloads' state revision (it ignores progress ticks): a row redraws when its own mark changes, not on every progress tick, and a list with no downloads at all skips it.
 */
@Composable
fun DownloadedMark(path: String, size: Dp = 16.dp) {
    val m = LocalApp.current.offline
    val mark by remember(path, m) { derivedStateOf { m.stateRev; if (m.hasAny) DownloadMarks.ofSong(m.stateOf(path)) else DownloadMark.NONE } }
    MarkIcon(mark, size)
}

/** The same mark for a playlist or an album, from its songs' paths: Downloaded only when every song is on the phone; partly done shows nothing (calm). */
@Composable
fun DownloadedListMark(paths: List<String>, size: Dp = 16.dp) {
    val m = LocalApp.current.offline
    val mark by remember(paths, m) { derivedStateOf { m.stateRev; if (m.hasAny) DownloadMarks.ofList(paths) { m.stateOf(it) } else DownloadMark.NONE } }
    MarkIcon(mark, size)
}

@Composable
private fun MarkIcon(mark: DownloadMark, size: Dp) {
    if (mark == DownloadMark.NONE) return
    val sc = LocalScheme.current
    val done = mark == DownloadMark.DOWNLOADED
    // as a song lands on the phone (the overhaul, 10 Dec) its arrow eases to the accent and pops, and the word slides in beside it
    val tint by androidx.compose.animation.animateColorAsState(if (done) sc.accent else sc.onBgDim.copy(alpha = .7f),
        androidx.compose.animation.core.tween(Moves.ms(Moves.EASE_MS, Tweaks.motion), easing = MoveEase), label = "mark")
    // a finished song is the full accent with the word "Offline" (an arrow alone meant nothing to the owner's dad; 1 Nov); one on its way is the same shape, quieter, so a list does not flicker
    Row(Modifier.semantics(mergeDescendants = true) { contentDescription = if (done) "Offline" else "Saving offline" }, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        GlyphIcon(Glyph.DOWNLOADED, Modifier.size(size).bumpOnChange(done), tint)
        // on a playlist's page the arrow alone: its Download button already says the list is on the phone, and the word on every row cut the titles short (owner, 26 Nov)
        // no word on the rows any more (owner, 13 Dec: "…": the word with the source chip cut the
        // titles short); the accent arrow alone says it, and is read out as "Offline"
        androidx.compose.animation.AnimatedVisibility(false,
            enter = if (Tweaks.motion) androidx.compose.animation.expandHorizontally(androidx.compose.animation.core.tween(Moves.EASE_MS, easing = MoveEase)) + androidx.compose.animation.fadeIn(androidx.compose.animation.core.tween(Moves.EASE_MS)) else androidx.compose.animation.EnterTransition.None,
            exit = if (Tweaks.motion) androidx.compose.animation.shrinkHorizontally(androidx.compose.animation.core.tween(Moves.EXIT_MS)) + androidx.compose.animation.fadeOut(androidx.compose.animation.core.tween(Moves.EXIT_MS)) else androidx.compose.animation.ExitTransition.None) {
            KitTxt("Offline", KitStyle.SMALL, ipod = 11f, color = sc.accent, weight = FontWeight.SemiBold, maxLines = 1)
        }
    }
}

/**
 * Downloads: everything kept on the phone for listening without signal, like Spotify's Downloaded view. At the top the total and, while songs are on their way, how far
 * they are (with Try again for the ones that failed); then the downloaded playlists and albums (a tap opens them, a long press offers Play, Shuffle and Remove download), then
 * every downloaded song. Settings > Offline and storage is only the switches and the clean-up.
 */
@Composable
fun DownloadsScreen(nav: PlayerNav) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    val m = app.offline
    val ud = app.userData
    val libRev = LocalLibRev.current
    ud.rev
    // read here so the screen follows every change of the downloads
    val entries = m.entries
    val doneCount = m.doneCount; val pending = m.pendingCount; val failed = m.failedCount
    val songs = DownloadsOverview.songs(entries)
    val trouble = entries.filter { it.state != OfflineState.DONE }.sortedBy { if (it.state == OfflineState.FAILED) 0 else 1 }
    // worked out again only when songs finish or the lists change, not on every progress tick; only lists that hold a downloaded song are looked at
    // (by the downloads' own revision, not the count of finished ones: a row said "3 still to come" after those had failed)
    val shelves = remember(m.stateRev, ud.rev, libRev) {
        fun hasDone(paths: Collection<String>) = paths.any { m.peek(it)?.state == OfflineState.DONE }
        fun art(paths: Collection<String>) = paths.firstNotNullOfOrNull { m.peek(it)?.takeIf { e -> e.state == OfflineState.DONE }?.artKey }
        val out = ArrayList<Shelf>()
        for (p in ud.playlists.toList()) {
            if (!hasDone(p.paths)) continue
            DownloadsOverview.lists(listOf(ListSpec(p.id, p.name, "Playlist", art(p.paths), p.paths.toList()))) { m.peek(it) }
                .forEach { out += Shelf(it, Screen.Detail(DetailKind.USER, p.id), p.paths.toList(), p.id) }
        }
        for (g in shownFolderPlaylists(app)) {
            val paths = g.tracks.map { it.path }
            if (!hasDone(paths)) continue
            DownloadsOverview.lists(listOf(ListSpec("folder:" + g.name, g.name, "Playlist", art(paths) ?: g.artKey, paths))) { m.peek(it) }
                .forEach { out += Shelf(it, Screen.Detail(DetailKind.FOLDER, g.name), paths, "folder:" + g.name) }
        }
        val playlists = out.sortedBy { it.list.name.lowercase() }
        val albums = ArrayList<Shelf>()
        for (g in app.library.albums()) {
            val paths = g.tracks.map { it.path }
            if (!hasDone(paths)) continue
            val key = g.tracks.firstOrNull()?.albumKey ?: continue
            DownloadsOverview.lists(listOf(ListSpec(key, g.name, g.tracks.firstOrNull()?.albumArtist ?: "", art(paths) ?: g.artKey, paths)), whole = true) { m.peek(it) }
                .forEach { albums += Shelf(it, Screen.Detail(DetailKind.ALBUM, key), paths, null) }
        }
        playlists to albums.sortedBy { it.list.name.lowercase() }
    }
    fun tracksOf(s: Shelf) = s.paths.mapNotNull { m.peek(it) }.filter { it.state == OfflineState.DONE }.distinctBy { it.key }.map { it.toTrack() }
    fun rowSheet(s: Shelf) {
        nav.sheet = SheetSpec(s.list.name, s.list.detail, listOf(
            SheetItem("Play", Glyph.PLAY) { val t = tracksOf(s); if (t.isNotEmpty()) app.player.play(t, 0, context = s.list.name) },
            SheetItem("Shuffle", Glyph.SHUFFLE) { val t = tracksOf(s); if (t.isNotEmpty()) app.player.play(t, t.indices.random(), true, s.list.name) },
            SheetItem("Remove download", Glyph.CLOSE) {
                nav.sheet = SheetSpec("Remove “${s.list.name}”?", s.list.detail, listOf(
                    SheetItem("Remove", Glyph.CLOSE) { s.keptId?.let { m.setKept(it, false) }; m.remove(s.paths) }, SheetItem("Keep it", Glyph.CHECK) { }))
            },
        ))
    }
    @Composable fun shelfRow(s: Shelf) {
        IpodRow({ nav.push(s.to) }, onLong = { rowSheet(s) }, height = 64.dp,
            leading = { ArtImage(s.list.artKey, Modifier.size(48.dp), thumb = true, corner = 8.dp) },
            trailing = { Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                // plays what is on the phone straight from here: the list's page needs the server for the songs not downloaded
                Box(Modifier.lively(sparks = true).size(44.dp).clip(androidx.compose.foundation.shape.RoundedCornerShape(50)).background(sc.accent).semantics { contentDescription = "Play ${s.list.name}" }
                    .clickable { val t = tracksOf(s); if (t.isNotEmpty()) app.player.play(t, 0, context = s.list.name) }, contentAlignment = Alignment.Center) { GlyphIcon(Glyph.PLAY, Modifier.size(20.dp), androidx.compose.ui.graphics.Color.Black) }
                Box(Modifier.lively().size(44.dp).clip(androidx.compose.foundation.shape.RoundedCornerShape(50)).semantics { contentDescription = "More for ${s.list.name}" }.clickable { rowSheet(s) }, contentAlignment = Alignment.Center) { GlyphIcon(Glyph.MORE, Modifier.size(20.dp), rowDim()) }
            } }) { hi ->
            Column {
                Body(s.list.name, weight = FontWeight.SemiBold, color = if (hi) androidx.compose.ui.graphics.Color.White else sc.onBg)
                KitTxt(s.list.detail, KitStyle.SMALL, ipod = 12.5f, color = rowDim())
            }
        }
    }

    Column(Modifier.fillMaxSize().pageGround()) {
        TopBar("Offline music", nav, showBack = true) { TopAction(Glyph.GEAR, "Offline music settings") { nav.push(Screen.Offline) } }
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
            LazyColumn(Modifier.widthIn(max = 620.dp).fillMaxSize(), contentPadding = PaddingValues(bottom = 30.dp)) {
                item {
                    Card {
                        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Body(DownloadsOverview.storageLine(doneCount, m.usedBytes), weight = FontWeight.SemiBold)
                            Small("These play with no signal. ${OfflineMath.formatBytes(m.freeBytes)} free on the phone", color = sc.onBgDim)
                            DownloadsOverview.progressLine(doneCount, pending, m.waitReason())?.let { Small(it, color = sc.accent) }
                            DownloadsOverview.failedLine(failed)?.let { Small(it, color = sc.onBgDim) }
                        }
                    }
                }
                // waiting for Wi-Fi on mobile data: send what waits now (owner, 3 Dec: a favourite sat at "waiting" and couldn't be got at)
                if (pending > 0 && m.waitReason() == com.ipodemu.library.offline.OfflineManager.WAIT_WIFI)
                    item { Card { OfflineRow("Download now on mobile data") { m.downloadNow() } } }
                // on the Downloads screen itself too: the owner looked for it here, not in the gear's settings
                item { var on by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(app.prefs.offlineAutoFavorites) }
                    Card {
                        OfflineRow("Download liked songs automatically", toggle = on) { app.prefs.offlineAutoFavorites = !on; on = !on; app.offlineSyncSoon() }
                        FavouritesReadyLine()
                    } }
                if (entries.isEmpty()) item { Box(Modifier.fillMaxWidth().padding(24.dp)) { Small("Open an album or a playlist and tap Download, or use a song's menu and choose Download.", color = sc.onBgDim, maxLines = 4) } }
                else item {
                    Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (songs.isNotEmpty()) {
                            DesignChip("Play", false, { app.player.play(songs.map { it.toTrack() }, 0, context = "Offline music") }, icon = Glyph.PLAY)
                            DesignChip("Shuffle", false, { app.player.play(songs.map { it.toTrack() }, songs.indices.random(), true, "Offline music") }, icon = Glyph.SHUFFLE)
                        }
                        if (failed > 0) DesignChip("Try again", false, { m.retryFailed() })
                    }
                }
                if (shelves.first.isNotEmpty()) { item { SectionHeader("Playlists") }; items(shelves.first, key = { "p" + it.list.id }) { shelfRow(it) } }
                if (shelves.second.isNotEmpty()) { item { SectionHeader("Albums") }; items(shelves.second, key = { "a" + it.list.id }) { shelfRow(it) } }
                // songs still to come or that failed, at most a screenful (the top card says how many there are in all)
                if (trouble.isNotEmpty()) {
                    item { SectionHeader(if (trouble.any { it.state == OfflineState.FAILED }) "Not finished" else "On their way") }
                    items(trouble.take(20), key = { "t" + it.key }) { e -> Box(Modifier.fillMaxWidth().glide(this)) { OfflineEntryRow(e, onPlay = { }, onRemove = { askRemove(nav, m, e) }, onRetry = { m.enqueue(listOf(e.toTrack()), e.reason) }) } }
                    if (trouble.size > 20) item { Box(Modifier.fillMaxWidth().padding(16.dp)) { Small("and ${trouble.size - 20} more", color = sc.onBgDim) } }
                }
                if (songs.isNotEmpty()) item { SectionHeader("Songs") }
                items(songs, key = { "s" + it.key }) { e -> Box(Modifier.fillMaxWidth().glide(this)) { OfflineEntryRow(e, onPlay = { play(app, songs, e, "Offline music") }, onRemove = { askRemove(nav, m, e) }) } }
                if (entries.isNotEmpty()) item { Card { OfflineRow("Remove all downloads") { nav.sheet = SheetSpec("Remove all downloads?", DownloadsOverview.storageLine(doneCount, m.usedBytes), listOf(
                    SheetItem("Remove all", Glyph.CLOSE) { m.removeAll() }, SheetItem("Keep them", Glyph.CHECK) { })) } } }
            }
        }
    }
}

private fun play(app: com.ipodemu.App, entries: List<OfflineEntry>, e: OfflineEntry, context: String = "Offline music") {
    val done = entries.filter { it.state == OfflineState.DONE }
    val i = done.indexOfFirst { it.key == e.key }
    if (i < 0) return
    app.player.play(done.map { it.toTrack() }, i, context = context)
}

/** A song's row asks before it goes, as an album's and a playlist's do (22 Dec, 3v2: one tap on a song still waiting took it off the list). */
private fun askRemove(nav: PlayerNav, m: com.ipodemu.library.offline.OfflineManager, e: OfflineEntry) {
    val done = e.state == OfflineState.DONE
    nav.sheet = SheetSpec(if (done) "Remove “${e.title}”?" else "Stop saving “${e.title}”?", if (done) OfflineMath.formatBytes(e.bytes) else null, listOf(
        SheetItem(if (done) "Remove" else "Stop and remove", Glyph.CLOSE) { m.remove(e) }, SheetItem("Keep it", Glyph.CHECK) { }))
}

@Composable
private fun OfflineRow(title: String, value: String? = null, toggle: Boolean? = null, onClick: () -> Unit) {
    IpodRow(onClick, height = 58.dp, trailing = {
        if (toggle != null) SwitchPill(toggle) else if (value != null) Body(value, color = rowDim(), maxLines = 1)
    }) { hi -> Body(title, weight = FontWeight.Medium, color = if (hi) androidx.compose.ui.graphics.Color.White else LocalScheme.current.onBg) }
}

@Composable
private fun OfflineEntryRow(e: OfflineEntry, onPlay: () -> Unit, onRemove: () -> Unit, onRetry: () -> Unit = { }) {
    val sc = LocalScheme.current
    // a tap plays a finished song and tries a failed one again; on one still coming, and with a long press, it asks to remove it
    IpodRow(when (e.state) { OfflineState.DONE -> onPlay; OfflineState.FAILED -> onRetry; else -> onRemove }, onLong = onRemove, height = 64.dp,
        leading = { ArtImage(e.artKey, Modifier.size(44.dp), thumb = true, corner = 6.dp) },
        trailing = {
            val label = when (e.state) {
                OfflineState.DONE -> listOfNotNull(com.ipodemu.library.offline.OfflineQuality.mark(e.kbps), OfflineMath.formatBytes(e.bytes)).joinToString(" · ")
                OfflineState.DOWNLOADING -> "${(e.progress * 100).toInt()} %"
                OfflineState.QUEUED -> "Waiting"
                OfflineState.FAILED -> "Failed"
            }
            Small(label, color = if (e.state == OfflineState.FAILED) sc.accent else rowDim(), maxLines = 1)
        }) { hi ->
        Column {
            Body(e.title, weight = FontWeight.SemiBold, color = if (hi) androidx.compose.ui.graphics.Color.White else sc.onBg)
            KitTxt(OfflineMath.rowDetail(e.state, e.artist, e.album, e.error), KitStyle.SMALL, ipod = 12.5f, color = if (e.state == OfflineState.FAILED && !hi) sc.accent else rowDim())
        }
    }
}

/**
 * The Download button of an album or a playlist page: says Download, then Downloading 3 of 12, then Downloaded. A tap while it is on its way or done offers to remove it.
 * On a playlist ([listId] set) it also keeps the playlist up to date: songs added to it later download too, and songs taken out go again.
 */
@Composable
fun KeepOfflineChip(tracks: List<Track>, nav: PlayerNav, listId: String?, title: String, slot: Modifier? = null, round: Boolean = false) {
    val app = LocalApp.current
    val m = app.offline
    val st = m.keepStatus(tracks)   // reads the downloads' revision, so the label follows their progress
    if (st.kind == KeepStatus.Kind.UNAVAILABLE) return
    val kept = listId != null && m.isKept(listId)
    val reason = if (listId != null) OfflineReason.PLAYLIST else OfflineReason.MANUAL
    fun start() = askQuality(app, nav, tracks.size) { k ->
        if (listId != null) m.setKept(listId, true)
        val n = m.keep(tracks, reason, want = k)
        app.ui.say(if (n > 0) "Saving ${OfflineMath.songs(n)} offline" + (if (listId != null) ". New songs added to “$title” are saved too" else "") else "Already offline")
        if (listId != null) app.offlineSyncSoon()
    }
    val tap = {
        when (st.kind) {
            KeepStatus.Kind.NONE, KeepStatus.Kind.FAILED -> start()
            else -> nav.sheet = SheetSpec(if (st.kind == KeepStatus.Kind.BUSY) "Stop saving “$title”?" else "Remove “$title”?", OfflineMath.songs(st.total) + (if (kept) ". Kept up to date" else ""), listOf(
                SheetItem(if (st.kind == KeepStatus.Kind.BUSY) "Stop and remove" else "Remove", Glyph.CLOSE) {
                    if (listId != null) m.setKept(listId, false)
                    m.forget(tracks)
                },
                SheetItem("Keep it", Glyph.CHECK) { },
            ))
        }
    }
    val icon = if (st.kind == KeepStatus.Kind.DONE) Glyph.CHECK else Glyph.DOWNLOADED
    // one button that morphs (the overhaul, 10 Dec, the upload button): it fills as the songs come, sweeps to the end and pops as it finishes,
    // its width easing to each new word; at rest it is the button it always was
    val phase = DownloadMorph.of(st.kind, st.done)
    // [round]: a full page's 48 dp round (0z, owner 13 Dec: option C); its words are its name, the fill still sweeps as the songs come
    if (round) {
        RoundButton(icon, st.label, { tap() }, Modifier.downloadMorph(phase, st.done, st.total, FullPage.ROUND.dp, FullPage.ROUND_CORNER.dp, LocalScheme.current.accent),
            on = st.kind == KeepStatus.Kind.DONE)
        return
    }
    // [slot]: one of a playlist hero's equal slots (PlaylistLookUi.kt); the hero puts KeepNewSongsSwitch under its row itself
    if (slot != null) {
        val z = kitSizes()
        ToolSlot(st.label, icon, { tap() }, slot.downloadMorph(phase, st.done, st.total, if (Looks.on("playlist")) z.main else z.icon, Kit.rButton, LocalScheme.current.accent),
            on = st.kind == KeepStatus.Kind.DONE)
        return
    }
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        DesignChip(st.label, st.kind == KeepStatus.Kind.DONE, { tap() },
            Modifier.downloadMorph(phase, st.done, st.total, kitSizes().small, Kit.rButtonSmall, LocalScheme.current.accent)
                .then(if (Tweaks.motion) Modifier.animateContentSize(androidx.compose.animation.core.tween(Moves.EASE_MS, easing = MoveEase)) else Modifier), icon = icon)
        if (listId != null) KeepNewSongsSwitch(tracks, listId)
    }
}

/** The tick for "new songs download too" (owner, 1 Nov: it should be an option you can see); on by default when a playlist is downloaded. Shown once it is. */
@Composable
fun KeepNewSongsSwitch(tracks: List<Track>, listId: String) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    val m = app.offline
    val st = m.keepStatus(tracks)
    if (st.kind == KeepStatus.Kind.UNAVAILABLE || st.kind == KeepStatus.Kind.NONE) return
    val kept = m.isKept(listId)
    Row(Modifier.lively().clip(androidx.compose.foundation.shape.RoundedCornerShape(10.dp)).clickable {
        if (kept) m.stopFollowing(listId, tracks) else { m.setKept(listId, true); app.offlineSyncSoon() }
    }.semantics(mergeDescendants = true) { stateDescription = if (kept) "On" else "Off" }.padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        SwitchPill(kept)
        Small("Download new songs added to this playlist", color = sc.onBgDim, maxLines = 2)
    }
}

/** "120 of 140 favourites ready offline, 12 downloading": how many favourites play with no signal (owner, 9 Dec: "…"). */
@Composable
fun FavouritesReadyLine() {
    val app = LocalApp.current
    val sc = LocalScheme.current
    val m = app.offline
    val favRev = app.userData.rev
    val done = m.doneCount; val pending = m.pendingCount
    val favs = androidx.compose.runtime.remember(favRev, app.userData.favorites.size, done, pending, app.library.loaded) { app.favouriteTracks() }
    val r = m.favouritesReady(favs)
    Box(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 12.dp)) {
        Small(com.ipodemu.library.offline.AutoDownloadPlan.readyLine(r) + if (!app.prefs.offlineAutoFavorites && r.ready < r.total) ". Switch this on to keep them all." else "",
            color = if (r.total > 0 && r.ready >= r.total) sc.accent else sc.onBgDim, maxLines = 3)
    }
}

/**
 * 2e1 (owner, 18 Dec: "…"): which quality, every time songs are saved offline, the last
 * pick chosen. The pick is remembered for the next ask and is what liked songs and kept playlists download at. [then] gets the kbps (0: the original).
 * 2e3 (owner, 18 Dec: "…", the DJ panel): the DJ panel's parts, a pill bar of the steps, the picked one's specs
 * under it and a Save pill.
 */
fun askQuality(app: com.ipodemu.App, nav: PlayerNav, count: Int, then: (Int) -> Unit) {
    val songs = com.ipodemu.library.offline.OfflineMath.songs(count)
    nav.sheet = SheetSpec("Save offline", null, emptyList(), icon = Glyph.DOWNLOAD, body = { c ->
        QualityPanel(c, app.prefs.offlineKbps, "Save $songs") { k -> app.prefs.offlineKbps = k; nav.sheet = null; then(k) }
    })
}

/** The Offline music page's Download quality, as the same panel: a tap on a step saves it. */
fun qualitySetting(app: com.ipodemu.App, nav: PlayerNav, changed: () -> Unit) {
    nav.sheet = SheetSpec("Download quality", null, emptyList(), icon = Glyph.DOWNLOAD, body = { c ->
        QualityPanel(c, app.prefs.offlineKbps, null) { k -> app.prefs.offlineKbps = k; changed() }
    })
}

/** The steps as the DJ panel's pill bar (32 to 320 kbps, then the original), the picked one's name and tech specs under it, and with [save] a Save pill. */
@Composable
private fun QualityPanel(c: SheetColours, last: Int, save: String?, onPick: (Int) -> Unit) {
    val steps = com.ipodemu.library.offline.OfflineQuality.entries
    var picked by remember { mutableStateOf(com.ipodemu.library.offline.OfflineQuality.of(last)) }
    val accent = c.accent()
    Column(Modifier.fillMaxWidth().padding(horizontal = 24.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        PopGroup("Quality · kbps", c.dim, Modifier.padding(top = 6.dp))
        PopSegmented(steps.map { if (it.kbps == 0) "Original" else "${it.kbps}" }, steps.indexOf(picked), accent, c.ink, perRow = 4) { i ->
            picked = steps[i]; if (save == null) onPick(picked.kbps)
        }
        Column(Modifier.fillMaxWidth().padding(vertical = 6.dp).semantics(mergeDescendants = true) { }) {
            KitTxt(picked.label, KitStyle.BODY, ipod = 17f, weight = FontWeight.Bold, color = c.ink, maxLines = 2)
            Small(picked.specs, color = c.dim, maxLines = 3)
            Small(picked.says + if (picked.kbps == last) " · picked last time" else "", color = c.dim, maxLines = 3)
        }
        if (save != null) Box(
            Modifier.fillMaxWidth().lively().heightIn(min = 52.dp).clip(androidx.compose.foundation.shape.RoundedCornerShape(16.dp)).background(accent)
                .semantics { role = androidx.compose.ui.semantics.Role.Button; contentDescription = save }.clickable { onPick(picked.kbps) },
            contentAlignment = Alignment.Center,
        ) { KitTxt(save, KitStyle.BODY, ipod = 16f, weight = FontWeight.Bold, color = Color(0xFF1A120C), maxLines = 2, align = TextAlign.Center) }
        Spacer(Modifier.height(12.dp))
    }
}
