package com.ipodemu.player

import androidx.compose.foundation.clickable
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * Settings > Account (also the avatar on Home): sign in with a Jellyfin user to restore every saved service connection
 * and playlist on this install -- see library/AccountSync.kt. Quick Connect is the default (approve a 6-digit code from
 * any signed-in Jellyfin app, no typing a password on a handheld); username + password is the fallback.
 */
@Composable
fun AccountScreen() {
    val app = LocalApp.current
    val ui = app.ui
    val acct = app.account
    val prefs = app.prefs
    fun close() { acct.cancelQuickConnect(); ui.accountOpen = false }
    BackHandler { close() }

    // ONE APP 1k: a Standard page of the frame (the shared top bar, the tab bar, the mini player); its own header only in the iPod theme's overlay
    val frameNav = LocalPlayerNav.current
    FramePage(frameNav, "Account") {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        Column(
            Modifier.widthIn(max = 560.dp).fillMaxSize().imePadding().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            if (frameNav == null) Row(verticalAlignment = Alignment.CenterVertically) {
                IconAction(Glyph.BACK, "Back", { close() }, tint = Color.White)
                KitTxt("Account", KitStyle.SECTION, ipod = 22f, modifier = Modifier.padding(start = 4.dp), color = Color.White, weight = FontWeight.Bold)
            }
            if (acct.signedIn) {
                val viaNas = prefs.accountKind == "nas"
                val who = if (viaNas) prefs.nasUsername.ifBlank { "guest" } else prefs.accountUserName.ifBlank { "Signed in" }
                // the web's header card (plan D4, 13 Dec): the avatar, the name, how you signed in, then Settings and Sign out on it
                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(androidx.compose.ui.graphics.Brush.verticalGradient(listOf(Color(0x33E0457B), Color(0x14FFFFFF))))
                    .padding(20.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                        Box(Modifier.size(72.dp).clip(androidx.compose.foundation.shape.CircleShape).background(Color(0xFF2A6F78)), contentAlignment = Alignment.Center) {
                            KitTxt(who.take(1).uppercase(), KitStyle.TITLE, ipod = 28f, color = Color.White, weight = FontWeight.Bold)
                        }
                        Column(Modifier.weight(1f)) {
                            KitTxt(who, KitStyle.TITLE, ipod = 26f, color = Color.White, maxLines = 2)
                            Small(if (viaNas) "Signed in with a NAS" else "Signed in with Jellyfin", color = Color(0x99FFFFFF))
                        }
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.End)) {
                        GlossPill("Settings", { frameNav?.let { nav -> close(); nav.nowPlaying = false; nav.push(Screen.Settings) } })
                        // red, as the web's (1b7: "Account / mix best of both"): the one button here that ends something
                        SmallButton("Sign out", { acct.signOut(); ui.setLogin(""); ui.accountOpen = false }, tint = LiveRed)
                    }
                }
                // the numbers: from the server when FLACie Web is reachable (its library is the whole account), else what this phone holds
                val web = remember { com.ipodemu.library.FlacieWebClient(prefs) }
                var stats by remember { mutableStateOf<com.ipodemu.library.FlacieWebClient.AccountStats?>(null) }
                androidx.compose.runtime.LaunchedEffect(Unit) {
                    stats = try { if (web.available) kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { web.account() } else null } catch (_: Exception) { null }
                }
                val st = stats?.takeIf { it.songs > 0 } ?:com.ipodemu.library.FlacieWebClient.AccountStats(app.library.songs().size, app.library.albums().size, app.library.artists().size, app.userData.playlists.size, app.userData.favorites.size)
                // the web's tiles (plan D4): three to a row, the number big over a small word
                Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    // each number opens its page, as the web's tiles are links (parity list 1j)
                    val goTo: (String) -> Unit = { label ->
                        frameNav?.let { nav ->
                            close(); nav.nowPlaying = false
                            nav.push(when (label) { "Songs" -> Screen.Lib(LibKind.SONGS); "Albums" -> Screen.Lib(LibKind.ALBUMS); "Artists" -> Screen.Lib(LibKind.ARTISTS)
                                "Playlists" -> Screen.Lib(LibKind.PLAYLISTS); else -> Screen.Detail(DetailKind.FAVORITES) })
                        }
                    }
                    listOf("Songs" to st.songs, "Albums" to st.albums, "Artists" to st.artists, "Playlists" to st.playlists, "Liked songs" to st.favourites).chunked(3).forEach { row ->
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            row.forEach { (label, n) ->
                                Column(Modifier.weight(1f).lively().clip(RoundedCornerShape(18.dp)).background(Color(0x14FFFFFF)).clickable { goTo(label) }
                                    .semantics { contentDescription = "$n $label" }.padding(horizontal = 14.dp, vertical = 14.dp)) {
                                    KitTxt("$n", KitStyle.TITLE, ipod = 30f, color = Color.White, maxLines = 1)
                                    KitTxt(label.uppercase(), KitStyle.SMALL, ipod = 10f, color = Color(0x99FFFFFF), maxLines = 1)
                                }
                            }
                            repeat(3 - row.size) { androidx.compose.foundation.layout.Spacer(Modifier.weight(1f)) }
                        }
                    }
                }
                // the web's Connected card (1b7, mix best of both): one card, a serif heading and what it means, each service with Manage or Add
                val openSettings = { frameNav?.let { nav -> close(); nav.nowPlaying = false; nav.push(Screen.Settings) }; Unit }
                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(Color(0x14FFFFFF)).padding(horizontal = 16.dp, vertical = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp)) {
                KitTxt("Connected", KitStyle.SECTION, ipod = 24f, color = Color.White)
                Small("Where your music and profile live. Your playlists, liked songs and services are kept in your Jellyfin account, so every FLACie you sign in to picks them up.",
                    color = Color(0x99FFFFFF), maxLines = 5, modifier = Modifier.padding(bottom = 6.dp))
                listOf(
                    Triple("Jellyfin", prefs.hasJellyfinAccount, if (prefs.hasJellyfinAccount) "${prefs.accountUserName} on ${prefs.accountServer.removePrefix("https://").removePrefix("http://")}" else "Not connected"),
                    Triple("NAS", prefs.hasNasAccount, if (prefs.hasNasAccount) "${prefs.nasHost}/${prefs.nasShare}" else "Not connected"),
                    Triple("Download services", app.library.lidarrConnected, if (app.library.lidarrConnected) "Set up" else "Not set up"),
                    Triple("FLACie Web", web.available, if (web.available) prefs.flacieWebUrl.removePrefix("https://").removePrefix("http://") else "Not found yet"),
                ).plus(listOfNotNull(Triple("Devices", app.connect.connected, if (app.connect.connected) "Connected for remote control and Jams" else "Connecting…").takeIf { app.connect.available })).forEach { (name, on, detail) ->
                    Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Box(Modifier.size(10.dp).clip(androidx.compose.foundation.shape.CircleShape).background(if (on) Color(0xFF7CE0A0) else Color(0x55FFFFFF)))
                        Column(Modifier.weight(1f)) {
                            Body(name, weight = FontWeight.SemiBold, color = Color.White, maxLines = 1)
                            Small(detail, color = Color(0x99FFFFFF), maxLines = 2)
                        }
                        // Manage when it's on, Add when it isn't: both open Settings, where each service is set up (Devices connects by itself)
                        if (name != "Devices") SmallButton(if (on) "Manage" else "Add", openSettings)
                    }
                }
                }
                // the web's Shortcuts card: Import, Playlists, Jam, each one tap away
                Body("Shortcuts", weight = FontWeight.SemiBold, color = Color.White)
                listOfNotNull(
                    Triple("Import playlists", "Send a playlist link or file and let the server fetch it", { close(); ui.importOpen = true }).takeIf { prefs.accountKind.isNotEmpty() },
                    Triple("Playlists", "${st.playlists} playlists, kept in sync with FLACie Web", { frameNav?.let { nav -> close(); nav.nowPlaying = false; nav.push(Screen.Lib(LibKind.PLAYLISTS)) }; Unit }),
                    Triple("Jam", "Listen together, in sync", { close(); ui.jamOpen = true }),
                ).forEach { (name, detail, go) ->
                    Row(Modifier.lively().fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Color(0x14FFFFFF)).clickable { go() }.semantics { contentDescription = "Open $name" }.padding(horizontal = 16.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Column(Modifier.weight(1f)) {
                            Body(name, weight = FontWeight.SemiBold, color = Color.White, maxLines = 1)
                            Small(detail, color = Color(0x99FFFFFF), maxLines = 2)
                        }
                        Small("Open", color = Color.White, weight = FontWeight.SemiBold)
                    }
                }
                val kept = listOfNotNull("this NAS".takeIf { prefs.hasNasAccount }, "Jellyfin (${prefs.accountUserName})".takeIf { prefs.hasJellyfinAccount }).joinToString(" and ")
                Small("Your connected services, playlists, liked songs and preferences are kept in $kept, so signing in with either on another device brings them back. They include the services' passwords and API keys, which the server's admins can read.", color = Color(0xCCFFFFFF), maxLines = 7)
                Small(acct.status ?: syncedLabel(prefs.accountSyncedAt), color = Color(0xFF7CE0A0), maxLines = 3)
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    GlossPill(if (acct.busy) "Syncing…" else "Sync now", { acct.sync() }, primary = true)
                    // signing out leads back to the login screen
                    GlossPill("Sign out", { acct.signOut(); ui.setLogin(""); ui.accountOpen = false })
                }
                // add the other kind of account, so the profile is kept in both
                if (!prefs.hasJellyfinAccount) {
                    Body("Also keep it in a Jellyfin account", weight = FontWeight.SemiBold, color = Color.White, maxLines = 2)
                    JellyfinSignInForm()
                }
                return@Column
            }
            Body("You're using FLACie as a guest", weight = FontWeight.SemiBold, color = Color.White, maxLines = 2)
            Small("Guest mode plays this device's music only. Sign in with Jellyfin or a NAS to stream, download and keep your playlists and settings in sync.", color = Color(0xCCFFFFFF), maxLines = 5)
            GlossPill("Sign in", { ui.setLogin(""); ui.accountOpen = false }, primary = true)
        }
    }
    }
}

