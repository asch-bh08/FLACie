package com.ipodemu.player

import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.ipodemu.library.ApplyResult
import com.ipodemu.library.IpodTrack
import com.ipodemu.library.SyncDevice
import com.ipodemu.library.SyncEditClient
import com.ipodemu.library.SyncStaging
import kotlinx.coroutines.launch

/**
 * Sync mode: browse and edit a real iPod plugged into the PC running ipodsync (IpodSync.Web). Nothing touches the
 * device while you edit -- changes are staged here, then Review runs them through ipodsync as a dry run (every
 * check the real write would do), and only an explicit "Write to iPod" + confirmation commits them. ipodsync backs
 * the iPod's database up first and restores it automatically if any post-write check fails.
 */
@Composable
fun SyncModeScreen() {
    val app = LocalApp.current
    val ui = app.ui
    val sc = LocalScheme.current
    val scope = rememberCoroutineScope()
    var host by remember { mutableStateOf(app.prefs.syncHost.takeIf { it != "127.0.0.1:5071" } ?: "") }
    val ctx = androidx.compose.ui.platform.LocalContext.current
    // where the iPod is: this device's USB port (the engine built into this app) or a PC running ipodsync
    var link by remember { mutableStateOf<com.ipodemu.library.IpodLink?>(null) }
    var devices by remember { mutableStateOf<List<SyncDevice>?>(null) }
    var device by remember { mutableStateOf<SyncDevice?>(null) }
    var staging by remember { mutableStateOf<SyncStaging?>(null) }
    var rev by remember { mutableIntStateOf(0) }   // bumped on every staged edit
    var status by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var tab by remember { mutableIntStateOf(0) }
    var editTrack by remember { mutableStateOf<IpodTrack?>(null) }
    var openPlaylist by remember { mutableStateOf<SyncStaging.WorkPlaylist?>(null) }
    var reviewing by remember { mutableStateOf(false) }

    fun findDevices(l: com.ipodemu.library.IpodLink) {
        link = l; devices = null
        val local = l is com.ipodemu.library.EngineLink
        if (!local) app.prefs.syncHost = l.label
        busy = true; status = if (local) "Looking for an iPod plugged into this device…" else "Looking for iPods on ${l.label}…"
        scope.launch {
            try {
                devices = l.devices()
                status = if (devices.isNullOrEmpty()) (if (local) "No iPod found. Plug it in over USB (it should appear as USB storage), then try again." else "No iPod connected to that PC") else null
            } catch (e: Exception) { status = if (local) "Couldn't look for the iPod: ${e.message}" else "Can't reach FLACie for Windows at ${l.label}: ${e.message}" }
            finally { busy = false }
        }
    }
    fun useThisDevice() {
        if (!com.ipodemu.library.IpodEngine.available) { status = "The built-in iPod engine isn't available on this device's processor (it needs 64-bit ARM)."; return }
        findDevices(com.ipodemu.library.EngineLink(ctx))
    }
    fun load(d: SyncDevice) {
        val l = link ?: return
        busy = true; status = "Reading ${d.volumeLabel ?: d.rootPath}…"
        scope.launch {
            try { val db = l.load(d.rootPath); staging = SyncStaging(db); device = d; status = null; rev++}
            catch (e: Exception) { status = "Couldn't read the iPod: ${e.message}" }
            finally { busy = false }
        }
    }
    // coming back from the "All files access" settings screen: look again
    val lifecycle = androidx.compose.ui.platform.LocalLifecycleOwner.current
    androidx.compose.runtime.DisposableEffect(lifecycle) {
        val obs = androidx.lifecycle.LifecycleEventObserver { _, e ->
            val l = link
            if (e == androidx.lifecycle.Lifecycle.Event.ON_RESUME && l is com.ipodemu.library.EngineLink && staging == null) findDevices(l)
        }
        lifecycle.lifecycle.addObserver(obs); onDispose { lifecycle.lifecycle.removeObserver(obs) }
    }

    val pending = remember(staging, rev) { staging?.ops()?.length() ?: 0 }
    BackHandler(enabled = editTrack != null || openPlaylist != null || reviewing) { editTrack = null; if (reviewing) reviewing = false else openPlaylist = null }

    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize()) {
            ModernTopBar(openPlaylist?.name ?: "Sync mode", openPlaylist?.let { { openPlaylist = null } }) {
                GlossPill("Exit", {
                    if (pending == 0) ui.changeTheme(0) else status = "You have $pending unsaved change(s). Write or discard them first."
                }, height = 36.dp)
            }
            val st = staging
            if (st == null || device == null) {
                // ---- connect ------------------------------------------------------------------------------
                Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).imePadding().padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    KitTxt("Edit an iPod: rename songs, rate them, and build or reorder playlists. Changes are only written after you review and confirm them, and the iPod's database is backed up first.", KitStyle.SMALL, ipod = 14f, color = sc.onBgDim, maxLines = 6)
                    // no PC, no Wi-Fi: the iPod on this device's USB port, through ipodsync's engine built into this app
                    if (com.ipodemu.library.IpodEngine.available) GlossPill(if (busy && link is com.ipodemu.library.EngineLink) "Looking…" else "iPod plugged into this device (USB)", { useThisDevice() }, icon = Glyph.IPOD, primary = true)
                    if (link is com.ipodemu.library.EngineLink) devices?.forEach { d -> DeviceRow(d, onOpen = {
                        if (d.rootPath == com.ipodemu.library.EngineLink.NEEDS_ACCESS) ctx.startActivity(com.ipodemu.library.EngineLink.allFilesAccessIntent(ctx)) else load(d)
                    }) }
                    if (link is com.ipodemu.library.EngineLink && devices?.none { it.needsUserAction } == true) {
                        // an iPod folder that isn't mounted as a volume (a copy or backup of one)
                        var localPath by remember { mutableStateOf("") }
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            Box(Modifier.weight(1f)) { SyncField("Or an iPod folder on this device", localPath, { localPath = it }, "/sdcard/…", uri = true) }
                            GlossPill("Open", { if (localPath.isNotBlank()) load(SyncDevice(localPath.trim(), null, true)) }, height = 44.dp)
                        }
                    }
                    KitTxt("Or an iPod plugged into a PC running FLACie for Windows:", KitStyle.SMALL, ipod = 13f, color = sc.onBgDim)
                    SyncField("PC address (host:port)", host, { host = it }, "my-pc:5070", uri = true)
                    GlossPill(if (busy && link is com.ipodemu.library.HttpLink) "Looking…" else "Find iPods on that PC", { if (host.isNotBlank()) findDevices(com.ipodemu.library.HttpLink(host.trim())) })
                    if (link is com.ipodemu.library.HttpLink) {
                        devices?.forEach { d -> DeviceRow(d, onOpen = { load(d) }) }
                        // for when detection misses the iPod (or to open a copy of one): its drive or folder on that PC
                        var manual by remember { mutableStateOf("") }
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            Box(Modifier.weight(1f)) { SyncField("Or the iPod's drive on that PC", manual, { manual = it }, "G:\\", uri = true) }
                            GlossPill("Open", { if (manual.isNotBlank()) load(SyncDevice(manual.trim(), null, true)) }, height = 44.dp)
                        }
                    }
                    status?.let { KitTxt(it, KitStyle.SMALL, ipod = 14f, color = sc.onBgDim, maxLines = 3) }
                }
                return@Column
            }
            val pl = openPlaylist
            if (pl != null) Box(Modifier.weight(1f)) {
                PlaylistEditor(st, pl, onChange = { rev++ }, onClose = { openPlaylist = null })
            } else Column(Modifier.weight(1f)) {
                Row(Modifier.padding(horizontal = 16.dp, vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    GlossPill("Songs (${st.tracks.size})", { tab = 0 }, height = 36.dp, primary = tab == 0)
                    GlossPill("Playlists (${st.playlists.count { !it.deleted }})", { tab = 1 }, height = 36.dp, primary = tab == 1)
                    if (link?.canMaintain == true) {
                        GlossPill("Health", { tab = 2 }, height = 36.dp, primary = tab == 2)
                        GlossPill("Backups", { tab = 3 }, height = 36.dp, primary = tab == 3)
                    }
                    Box(Modifier.weight(1f))
                    KitTxt(device?.volumeLabel ?: device?.rootPath ?: "", KitStyle.SMALL, ipod = 13f, color = sc.onBgDim)
                }
                if (tab == 0) SongsTab(st, rev, onEdit = { editTrack = it }, onRate = { t, s -> st.tracks[t.id] = t.copy(stars = s); rev++ })
                else if (tab == 2 && link != null && device != null) HealthTab(link!!, device!!.rootPath)
                else if (tab == 3 && link != null) BackupsTab(link!!)
                else PlaylistsTab(st, rev, onOpen = { openPlaylist = it }, onCreate = { name -> val p = SyncStaging.WorkPlaylist(null, name, ArrayList(), false, false); st.playlists.add(0, p); rev++; openPlaylist = p })
            }
            status?.let { KitTxt(it, KitStyle.SMALL, ipod = 13f, modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp), color = sc.onBgDim, maxLines = 2) }
            if (pending > 0) Row(
                Modifier.fillMaxWidth().padding(12.dp).clip(RoundedCornerShape(14.dp)).background(Color(0x22FFFFFF)).padding(horizontal = 16.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                KitTxt("$pending change${if (pending == 1) "" else "s"} staged, nothing written yet", KitStyle.SMALL, ipod = 14f, modifier = Modifier.weight(1f), maxLines = 2)
                GlossPill("Discard", { staging = SyncStaging(st.base); openPlaylist = null; rev++ }, height = 38.dp)
                GlossPill("Review", { reviewing = true }, height = 38.dp, primary = true)
            }
        }
        editTrack?.let { t -> TrackEditDialog(t, onDone = { edited -> staging?.tracks?.set(t.id, edited); rev++; editTrack = null }, onDismiss = { editTrack = null }) }
        if (reviewing && staging != null && device != null) ReviewScreen(link!!, device!!, staging!!, onClose = { reviewing = false }, onWritten = {
            reviewing = false; openPlaylist = null; load(device!!); status = it
        })
    }
}

