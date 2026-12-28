package com.ipodemu.player

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.ipodemu.library.DownloadLogView
import com.ipodemu.library.DownloadRecord
import com.ipodemu.library.FlacieWebClient
import com.ipodemu.library.OpenSourceNames
import com.ipodemu.library.RunningDownload
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** One line of what is running right now (this phone's own downloads and the server's). */
private class RunningLine(val label: String, val kind: String, val startedAt: Long, val message: String, val current: String?, val artKey: String?, val origin: String)


private fun sourceColor(id: String?): Color = when (id) {
    "soulseek" -> Color(0xFF6FE0A0); "lidarr" -> Color(0xFFE6C46A); "ytdl" -> Color(0xFFFF8A8A)
    "archive", "audius", "jamendo" -> Color(0xFF7CC0FF); else -> Color(0xFFFF7A8A)
}

private fun kindText(k: String) = when (k) {
    "Search" -> "You asked for it"; "Autoplay" -> "Fetched ahead for Autoplay"; "Playlist" -> "From a playlist"; "Import" -> "From an import"; "Chart" -> "Daily charts"; else -> k
}

private fun took(ms: Long): String { val s = ms / 1000; return if (ms < 1000) "under a second" else if (s < 90) "$s s" else if (s < 5400) "${s / 60} min" else "${s / 3600} h" }
private fun ago(ms: Long): String { val d = (System.currentTimeMillis() - ms) / 1000; return if (d < 60) "just now" else if (d < 3600) "${d / 60} min ago" else if (d < 86400) "${d / 3600} h ago" else if (d < 172800) "yesterday" else "${d / 86400} days ago" }
private fun clock(ms: Long): String = SimpleDateFormat("d MMM, HH:mm", Locale.getDefault()).format(Date(ms))
private fun clockSec(ms: Long): String = SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(Date(ms))

/**
 * Downloads: what is running now, and the log of everything fetched for this account, kept across restarts, in sections by where it came from
 * (Failed, Soulseek, Lidarr, YouTube and the open sources). Each entry opens to its story (what every source said) and where the file went.
 * It shows this phone's own downloads and, when FLACie Web is set up, the server's (web searches, Autoplay, charts, imports).
 */
