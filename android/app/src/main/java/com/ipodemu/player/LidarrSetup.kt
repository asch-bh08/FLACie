package com.ipodemu.player

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import kotlinx.coroutines.launch
import com.ipodemu.library.testJamendoClientId
import com.ipodemu.library.OpenSourceSettings
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * Settings > Lidarr: lets the app request a track it doesn't have, by talking to Lidarr directly
 * (same no-PC-needed pattern as Jellyfin/Plex/NAS). An optional Soulseek section underneath lets
 * slskd race Lidarr for a faster download when a peer already has the file online -- Lidarr alone
 * is a complete, working setup, so this section can be left blank.
 */
@Composable
fun LidarrSetupScreen() {
    val app = LocalApp.current
    val ui = app.ui
    val lib = app.library
    rememberLibRev(lib)
    BackHandler { ui.lidarrSetupOpen = false }
    var url by remember { mutableStateOf(app.prefs.lidarrUrl) }
    var apiKey by remember { mutableStateOf(app.prefs.lidarrApiKey) }
    var slskdUrl by remember { mutableStateOf(app.prefs.slskdUrl) }
    var slskdKey by remember { mutableStateOf(app.prefs.slskdApiKey) }
    var slskdPath by remember { mutableStateOf(app.prefs.slskdDownloadPath) }
    var moverUrl by remember { mutableStateOf(app.prefs.fileMoverUrl) }
    var moverKey by remember { mutableStateOf(app.prefs.fileMoverApiKey) }
    var jamendoId by remember { mutableStateOf(app.prefs.jamendoClientId) }
    var jamendoStatus by remember { mutableStateOf<Pair<Boolean, String>?>(null) }
    var jamendoBusy by remember { mutableStateOf(false) }
    var order by remember { mutableStateOf(app.prefs.openSources.fullOrder()) }
    var openRev by remember { mutableStateOf(0) }
    @Suppress("UNUSED_EXPRESSION") openRev
    val openArchive = app.prefs.openArchive; val openAudius = app.prefs.openAudius; val openJamendo = app.prefs.openJamendo
    val scope = rememberCoroutineScope()
    val fr = remember { FocusRequester() }

    @Composable
    fun field(label: String, value: String, onChange: (String) -> Unit, focus: Boolean = false, secret: Boolean = label.startsWith("Password")) {
        KitTxt(label, KitStyle.SMALL, ipod = 12f)
        SetupTextField(
            value, onChange, singleLine = true, cursorBrush = SolidColor(Color.White), secret = secret,
            textStyle = TextStyle(color = Color.White, fontSize = 16.sp),
            modifier = Modifier.fillMaxWidth().let { if (focus) it.focusRequester(fr) else it }
                .clip(RoundedCornerShape(12.dp)).background(Color(0x22FFFFFF)).padding(16.dp),
        )
    }

    Box(Modifier.fillMaxSize().background(Color(0xFF07080B)).pointerInput(Unit) { detectTapGestures { } }) {
        Column(
            Modifier.fillMaxSize().statusBarsPadding().imePadding().verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                GlossPill("Back", { ui.lidarrSetupOpen = false }, icon = Glyph.BACK, height = 36.dp)
                Box(Modifier.padding(start = 16.dp)) { KitTxt("Lidarr", KitStyle.SECTION, ipod = 20f, weight = FontWeight.Bold) }
            }
            KitTxt("Lets a search's “Download” option request a track you don't have yet.", KitStyle.SMALL, ipod = 13f, maxLines = 3)

            field("Server URL (e.g. https://myserver.example/lidarr)", url, { url = it }, focus = true)
            field("API key (Lidarr > Settings > General)", apiKey, { apiKey = it })
            GlossPill(if (lib.lidarrConnecting) "Connecting…" else "Connect", {
                if (url.isNotBlank() && apiKey.isNotBlank()) lib.connectLidarr(url.trim(), apiKey.trim())
            }, primary = true)
            when {
                lib.lidarrConnecting -> KitTxt("Connecting to $url…", KitStyle.SMALL, ipod = 13f)
                lib.lidarrConnected -> KitTxt(lib.lidarrStatus ?: "Connected", KitStyle.SMALL, ipod = 13f, color = Color(0xFF7CE0A0))
                lib.lidarrStatus != null -> KitTxt(lib.lidarrStatus ?: "", KitStyle.SMALL, ipod = 13f, color = Color(0xFFFF8080))
            }

            Box(Modifier.padding(top = 8.dp)) { KitTxt("Soulseek (optional)", KitStyle.BODY, ipod = 16f, weight = FontWeight.Bold) }
            KitTxt("Lidarr won't import a single track on its own, so a completed download is filed straight into the library via the file mover below, so set that up too. Leave blank to use Lidarr only.", KitStyle.SMALL, ipod = 12f, maxLines = 8)
            field("slskd URL (e.g. https://myserver.example/slskd)", slskdUrl, { slskdUrl = it })
            field("slskd API key", slskdKey, { slskdKey = it })
            field("Download path (relative to the shared root, e.g. downloads/slskd-inbox)", slskdPath, { slskdPath = it })
            GlossPill(if (lib.slskdConnecting) "Connecting…" else "Connect Soulseek", {
                if (slskdUrl.isNotBlank() && slskdKey.isNotBlank()) lib.connectSlskd(slskdUrl.trim(), slskdKey.trim(), slskdPath.trim())
            })
            when {
                lib.slskdConnecting -> KitTxt("Connecting to $slskdUrl…", KitStyle.SMALL, ipod = 13f)
                lib.slskdConnected -> KitTxt(lib.slskdStatus ?: "Connected", KitStyle.SMALL, ipod = 13f, color = Color(0xFF7CE0A0))
                lib.slskdStatus != null -> KitTxt(lib.slskdStatus ?: "", KitStyle.SMALL, ipod = 13f, color = Color(0xFFFF8080))
            }

            Box(Modifier.padding(top = 8.dp)) { KitTxt("File mover", KitStyle.BODY, ipod = 16f, weight = FontWeight.Bold) }
            KitTxt("Moves finished Soulseek downloads into your music folder, and fetches songs from the open sources below.", KitStyle.SMALL, ipod = 12f, maxLines = 4)
            field("File mover URL (e.g. https://myserver.example/filemove)", moverUrl, { moverUrl = it })
            field("File mover API key", moverKey, { moverKey = it })
            GlossPill(if (lib.fileMoverConnecting) "Connecting…" else "Connect File Mover", {
                if (moverUrl.isNotBlank() && moverKey.isNotBlank()) lib.connectFileMover(moverUrl.trim(), moverKey.trim())
            })
            when {
                lib.fileMoverConnecting -> KitTxt("Connecting to $moverUrl…", KitStyle.SMALL, ipod = 13f)
                lib.fileMoverConnected -> KitTxt(lib.fileMoverStatus ?: "Connected", KitStyle.SMALL, ipod = 13f, color = Color(0xFF7CE0A0))
                lib.fileMoverStatus != null -> KitTxt(lib.fileMoverStatus ?: "", KitStyle.SMALL, ipod = 13f, color = Color(0xFFFF8080))
            }

            Box(Modifier.padding(top = 8.dp)) { KitTxt("Open sources", KitStyle.BODY, ipod = 16f, weight = FontWeight.Bold) }
            KitTxt("A song Soulseek doesn't have is also looked up here before Lidarr, and fetched through the file mover. The free sources look while Soulseek searches and only download if it found nothing. The first source on the list that has the song is used: move one up to prefer it.", KitStyle.SMALL, ipod = 12f, maxLines = 8)
            // the free sources only: the YouTube source is not offered here, and one already switched on keeps its place in the saved order (OpenSourceSettings.shown)
            val shown = app.prefs.openSources.copy(order = order).shown()
            for (id in shown) {
                val pos = shown.indexOf(id)
                val on = when (id) { OpenSourceSettings.ARCHIVE -> openArchive; OpenSourceSettings.AUDIUS -> openAudius; else -> openJamendo }
                fun move(by: Int) { order = app.prefs.openSources.copy(order = order).moveShown(id, by); app.prefs.openOrder = order.joinToString(","); app.library.onServicesChanged?.invoke() }
                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Color(0x14FFFFFF)).padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    KitTxt("${pos + 1}. " + when (id) { OpenSourceSettings.ARCHIVE -> "Internet Archive"; OpenSourceSettings.AUDIUS -> "Audius"; else -> "Jamendo" }, KitStyle.BODY, ipod = 16f, weight = FontWeight.SemiBold)
                    KitTxt(when (id) {
                        OpenSourceSettings.ARCHIVE -> "Live Music Archive and netlabel collections only, never a general search. Needs nothing."
                        OpenSourceSettings.AUDIUS -> "The free Audius catalogue. Needs nothing."
                        else -> "Only tracks whose artist allows downloads. Needs the client id below."
                    }, KitStyle.SMALL, ipod = 12f, maxLines = 7)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        GlossPill(if (on) "On" else "Off", {
                            when (id) { OpenSourceSettings.ARCHIVE -> app.prefs.openArchive = !on; OpenSourceSettings.AUDIUS -> app.prefs.openAudius = !on; else -> app.prefs.openJamendo = !on }
                            openRev++; app.library.onServicesChanged?.invoke()
                        }, primary = on, height = 38.dp)
                        if (pos > 0) GlossPill("Move up", { move(-1) }, height = 38.dp)
                        if (pos < shown.size - 1) GlossPill("Move down", { move(1) }, height = 38.dp)
                    }
                }
            }
            field("Jamendo client id (free from devportal.jamendo.com; Jamendo stays off without one)", jamendoId, { jamendoId = it; jamendoStatus = null })
            GlossPill(if (jamendoBusy) "Checking…" else if (jamendoId.isBlank()) "Turn Jamendo off" else "Save Jamendo", {
                if (jamendoBusy) return@GlossPill
                val id = jamendoId.trim()
                if (id.isEmpty()) { app.prefs.jamendoClientId = ""; app.library.onServicesChanged?.invoke(); jamendoStatus = true to "Jamendo is off" }
                else {
                    jamendoBusy = true
                    scope.launch {
                        val (ok, why) = testJamendoClientId(id)
                        if (ok) { app.prefs.jamendoClientId = id; app.library.onServicesChanged?.invoke(); jamendoStatus = true to "Saved. Jamendo is on" }
                        else jamendoStatus = false to "Not saved: $why"
                        jamendoBusy = false
                    }
                }
            })
            jamendoStatus?.let { (ok, msg) -> KitTxt(msg, KitStyle.SMALL, ipod = 13f, color = if (ok) Color(0xFF7CE0A0) else Color(0xFFFF8080)) }
        }
    }
}