@Composable
private fun SongsTab(st: SyncStaging, rev: Int, onEdit: (IpodTrack) -> Unit, onRate: (IpodTrack, Int) -> Unit) {
    var q by remember { mutableStateOf("") }
    val list = remember(rev, q) { st.tracks.values.filter { q.isBlank() || it.title.contains(q, true) || it.artist.contains(q, true) || it.album.contains(q, true) }.sortedBy { sortKey(it.title) } }
    Column(Modifier.fillMaxSize()) {
        Box(Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) { SyncField(null, q, { q = it }, "Search songs on the iPod") }
        LazyColumn(Modifier.weight(1f), contentPadding = PaddingValues(bottom = 12.dp)) {
            items(list, key = { it.id }) { t ->
                val changed = st.base.tracks.firstOrNull { it.id == t.id } != t
                IpodRow({ onEdit(t) }, height = 64.dp, trailing = { Stars(t.stars) { onRate(t, it) } }) {
                    Column {
                        KitTxt((if (changed) "● " else "") + t.title, KitStyle.BODY, ipod = 16f, weight = FontWeight.Medium)
                        KitTxt(listOf(t.artist, t.album).filter { it.isNotEmpty() }.joinToString(" - "), KitStyle.SMALL, ipod = 13f, color = rowDim())
                    }
                }
            }
        }
    }
}

