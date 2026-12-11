package com.ipodemu.player

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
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
    suspend fun refresh() { jobs = try { withContext(Dispatchers.IO) { web.jobs() } } catch (_: Exception) { jobs } }
    LaunchedEffect(web.available) { if (web.available) refresh() }
    val pick = androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) scope.launch(Dispatchers.IO) {
            try {
                val name = ctx.contentResolver.query(uri, arrayOf(android.provider.OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null } ?: "playlist.txt"
                val bytes = ctx.contentResolver.openInputStream(uri)!!.use { it.readBytes() }
                val j = web.submit(name, bytes)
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
                KitTxt("From Spotify, Apple Music, YouTube, SoundCloud or Deezer (Share, then Copy link). Songs you have are added at once; the rest are found and downloaded on the server where your account is allowed.",
                    KitStyle.SMALL, ipod = 13f, color = sc.onBgDim, maxLines = 6)
                LinkImportBox(startWith = remember { pendingImportLink.also { pendingImportLink = null } }, showProgress = true, onStarted = { scope.launch { refresh() } })
                KitTxt("Or a playlist file", KitStyle.SECTION, ipod = 20f, weight = FontWeight.Bold)
                SmallButton("Choose a file", { pick.launch(arrayOf("*/*")) }, icon = Glyph.IMPORT)
                msg?.let { KitTxt(it, KitStyle.SMALL, ipod = 13f, color = sc.accent, maxLines = 4) }
                if (jobs.isNotEmpty()) {
                    KitTxt("Imports", KitStyle.SECTION, ipod = 20f, weight = FontWeight.Bold)
                    jobs.take(10).forEach { j ->
                        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(sc.card).padding(horizontal = 16.dp, vertical = 12.dp)) {
                            KitTxt(j.file, KitStyle.BODY, ipod = 15f, weight = FontWeight.SemiBold)
                            KitTxt(importJobLabel(j.state, j.total, j.done, j.failed), KitStyle.SMALL, ipod = 13f, color = sc.onBgDim)
                        }
                    }
                }
            }
        }
    }
}

/** One import's line: how far it got, in words. Pure, unit-tested. */
fun importJobLabel(state: String, total: Int, done: Int, failed: Int): String = when (state) {
    "done" -> if (failed > 0) "Done: ${total - failed} of $total, $failed not found" else "Done: all $total"
    "waiting" -> "Waiting for space"
    "cancelled" -> "Stopped"
    else -> "$done of $total"
}
