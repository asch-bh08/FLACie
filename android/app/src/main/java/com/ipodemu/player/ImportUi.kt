package com.ipodemu.player

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.ipodemu.library.FlacieWebClient
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** A playlist or album link sent from Search's Import (owner, 11 Dec): put in the link box when the page opens. */
internal var pendingImportLink: String? = null

/**
 * Import music (owner, 30 Nov: "import playlists ... is this admin only, don't make it that", the web's /import): a page of its own for everyone,
 * one tap from the account menu. A playlist link or file goes to FLACie Web; songs you have are added at once and the rest are fetched where the
 * server lets this account (the server decides per song, so nothing here is hidden from anyone).
 */
@Composable
fun ImportScreen() {
    val app = LocalApp.current
    val sc = LocalScheme.current
    val ctx = androidx.compose.ui.platform.LocalContext.current
    val scope = rememberCoroutineScope()
    val web = remember { FlacieWebClient(app.prefs) }
    var jobs by remember { mutableStateOf<List<FlacieWebClient.Job>>(emptyList()) }
    var msg by remember { mutableStateOf<String?>(null) }
    var replace by remember { mutableStateOf(false) }
    var showOld by remember { mutableStateOf(false) }
    var loaded by remember { mutableStateOf(false) }
    suspend fun refresh() { jobs = try { withContext(Dispatchers.IO) { web.jobs() } } catch (_: Exception) { jobs }; loaded = true }
    LaunchedEffect(web.available) { if (web.available) refresh() }
    val pick = androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) scope.launch(Dispatchers.IO) {
            try {
                val name = ctx.contentResolver.query(uri, arrayOf(android.provider.OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null } ?: "playlist.txt"
                val bytes = ctx.contentResolver.openInputStream(uri)!!.use { it.readBytes() }
                val j = web.submit(name, bytes, replace)
                msg = "Sent ${j.file}: ${j.total} songs."
                refresh()
            } catch (e: Exception) { msg = e.message ?: "Couldn't send the file" }
        }
    }
    val nav = LocalPlayerNav.current
    FramePage(nav, "Import music") {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
            Column(Modifier.widthIn(max = 640.dp).fillMaxSize().imePadding().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)) {
                if (!web.available) {
                    KitTxt("Importing goes through FLACie Web. Open it in a browser, signed in to the same account, and this phone finds it by itself.",
                        KitStyle.BODY, ipod = 15f, color = sc.onBgDim, maxLines = 5)
                    return@Column
                }
                KitTxt("Paste a playlist link", KitStyle.SECTION, ipod = 20f, weight = FontWeight.Bold)
                // the web's two lines when the server won't fetch the rest (parity list, 15 Dec): read from the server's own settings
                var srv by remember { mutableStateOf<com.ipodemu.library.FlacieWebClient.ServerSettings?>(null) }
                LaunchedEffect(Unit) { srv = try { withContext(Dispatchers.IO) { web.settings() } } catch (_: Exception) { null } }
                KitTxt(when {
                    srv?.downloads == false -> "Downloads aren't set up yet, so only songs you already have are added."
                    srv?.bulk == false -> "Songs you already have are added to the playlist. Getting the ones you don't have is turned off for your account on this server."
                    else -> "Songs you have are added at once; the rest are found and downloaded on the server where your account is allowed."
                }, KitStyle.SMALL, ipod = 13f, color = sc.onBgDim, maxLines = 6)
                LinkImportBox(startWith = remember { pendingImportLink.also { pendingImportLink = null } }, showProgress = true, replace = replace, onStarted = { scope.launch { refresh() } })
                // the web's "Replace playlists with the same name" (the server already takes replace)
                Row(Modifier.lively().fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(sc.card).clickable { replace = !replace }
                    .semantics { contentDescription = "Replace playlists with the same name" }.padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Column(Modifier.weight(1f)) {
                        KitTxt("Replace playlists with the same name", KitStyle.BODY, ipod = 15f, weight = FontWeight.SemiBold, maxLines = 2)
                        KitTxt("An existing playlist of that name (a tag like “(FLAC)” is ignored) is made to hold exactly the imported songs", KitStyle.SMALL, ipod = 12f, color = sc.onBgDim, maxLines = 4)
                    }
                    Switch(replace)
                }
                KitTxt("Or a playlist file", KitStyle.SECTION, ipod = 20f, weight = FontWeight.Bold)
                // the kinds the web's drop box lists (Import.razor)
                KitTxt("iTunes Library.xml, M3U, a Spotify CSV, or text with one “Artist - Title” a line (## starts a playlist)", KitStyle.SMALL, ipod = 13f, color = sc.onBgDim)
                SmallButton("Choose a file", { pick.launch(arrayOf("*/*")) }, icon = Glyph.IMPORT)
                msg?.let { KitTxt(it, KitStyle.SMALL, ipod = 13f, color = sc.accent, maxLines = 4) }
                // as the web: recent imports, then the finished ones from over a week ago folded under Older (N)
                val now = System.currentTimeMillis()
                val (old, recent) = jobs.partition { com.ipodemu.library.LinkImport.isOld(it.state, it.createdMs, now) }
                @Composable fun JobRow(j: FlacieWebClient.Job) = Column(Modifier.lively().fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(sc.card)
                    .clickable { nav?.push(Screen.ImportSongs(j.id)) }.semantics(mergeDescendants = true) { contentDescription = "${j.file}, ${importJobLabel(j.state, j.total, j.done, j.failed)}. Opens its songs" }.padding(horizontal = 16.dp, vertical = 12.dp)) {
                    KitTxt(j.file, KitStyle.BODY, ipod = 15f, weight = FontWeight.SemiBold, maxLines = 3)
                    KitTxt(importJobLabel(j.state, j.total, j.done, j.failed), KitStyle.SMALL, ipod = 13f, color = sc.onBgDim)
                }
                if (loaded && jobs.isEmpty()) KitTxt("Nothing imported yet.", KitStyle.SMALL, ipod = 13f, color = sc.onBgDim)
                if (recent.isNotEmpty()) {
                    KitTxt("Imports", KitStyle.SECTION, ipod = 20f, weight = FontWeight.Bold)
                    recent.forEach { JobRow(it) }
                }
                if (old.isNotEmpty()) {
                    Row(Modifier.lively().fillMaxWidth().clip(RoundedCornerShape(14.dp)).clickable { showOld = !showOld }.semantics { contentDescription = if (showOld) "Hide older imports" else "Show older imports" }.padding(vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        KitTxt("Older", KitStyle.SECTION, ipod = 20f, weight = FontWeight.Bold)
                        KitTxt("(${old.size})", KitStyle.SMALL, ipod = 13f, color = sc.onBgDim)
                        GlyphIcon(Glyph.DOWN, Modifier.size(20.dp).graphicsLayer { rotationZ = if (showOld) 180f else 0f }, sc.onBgDim)
                    }
                    if (showOld) old.forEach { JobRow(it) }
                }
            }
        }
    }
}