private fun sortKey(s: String) = com.ipodemu.library.sortKey(s)

/** Device health: what this iPod is, whether this app can write to it, and the read-only checks of its databases, signatures and artwork. */
@Composable
private fun HealthTab(link: com.ipodemu.library.IpodLink, root: String) {
    val sc = LocalScheme.current
    var info by remember(root) { mutableStateOf<com.ipodemu.library.HealthInfo?>(null) }
    var error by remember(root) { mutableStateOf<String?>(null) }
    var checking by remember(root) { mutableStateOf(true) }
    LaunchedEffect(root) {
        checking = true
        try { info = link.health(root); error = null } catch (e: Exception) { error = e.message ?: "The check failed" }
        checking = false
    }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (checking) KitTxt("Checking the iPod (nothing is written)…", KitStyle.SMALL, ipod = 14f, color = sc.onBgDim, maxLines = 3)
        error?.let { KitTxt(it, KitStyle.SMALL, ipod = 14f, color = Color(0xFFFFB0B0), maxLines = 5) }
        info?.let { h ->
            KitTxt(h.model ?: "iPod", KitStyle.SECTION, ipod = 20f, weight = FontWeight.Bold, maxLines = 2)
            KitTxt(h.summary, KitStyle.SMALL, ipod = 14f, color = sc.onBgDim, maxLines = 6)
            HealthRow("Songs and playlists", "${h.tracks} songs, ${h.playlists} playlists", null)
            if (h.totalBytes > 0) HealthRow("Space", "${fmtBytes(h.freeBytes)} free of ${fmtBytes(h.totalBytes)}", null)
            HealthRow("Signatures", h.signatures.second, h.signatures.first)
            HealthRow("Databases", h.databases.second, h.databases.first)
            HealthRow("Artwork", h.artwork.second, h.artwork.first)
            HealthRow("Writing", if (h.canWrite) "Supported: every write is backed up, verified and undone if a check fails" else "Not supported for this iPod; reading only", h.canWrite)
            h.notes.forEach { KitTxt(it, KitStyle.SMALL, ipod = 13f, color = sc.onBgDim, maxLines = 6) }
        }
    }
}