/** Server field plus Quick Connect (default) or username and password; used by Settings > Account and the login screen. */
@Composable
fun JellyfinSignInForm() {
    val app = LocalApp.current
    val acct = app.account
    val prefs = app.prefs
    var server by remember { mutableStateOf(prefs.accountServer.ifEmpty { prefs.jellyfinUrl }) }
    var user by remember { mutableStateOf("") }
    var pass by remember { mutableStateOf("") }
    var usePassword by remember { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Field("Jellyfin server", server, { server = it }, "https://jellyfin.example.ts.net", KeyboardType.Uri)
            // servers on this network (Jellyfin's own discovery): one tap fills the address
            var found by remember { mutableStateOf(emptyList<com.ipodemu.library.JellyfinDiscovery.Found>()) }
            androidx.compose.runtime.LaunchedEffect(Unit) { found = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { com.ipodemu.library.JellyfinDiscovery.find() } }
            if (found.isNotEmpty() && found.none { it.address == server.trimEnd('/') }) {
                Small("Found on this network", color = Color(0x99FFFFFF))
                found.forEach { f -> GlossPill("${f.name}  ·  ${f.address}", { server = f.address }) }
            }
            if (!usePassword) {
                val code = acct.quickCode
                if (code != null) {
                    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Color(0x1AFFFFFF)).padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        Small("Enter this code in a signed-in Jellyfin app", color = Color(0xCCFFFFFF), align = TextAlign.Center)
                        Small("(Settings > Quick Connect)", color = Color(0x99FFFFFF), align = TextAlign.Center)
                        KitTxt(code.chunked(3).joinToString(" "), KitStyle.TITLE, ipod = 40f, modifier = Modifier.padding(top = 8.dp), color = Color.White, weight = FontWeight.Bold)
                    }
                    GlossPill("Cancel", { acct.cancelQuickConnect() })
                } else {
                    GlossPill(if (acct.busy) "Signing in…" else "Sign in with Quick Connect", { if (server.isNotBlank()) acct.startQuickConnect(server) }, primary = true)
                    // the web's line under its Quick Connect button (Login.razor)
                    Small("Quick Connect: you get a code to approve in any Jellyfin app you're signed in to. No password typed here.", color = Color(0x99FFFFFF), align = TextAlign.Center)
                }
                GlossPill("Use username and password instead", { acct.cancelQuickConnect(); usePassword = true })
            } else {
                Field("Username", user, { user = it }, "", KeyboardType.Text)
                Field("Password", pass, { pass = it }, "", KeyboardType.Password, secret = true)
                GlossPill(if (acct.busy) "Signing in…" else "Sign in", { if (server.isNotBlank() && user.isNotBlank()) acct.signInWithPassword(server, user.trim(), pass) }, primary = true)
                GlossPill("Use Quick Connect instead", { usePassword = false })
            }
            acct.status?.let { Small(it, color = if (acct.busy || acct.quickCode != null) Color(0xCCFFFFFF) else Color(0xFFFFB0B0), maxLines = 3) }
    }
}

@Composable
internal fun Field(label: String, value: String, onChange: (String) -> Unit, hint: String, type: KeyboardType, secret: Boolean = false) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Small(label, color = Color(0x99FFFFFF))
        Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Color(0x22FFFFFF)).padding(16.dp)) {
            if (value.isEmpty() && hint.isNotEmpty()) Body(hint, color = Color(0x66FFFFFF))
            BasicTextField(
                value, onChange, singleLine = true, cursorBrush = SolidColor(Color.White),
                textStyle = TextStyle(fontFamily = DesignFonts.sans, color = Color.White, fontSize = 16.sp),
                keyboardOptions = KeyboardOptions(keyboardType = type, autoCorrect = false),
                visualTransformation = if (secret) PasswordVisualTransformation() else androidx.compose.ui.text.input.VisualTransformation.None,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}