@Composable
fun DownloadsScreen() {
    val app = LocalApp.current
    val ui = app.ui
    val lib = app.library
    val sc = LocalScheme.current
    BackHandler { ui.downloadsOpen = false }
    // sources, their stories and file paths are for admins only (owner, 9 Dec), as on the web
    val admin = ui.isAdmin && !ui.guest
    val sections = DownloadLogView.sections(admin)

    val web = remember { FlacieWebClient(app.prefs) }
    var server by remember { mutableStateOf<FlacieWebClient.ServerDownloads?>(null) }
    var tick by remember { mutableStateOf(0L) }
    SeenEffect(Unit) {
        while (true) {
            if (web.available) server = try { withContext(Dispatchers.IO) { web.downloads() } } catch (_: Exception) { server }
            delay(4000)
        }
    }
    SeenEffect(Unit) { while (true) { delay(1000); tick++ } }
    @Suppress("UNUSED_EXPRESSION") tick

    val scope = androidx.compose.runtime.rememberCoroutineScope()
    var pick by remember { mutableStateOf("all") }
    val shown = remember { mutableStateMapOf<String, Int>() }
    val open = remember { mutableStateMapOf<String, Boolean>() }

    val running = (lib.runningDownloads.values.map { RunningLine(it.label, it.kind, it.startedAt, it.message, it.current, it.artKey, "phone") } +
        (server?.running ?: emptyList()).map { RunningLine(it.label, it.kind, it.startedAt, it.message, it.current, it.artKey, "server") }).sortedByDescending { it.startedAt }
    // (the page redraws every second for the running times: the log, up to 2,000 lines and the server's, is sorted and divided only when it changed)
    val phoneLog = lib.downloadLog.all(); val serverLog = server?.log ?: emptyList()
    val by = remember(phoneLog, serverLog, admin) { (phoneLog + serverLog).sortedByDescending { it.finishedAt }.groupBy { DownloadLogView.sectionOf(it, admin) } }

    // ONE APP 1k: a Standard page of the frame (the shared top bar, the tab bar, the mini player); its own header only in the iPod theme's overlay
    val frameNav = LocalPlayerNav.current
    FramePage(frameNav, "Downloads") {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        LazyColumn(Modifier.widthIn(max = 620.dp).fillMaxSize(), contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                if (frameNav == null) Row(verticalAlignment = Alignment.CenterVertically) {
                    IconAction(Glyph.BACK, "Back", { ui.downloadsOpen = false }, tint = Color.White)
                    KitTxt("Download log", KitStyle.SECTION, ipod = 22f, modifier = Modifier.padding(start = 4.dp), color = Color.White, weight = FontWeight.Bold)
                }
            }
            item {
                KitTxt(DownloadLogView.intro(admin, web.available), KitStyle.SMALL, ipod = 13f, color = Color(0xB3FFFFFF), maxLines = 6)
            }
            item {
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    DesignChip("All", pick == "all", { pick = "all" })
                    for ((id, name) in sections) {
                        val n = if (id == "running") running.size else by[id]?.size ?: 0
                        DesignChip("$name $n", pick == id, { pick = id })
                    }
                }
            }
            for ((id, name) in sections) {
                if (pick != "all" && pick != id) continue
                item(key = "h-$id") {
                    val n = if (id == "running") running.size else by[id]?.size ?: 0
                    Row(Modifier.padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                        // the web's section heads (owner, 13 Dec, 1b7: "…"): the name in the serif, its count small beside it
                        Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            KitTxt(name, KitStyle.SECTION, ipod = 24f, color = Color.White, maxLines = 2)
                            MonoLabel("$n", size = 11f, color = Color(0x99FFFFFF))
                        }
                        // Retry all, as on the web's Downloads page (owner, 25 Nov): the server's failed downloads start again
                        if (id == "failed" && web.available && by["failed"].orEmpty().any { it.origin == "server" })
                            GlossPill("Try all again", {
                                app.ui.say("Starting them again…")   // (the press shows before the server has answered, 4u1)
                                scope.launch {
                                    val n2 = try { withContext(Dispatchers.IO) { web.retryAllDownloads() } } catch (_: Exception) { -1 }
                                    app.ui.say(when { n2 < 0 -> "Couldn't reach FLACie Web"; n2 == 0 -> "Nothing to retry"; else -> "Trying $n2 again: they show under Running" })
                                }
                            }, height = 32.dp)
                    }
                }
                if (id == "running") {
                    if (running.isEmpty()) item(key = "e-running") { QuietCard("Nothing is downloading.") }
                    items(running) { r -> RunningCard(r, admin) }
                } else {
                    val rows = by[id] ?: emptyList()
                    if (rows.isEmpty()) item(key = "e-$id") {
                        QuietCard(when (id) { "failed" -> "Nothing failed."; "done" -> "Nothing downloaded yet."; "soulseek" -> "Nothing came from Soulseek yet."; "lidarr" -> "Nothing came from Lidarr yet."; else -> "Nothing came from the Internet Archive, Audius or Jamendo yet." })
                    }
                    val limit = shown[id] ?: 15
                    items(rows.take(limit), key = { "${it.origin}-${it.id}" }) { r ->
                        // a download that finishes or fails glides into its section (the overhaul, 10 Dec: lists that change animate)
                        Box(Modifier.fillMaxWidth().glide(this)) {
                            RecordCard(r, admin, open["${r.origin}-${r.id}"] == true) { open["${r.origin}-${r.id}"] = open["${r.origin}-${r.id}"] != true }
                        }
                    }
                    if (rows.size > limit) item(key = "m-$id") { GlossPill("Show more (${rows.size - limit} older)", { shown[id] = limit + 25 }, height = 36.dp) }
                }
            }
            item { Box(Modifier.size(24.dp)) }
        }
    }
    }
}

@Composable
private fun SourceTag(id: String?, failed: Boolean = false) {
    val c = if (failed) Color(0xFFFF7A8A) else sourceColor(id)
    Box(Modifier.clip(RoundedCornerShape(50)).background(c.copy(alpha = 0.16f)).padding(horizontal = 9.dp, vertical = 4.dp)) {
        KitTxt(if (failed) "Failed" else OpenSourceNames.of(id), KitStyle.SMALL, ipod = 11f, color = c, weight = FontWeight.SemiBold)
    }
}

@Composable
private fun RunningCard(r: RunningLine, admin: Boolean) {
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Palette.surface).padding(12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        FillingCover(r.artKey, DownloadLogView.share(r.message), Modifier.size(44.dp), 8.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Body(r.label, weight = FontWeight.SemiBold, maxLines = 1)
            Small(DownloadLogView.runningMessage(r.message, admin), color = Color(0xCCFFFFFF), maxLines = 2)
            KitTxt((r.current?.takeIf { admin }?.let { "Working on ${OpenSourceNames.of(it)} · " } ?: "") + "${kindText(r.kind)} · ${took(System.currentTimeMillis() - r.startedAt)} so far" + if (r.origin == "server") " · on the server" else "", KitStyle.SMALL, ipod = 11.5f, color = Color(0x99FFFFFF), maxLines = 2)
        }
        if (r.current != null && admin) SourceTag(r.current)
    }
}