@Composable
private fun HealthRow(title: String, detail: String, ok: Boolean?) {
    val sc = LocalScheme.current
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Color(0x14FFFFFF)).padding(16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(12.dp).clip(RoundedCornerShape(6.dp)).background(when (ok) { true -> Color(0xFF6FD6A3); false -> Color(0xFFFF7A8A); null -> Color(0x55FFFFFF) }))
        Column(Modifier.weight(1f)) {
            KitTxt(title, KitStyle.BODY, ipod = 15f, weight = FontWeight.SemiBold)
            KitTxt(detail, KitStyle.SMALL, ipod = 13f, color = sc.onBgDim, maxLines = 5)
        }
    }
}

private fun fmtBytes(b: Long) = if (b >= 1L shl 30) String.format(java.util.Locale.US, "%.1f GB", b / (1L shl 30).toDouble()) else String.format(java.util.Locale.US, "%d MB", b shr 20)

/** The backups made before every write, newest first, with how each write ended. */
@Composable
private fun BackupsTab(link: com.ipodemu.library.IpodLink) {
    val sc = LocalScheme.current
    var items by remember { mutableStateOf<List<com.ipodemu.library.BackupItem>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) { try { items = link.backups() } catch (e: Exception) { error = e.message ?: "Could not read the backups" } }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        KitTxt("Before every write the iPod database is copied here, and put back automatically if a check after the write fails.", KitStyle.SMALL, ipod = 13f, color = sc.onBgDim, maxLines = 4)
        error?.let { KitTxt(it, KitStyle.SMALL, ipod = 14f, color = Color(0xFFFFB0B0), maxLines = 4) }
        val list = items
        if (list == null && error == null) BusyLine("Looking", color = sc.onBgDim, ipod = 14f)
        if (list != null && list.isEmpty()) KitTxt("No backups yet. The first write makes one.", KitStyle.SMALL, ipod = 14f, color = sc.onBgDim)
        list?.forEach { b ->
            val date = java.text.SimpleDateFormat("d MMM yyyy, HH:mm", java.util.Locale.getDefault()).format(java.util.Date(b.createdMs))
            HealthRow(b.kind + " · " + date, (b.outcome ?: "No write log") + if (b.hasArtwork) " · with artwork" else "", b.outcome?.startsWith("Write verified"))
        }
    }
}

/** Five tappable stars; tapping the current rating clears it. */
@Composable
private fun Stars(stars: Int, onSet: (Int) -> Unit) {
    val sc = LocalScheme.current
    Row {
        for (i in 1..5) Box(Modifier.lively().size(40.dp).semantics { contentDescription = "$i star${if (i == 1) "" else "s"}" }.clickable { onSet(if (stars == i) 0 else i) }, contentAlignment = Alignment.Center) {
            GlyphIcon(Glyph.STAR, Modifier.size(18.dp), if (i <= stars) sc.accent else sc.onBg.copy(alpha = .22f))
        }
    }
}

@Composable
private fun PlaylistsTab(st: SyncStaging, rev: Int, onOpen: (SyncStaging.WorkPlaylist) -> Unit, onCreate: (String) -> Unit) {
    var newName by remember { mutableStateOf("") }
    val lists = remember(rev) { st.playlists.filter { !it.deleted } }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 12.dp)) {
        item {
            Row(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Box(Modifier.weight(1f)) { SyncField(null, newName, { newName = it }, "New playlist name") }
                GlossPill("Create", { if (newName.isNotBlank()) { onCreate(newName.trim()); newName = "" } }, height = 44.dp, primary = true)
            }
        }
        items(lists, key = { System.identityHashCode(it) }) { p ->
            IpodRow({ onOpen(p) }, height = 60.dp, leading = { IconTile(Glyph.LIST, size = 40.dp) }, trailing = { CountChevron(p.ids.size) }) {
                Column {
                    KitTxt(p.name, KitStyle.BODY, ipod = 16f, weight = FontWeight.Medium)
                    val tag = when { p.isNew -> "New"; p.smart -> "Smart playlist (read-only)"; p.podcast -> "Podcasts (read-only)"; p.name != p.origName -> "Renamed from ${p.origName}"; else -> null }
                    if (tag != null) KitTxt(tag, KitStyle.LABEL, ipod = 12f, color = rowDim())
                }
            }
        }
    }
}