/**
 * One import's songs (the web's "Downloads for ..." page): how many are in, a bar, then what is still coming, what couldn't be found (with Retry) and what
 * is in the library. Looks again every four seconds while something is still coming.
 */
@Composable
fun ImportSongsScreen(id: String) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    val nav = LocalPlayerNav.current
    val web = remember { FlacieWebClient(app.prefs) }
    var im by remember(id) { mutableStateOf<FlacieWebClient.ImportSongs?>(null) }
    var gone by remember(id) { mutableStateOf<String?>(null) }
    LaunchedEffect(id) {
        while (true) {
            try { val r = withContext(Dispatchers.IO) { web.importSongs(id) }; if (r == null) { gone = "This import isn't there any more."; return@LaunchedEffect }; im = r; gone = null }
            catch (e: java.io.IOException) { if (im == null) gone = e.message ?: "Couldn't reach FLACie Web" }
            if (im?.of("coming")?.isEmpty() == true) return@LaunchedEffect
            kotlinx.coroutines.delay(4_000)
        }
    }
    FramePage(nav, im?.name?.let { "Downloads for $it" } ?: "Downloads") {
        val it0 = im
        if (it0 == null) { gone?.let { EmptyState(it) }; return@FramePage }
        val coming = it0.of("coming"); val failed = it0.of("failed"); val have = it0.of("have")
        androidx.compose.foundation.lazy.LazyColumn(Modifier.fillMaxSize(), contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    KitTxt(importSummary(have.size, coming.size, failed.size), KitStyle.BODY, ipod = 15f, color = sc.onBgDim, maxLines = 3)
                    Box(Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(3.dp)).background(sc.card)) {
                        if (it0.songs.isNotEmpty()) Box(Modifier.fillMaxWidth(have.size / it0.songs.size.toFloat()).height(6.dp).background(sc.accent))
                    }
                    it0.playlist?.takeIf { p -> app.userData.playlists.any { it.id == p } }?.let { p -> SmallButton("Open the playlist", { nav?.push(Screen.Detail(DetailKind.USER, p)) }) }
                }
            }
            for ((title, group) in listOf("Still coming" to coming, "Couldn't find" to failed, "In your library" to have)) {
                if (group.isEmpty()) continue
                item(key = title) { KitTxt(title, KitStyle.SECTION, ipod = 20f, weight = FontWeight.Bold, modifier = Modifier.padding(top = 8.dp)) }
                items(group.size, key = { i -> "$title$i" }) { i ->
                    val s = group[i]
                    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(sc.card).padding(horizontal = 16.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Column(Modifier.weight(1f)) {
                            KitTxt(s.title, KitStyle.BODY, ipod = 15f, weight = FontWeight.SemiBold, maxLines = 3)
                            KitTxt(listOfNotNull(s.artist, s.source).joinToString(" · "), KitStyle.SMALL, ipod = 12f, color = sc.onBgDim, maxLines = 3)
                            KitTxt(s.why ?: s.says, KitStyle.SMALL, ipod = 12f, color = if (s.group == "have") sc.accent else sc.onBgDim, maxLines = 4)
                        }
                        if (s.group == "failed") SmallButton("Retry", { app.library.requestDownload(s.artist, s.title, s.album, 0); app.ui.say("Looking for “${s.title}” again") })
                    }
                }
            }
        }
    }
}

/** "12 of 40 in your library · 20 still coming · 8 couldn't be found". Pure, unit-tested. */
fun importSummary(have: Int, coming: Int, failed: Int): String = "$have of ${have + coming + failed} in your library" +
    (if (coming > 0) " · $coming still coming" else "") + (if (failed > 0) " · $failed couldn't be found" else "")

/** One import's line: how far it got, in words. Pure, unit-tested. */
fun importJobLabel(state: String, total: Int, done: Int, failed: Int): String = when (state) {
    "done" -> if (failed > 0) "Done: ${total - failed} of $total, $failed not found" else "Done: all $total"
    "waiting" -> "Waiting for space"
    "cancelled" -> "Stopped"
    else -> "$done of $total"
}