@Composable
private fun RecordCard(r: DownloadRecord, admin: Boolean, open: Boolean, toggle: () -> Unit) {
    Column(Modifier.lively().fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Palette.surface).clickable { toggle() }.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            ArtImage(r.artKey, Modifier.size(44.dp), thumb = true, corner = 8.dp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Body(r.label, weight = FontWeight.SemiBold, maxLines = 1)
                Small(DownloadLogView.message(r, admin), color = if (r.done) Color(0xCCFFFFFF) else Color(0xFFFF7A8A), maxLines = 2)
                KitTxt("${kindText(r.kind)} · ${clock(r.finishedAt)} (${ago(r.finishedAt)}) · took ${took(r.finishedAt - r.startedAt)}" + if (r.origin == "server") " · on the server" else "", KitStyle.SMALL, ipod = 11.5f, color = Color(0x99FFFFFF), maxLines = 3)
            }
            if (admin || !r.done) SourceTag(r.source, failed = !r.done)
        }
        if (open && DownloadLogView.showsSources(admin)) {
            Column(Modifier.padding(start = 56.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                for (t in r.trail) {
                    KitTxt("${clockSec(t.at)}  " + (t.source?.takeIf { !t.text.startsWith(OpenSourceNames.of(it), ignoreCase = true) }?.let { OpenSourceNames.of(it) + ": " } ?: "") + t.text, KitStyle.SMALL, ipod = 12.5f, color = if (t.miss) Color(0x80FFFFFF) else Color(0xB3FFFFFF), maxLines = 3)
                }
                if (r.file != null) KitTxt("Saved as ${r.file}", KitStyle.SMALL, ipod = 12f, color = Color(0x99FFFFFF), maxLines = 4)
                else if (r.done) KitTxt("Filed by Lidarr into your library; it shows up after the next Jellyfin scan.", KitStyle.SMALL, ipod = 12f, color = Color(0x99FFFFFF), maxLines = 3)
            }
        }
    }
}

/** An empty section's note in a rounded card, as the web's Downloads sections. */
@Composable
private fun QuietCard(text: String) {
    Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(Color(0x0FFFFFFF)).padding(horizontal = 16.dp, vertical = 16.dp)) {
        KitTxt(text, KitStyle.SMALL, ipod = 14f, color = Color(0xB3FFFFFF), maxLines = 4)
    }
}

/**
 * One line above the mini player while anything is downloading: the song and how far it has got, or how many are left to save for offline
 * ([com.ipodemu.library.DownloadActivity]). A tap opens the download log, or Offline music when only offline saving is going on.
 * Looked at once a second (the downloads' own maps are not Compose state); nothing is drawn when all is quiet.
 */
@Composable
fun DownloadActivityBar(onOpenOffline: () -> Unit) {
    val app = com.ipodemu.player.LocalApp.current
    val sc = LocalScheme.current
    var state by remember { mutableStateOf<Pair<String, Boolean>?>(null) }
    SeenEffect(Unit) {
        while (true) {
            val fetching = app.library.runningDownloads.values.sortedBy { it.startedAt }.map { it.label to it.message }
            val m = app.offline
            val left = try { m.pendingCount } catch (_: Exception) { 0 }
            val pc = if (left > 0) m.entries.firstOrNull { it.state == com.ipodemu.library.offline.OfflineState.DOWNLOADING }?.let { (it.progress * 100).toInt() } ?: -1 else -1
            val admin = app.ui.isAdmin && !app.ui.guest
            state = com.ipodemu.library.DownloadActivity.line(fetching, left, pc, admin)?.let { it to (admin && fetching.isNotEmpty()) }
            delay(1000)
        }
    }
    val (text, fetching) = state ?: return
    Row(
        Modifier.lively().padding(horizontal = 12.dp, vertical = 4.dp).fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(sc.card)
            .clickable { if (fetching) app.ui.downloadsOpen = true else onOpenOffline() }.padding(horizontal = 16.dp, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        GlyphIcon(Glyph.DOWNLOAD, Modifier.size(16.dp), sc.accent)
        Small(text, Modifier.weight(1f), weight = FontWeight.Medium, color = sc.onBg, maxLines = 1)
        Small("See", weight = FontWeight.SemiBold, color = sc.accent)
    }
}