@Composable
private fun PlaylistEditor(st: SyncStaging, p: SyncStaging.WorkPlaylist, onChange: () -> Unit, onClose: () -> Unit) {
    val sc = LocalScheme.current
    var name by remember(p) { mutableStateOf(p.name) }
    var adding by remember { mutableStateOf(false) }
    var local by remember { mutableIntStateOf(0) }
    @Suppress("UNUSED_EXPRESSION") local
    fun changed() { local++; onChange() }
    if (!p.editable) {
        KitTxt("Smart and podcast playlists are managed by their rules on the iPod, so they can't be edited here.", KitStyle.SMALL, ipod = 14f, modifier = Modifier.padding(16.dp), color = sc.onBgDim, maxLines = 3)
    }
    Column(Modifier.fillMaxSize()) {
        if (p.editable) Row(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(Modifier.weight(1f)) { SyncField(null, name, { name = it; if (it.isNotBlank()) { p.name = it.trim(); onChange() } }, "Playlist name") }
            GlossPill("Add songs", { adding = true }, height = 44.dp, primary = true)
            GlossPill("Delete", { p.deleted = true; onChange(); onClose() }, height = 44.dp)
        }
        LazyColumn(Modifier.weight(1f), contentPadding = PaddingValues(bottom = 12.dp)) {
            itemsIndexed(p.ids.toList(), key = { i, id -> "$i-$id" }) { i, id ->
                val t = st.tracks[id]
                IpodRow({}, height = 58.dp, leading = { KitTxt("${i + 1}", KitStyle.SMALL, ipod = 13f, modifier = Modifier.widthIn(min = 24.dp), color = rowDim()) }, trailing = {
                    if (p.editable) Row {
                        Box(Modifier.lively().size(40.dp).semantics { contentDescription = "Move up" }.clickable { if (i > 0) { p.ids.add(i - 1, p.ids.removeAt(i)); changed() } }, contentAlignment = Alignment.Center) {
                            GlyphIcon(Glyph.DOWN, Modifier.size(20.dp).graphicsLayer { rotationZ = 180f }, if (i > 0) sc.onBg else sc.onBg.copy(alpha = .2f))
                        }
                        Box(Modifier.lively().size(40.dp).semantics { contentDescription = "Move down" }.clickable { if (i < p.ids.lastIndex) { p.ids.add(i + 1, p.ids.removeAt(i)); changed() } }, contentAlignment = Alignment.Center) {
                            GlyphIcon(Glyph.DOWN, Modifier.size(20.dp), if (i < p.ids.lastIndex) sc.onBg else sc.onBg.copy(alpha = .2f))
                        }
                        IconAction(Glyph.CLOSE, "Remove", { p.ids.removeAt(i); changed() }, size = 40.dp)
                    }
                }) {
                    Column { KitTxt(t?.title ?: "#$id", KitStyle.BODY, ipod = 15f); KitTxt(t?.artist ?: "", KitStyle.SMALL, ipod = 12f, color = rowDim()) }
                }
            }
        }
    }
    if (adding) AddSongsDialog(st, p, onAdd = { p.ids.add(it); changed() }, onDismiss = { adding = false })
}

@Composable
private fun AddSongsDialog(st: SyncStaging, p: SyncStaging.WorkPlaylist, onAdd: (Long) -> Unit, onDismiss: () -> Unit) {
    var q by remember { mutableStateOf("") }
    val list = remember(q) { st.tracks.values.filter { q.isBlank() || it.title.contains(q, true) || it.artist.contains(q, true) }.sortedBy { sortKey(it.title) }.take(300) }
    val pop = rememberPopMove(onDismiss)
    DialogFrame("Add songs to ${p.name}", pop) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.weight(1f)) { SyncField(null, q, { q = it }, "Search songs on the iPod") }
            GlossPill("Done", pop.close, height = 44.dp, primary = true)
        }
        LazyColumn(Modifier.fillMaxWidth().heightIn(max = 240.dp)) {   // capped so Done stays on screen on short (square) screens
            items(list, key = { it.id }) { t ->
                val inList = t.id in p.ids
                IpodRow({ if (!inList) onAdd(t.id) }, height = 56.dp, trailing = { GlyphIcon(if (inList) Glyph.CHECK else Glyph.PLUS, Modifier.size(20.dp), rowDim()) }) {
                    Column { KitTxt(t.title, KitStyle.BODY, ipod = 15f); KitTxt(t.artist, KitStyle.SMALL, ipod = 12f, color = rowDim()) }
                }
            }
        }
    }
}

@Composable
private fun TrackEditDialog(t: IpodTrack, onDone: (IpodTrack) -> Unit, onDismiss: () -> Unit) {
    var title by remember { mutableStateOf(t.title) }
    var artist by remember { mutableStateOf(t.artist) }
    var album by remember { mutableStateOf(t.album) }
    var stars by remember { mutableIntStateOf(t.stars) }
    val pop = rememberPopMove(onDismiss)
    DialogFrame("Edit song", pop) {
        SyncField("Title", title, { title = it }, "")
        SyncField("Artist", artist, { artist = it }, "")
        SyncField("Album", album, { album = it }, "")
        Stars(stars) { stars = it }
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            GlossPill("Cancel", pop.close)
            GlossPill("Stage change", { onDone(t.copy(title = title.trim().ifEmpty { t.title }, artist = artist.trim(), album = album.trim(), stars = stars)) }, primary = true)
        }
    }
}

/** Dry run -> results -> explicit confirmation -> write. Nothing reaches the iPod before the last step. */
@Composable
private fun ReviewScreen(link: com.ipodemu.library.IpodLink, device: SyncDevice, st: SyncStaging, onClose: () -> Unit, onWritten: (String) -> Unit) {
    val sc = LocalScheme.current
    val app = LocalApp.current
    val scope = rememberCoroutineScope()
    val changeSet = remember { st.changeSet() }
    var dry by remember { mutableStateOf<ApplyResult?>(null) }
    var result by remember { mutableStateOf<ApplyResult?>(null) }
    var confirm by remember { mutableStateOf(false) }
    var writing by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        dry = try { link.apply(device.rootPath, changeSet, commit = false, confirmToken = null) }
        catch (e: Exception) { ApplyResult(true, false, false, false, null, emptyList(), emptyList(), emptyList(), null, e.message ?: "Couldn't reach FLACie for Windows") }
    }
    Box(Modifier.fillMaxSize().background(Color(0xFF0B0B0D)).pointerInput(Unit) { detectTapGestures { } }) {
        Column(Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconAction(Glyph.BACK, "Back", onClose)
                KitTxt("Review changes", KitStyle.SECTION, ipod = 22f, weight = FontWeight.Bold)
            }
            val r = result ?: dry
            when {
                r == null -> KitTxt("Checking every change against the iPod's database (dry run, nothing is written)…", KitStyle.SMALL, ipod = 14f, color = sc.onBgDim, maxLines = 3)
                else -> {
                    val headline = when {
                        result?.written == true -> "Written to the iPod and verified. Backup: ${result?.backupDir ?: "-"}"
                        result?.restored == true -> "The write failed a check, so the iPod's database was restored from the backup. Nothing changed."
                        result != null -> "Not written: ${result?.error ?: "a check failed"}"
                        r.ok -> "Dry run passed. The iPod's database will be backed up before writing."
                        else -> "Dry run did not pass${r.error?.let { ": $it" } ?: ""}. Nothing can be written."
                    }
                    KitTxt(headline, KitStyle.BODY, ipod = 15f, color = if (result?.written == true || (result == null && r.ok)) Color(0xFF7CE0A0) else Color(0xFFFFB0B0), weight = FontWeight.SemiBold, maxLines = 4)
                    LazyColumn(Modifier.weight(1f)) {
                        items(r.ops) { o -> KitTxt((if (o.ok) "✓ " else "✗ ") + o.detail, KitStyle.SMALL, ipod = 14f, modifier = Modifier.padding(vertical = 4.dp), color = if (o.ok) sc.onBg else Color(0xFFFFB0B0), maxLines = 3) }
                        items(r.problems) { KitTxt("! $it", KitStyle.SMALL, ipod = 13f, modifier = Modifier.padding(vertical = 4.dp), color = Color(0xFFFFB0B0), maxLines = 4) }
                        if (!r.ok || result != null) items(r.log.takeLast(12)) { KitTxt(it, KitStyle.SMALL, ipod = 11f, color = sc.onBgDim, maxLines = 3) }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        if (result?.written == true) GlossPill("Done", { onWritten("Wrote ${r.ops.size} change(s) to the iPod") }, primary = true)
                        else {
                            GlossPill("Back to editing", onClose)
                            if (result == null && r.ok && r.confirmToken != null) GlossPill(if (writing) "Writing…" else "Write to iPod", { if (!writing) confirm = true }, primary = true)
                        }
                    }
                }
            }
        }
        if (confirm) { val pop = rememberPopMove { confirm = false }; DialogFrame("Write to ${device.volumeLabel ?: device.rootPath}?", pop) {
            KitTxt("${changeSet.getJSONArray("ops").length()} change(s) will be written to the iPod. Its database is backed up first, everything is checked after writing, and the backup is put back automatically if any check fails.", KitStyle.SMALL, ipod = 14f, maxLines = 6)
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                GlossPill("Cancel", pop.close)
                GlossPill("Write", {
                    confirm = false; writing = true
                    scope.launch {
                        result = try { link.apply(device.rootPath, changeSet, commit = true, confirmToken = dry?.confirmToken) }
                        catch (e: Exception) { ApplyResult(false, false, false, false, null, emptyList(), emptyList(), emptyList(), null, e.message) }
                        writing = false
                    }
                }, primary = true)
            }
        } }
    }
}

@Composable
private fun DialogFrame(title: String, pop: PopMove, content: @Composable () -> Unit) {
    Box(Modifier.fillMaxSize().drawBehind { drawRect(Color.Black.copy(alpha = .67f * pop.u.value)) }.imePadding().pointerInput(Unit) { detectTapGestures { pop.close() } }, contentAlignment = Alignment.Center) {
        Column(
            Modifier.padding(16.dp).widthIn(max = 520.dp).fillMaxWidth().unfold(title, pop.u).clip(RoundedCornerShape(20.dp)).background(Color(0xFF1C1C22))
                .pointerInput(Unit) { detectTapGestures { } }.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            KitTxt(title, KitStyle.BODY, ipod = 19f, weight = FontWeight.Bold, maxLines = 2)
            content()
        }
    }
}

@Composable
private fun SyncField(label: String?, value: String, onChange: (String) -> Unit, hint: String, uri: Boolean = false) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        if (label != null) KitTxt(label, KitStyle.SMALL, ipod = 12f, color = Color(0x99FFFFFF))
        Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Color(0x22FFFFFF)).padding(horizontal = 16.dp, vertical = 12.dp)) {
            if (value.isEmpty() && hint.isNotEmpty()) KitTxt(hint, KitStyle.BODY, ipod = 15f, color = Color(0x66FFFFFF))
            BasicTextField(value, onChange, singleLine = true, cursorBrush = SolidColor(Color.White), textStyle = TextStyle(fontFamily = DesignFonts.sans, color = Color.White, fontSize = 15.sp),
                keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(autoCorrect = false, keyboardType = if (uri) androidx.compose.ui.text.input.KeyboardType.Uri else androidx.compose.ui.text.input.KeyboardType.Text), modifier = Modifier.fillMaxWidth())   // hosts, drive paths and song titles must not be "corrected"
        }
    }
}

@Composable
private fun DeviceRow(d: SyncDevice, onOpen: () -> Unit) {
    IpodRow(onOpen, height = if (d.needsUserAction) 84.dp else 60.dp, leading = { IconTile(Glyph.IPOD, size = 40.dp) }, trailing = { GlyphIcon(Glyph.CHEVRON, Modifier.size(18.dp), rowDim()) }) {
        if (d.needsUserAction) Column { KitTxt("Allow access", KitStyle.BODY, ipod = 16f, weight = FontWeight.SemiBold); KitTxt(d.volumeLabel ?: "", KitStyle.SMALL, ipod = 12f, color = rowDim(), maxLines = 3) }
        else Column { KitTxt(d.volumeLabel ?: "iPod", KitStyle.BODY, ipod = 16f, weight = FontWeight.SemiBold); KitTxt(d.rootPath + if (d.hasDatabase) "" else "  (no database)", KitStyle.SMALL, ipod = 13f, color = rowDim()) }
    }
}
