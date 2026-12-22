package com.ipodemu.player

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import com.ipodemu.Need
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp

/**
 * First screen of a new install and after signing out. Signing in with a Jellyfin user or a NAS login makes that the
 * account: the profile (services, playlists, favourites, preferences) is kept there and in any other account added
 * later, so either one brings everything back. A guest uses this device's files only; nothing is synced.
 */
@Composable
fun LoginScreen() {
    val app = LocalApp.current
    val ui = app.ui
    val acct = app.account
    var page by remember { mutableStateOf(0) } // 0 choose, 1 Jellyfin, 2 NAS, 3 guest
    LaunchedEffect(acct.signedIn) {
        if (acct.signedIn) {
            ui.setLogin("account")
            // a Jellyfin sign-in is also the music source: switch it on now, so the library shows up without a trip to Settings
            val p = app.prefs
            if (p.accountKind != "nas" && p.accountServer.isNotBlank() && p.accountToken.isNotBlank() && p.jellyfinUrl.isBlank())
                app.library.connectJellyfin(p.accountServer, p.accountToken)
        }
    }
    val guestFocus = remember { FocusRequester() }
    LaunchedEffect(page) { if (page == 3) try { guestFocus.requestFocus() } catch (_: Exception) {} }
    androidx.activity.compose.BackHandler(enabled = page != 0) { acct.cancelQuickConnect(); page = 0 }

    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        Column(
            Modifier.widthIn(max = 520.dp).fillMaxSize().imePadding().verticalScroll(rememberScrollState()).padding(horizontal = 24.dp, vertical = 28.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            // the FLACie logo (the first thing a new person sees; it was still a plain music note in the accent colour)
            androidx.compose.foundation.Image(androidx.compose.ui.res.painterResource(com.ipodemu.R.mipmap.ic_launcher_art), contentDescription = "FLACie",
                modifier = Modifier.size(72.dp).clip(RoundedCornerShape(18.dp)))
            KitTxt("FLACie", KitStyle.TITLE, ipod = 32f, color = Color.White, weight = FontWeight.Bold)
            // the web's sign-in headline (item 38, the 30 Nov sign-in look): serif, its last word in italics
            if (page == 0) SerifTitle("Your music, everywhere", size = 34f, italicWords = 1, maxLines = 2)
            when (page) {
                0 -> {
                    KitTxt("Choose where your music comes from. Sign in to keep your music, playlists and settings in sync on every device.", KitStyle.BODY, ipod = 16f, color = Color(0xCCFFFFFF), maxLines = 6)
                    // each way in with its icon, as the web's sign-in cards (owner, 5 Dec: Jellyfin and NAS "back, better")
                    LoginChoice("Sign in with Jellyfin", "Your Jellyfin server's account. Quick Connect or a password. Streams your music anywhere.", Glyph.JELLYFIN, primary = true, focusFirst = true) { page = 1 }
                    LoginChoice("Sign in with a NAS", "The login for a network share (SMB). Plays the music on it and keeps your profile there.", Glyph.NAS) { page = 2 }
                    LoginChoice("Music on this device", "The music stored on this phone. No account and no internet needed. Nothing is synced.", Glyph.DEVICES) { page = 3 }
                    KitTxt("What FLACie will ask for, and when", KitStyle.BODY, ipod = 15f, color = Color.White, weight = FontWeight.SemiBold, maxLines = 3)
                    KitTxt("Nothing right now. Music on this device: access to the music files on this phone, only if you pick it. Notifications: so the player shows controls on the lock screen, asked the first time you play something.", KitStyle.SMALL, ipod = 14f, color = Color(0xBBFFFFFF), maxLines = 12)
                }
                1 -> {
                    KitTxt("Sign in with Jellyfin", KitStyle.SECTION, ipod = 20f, color = Color.White, weight = FontWeight.SemiBold)
                    JellyfinSignInForm()
                    GlossPill("Back", { acct.cancelQuickConnect(); page = 0 }, icon = Glyph.BACK, height = 40.dp)
                }
                2 -> {
                    KitTxt("Sign in with a NAS", KitStyle.SECTION, ipod = 20f, color = Color.White, weight = FontWeight.SemiBold)
                    NasSignInForm()
                    GlossPill("Back", { page = 0 }, icon = Glyph.BACK, height = 40.dp)
                }
                else -> {
                    KitTxt("Music on this device", KitStyle.SECTION, ipod = 20f, color = Color.White, weight = FontWeight.SemiBold)
                    KitTxt("This plays the music stored on this device and nothing else: no servers, no downloads, no syncing. Anything set up earlier on this device is removed from it. Sign in at any time from Settings to use servers.", KitStyle.BODY, ipod = 15f, color = Color(0xCCFFFFFF), maxLines = 12)
                    KitTxt(PermissionText.MEDIA_REASON, KitStyle.BODY, ipod = 15f, color = Color.White, weight = FontWeight.SemiBold, maxLines = 4)
                    KitTxt("Android will ask you to allow it next.", KitStyle.SMALL, ipod = 14f, color = Color(0xBBFFFFFF), maxLines = 4)
                    GlossPill("Allow access and start", {
                        app.library.forgetAllServices(); ui.setLogin("guest")
                        // the reason was on this page; now the system prompt (no-op if the music permission is already held)
                        ui.permissions?.request(Need.MEDIA)
                    }, Modifier.fillMaxWidth().focusRequester(guestFocus), primary = true, height = 44.dp)
                    GlossPill("Start without access", {
                        app.library.forgetAllServices(); app.prefs.mediaAsked = true; ui.setLogin("guest"); ui.permissions?.decline(Need.MEDIA)
                    }, Modifier.fillMaxWidth(), height = 44.dp)
                    GlossPill("Back", { page = 0 }, icon = Glyph.BACK, height = 40.dp)
                }
            }
        }
    }
}

/** NAS sign-in: the login is checked against the share before anything is saved. */
@Composable
fun NasSignInForm() {
    val app = LocalApp.current
    val acct = app.account
    var host by remember { mutableStateOf("") }
    var share by remember { mutableStateOf("") }
    var folder by remember { mutableStateOf("") }
    var user by remember { mutableStateOf("") }
    var pass by remember { mutableStateOf("") }
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Field("Server address", host, { host = it }, "nas.local or the NAS address", KeyboardType.Uri)
        Field("Share", share, { share = it }, "Music", KeyboardType.Text)
        Field("Music folder in the share (optional)", folder, { folder = it }, "", KeyboardType.Text)
        Field("Username", user, { user = it }, "", KeyboardType.Text)
        Field("Password", pass, { pass = it }, "", KeyboardType.Password, secret = true)
        GlossPill(if (acct.busy) "Checking…" else "Sign in", {
            if (host.isNotBlank() && share.isNotBlank() && !acct.busy) acct.signInWithNas(host, share, folder, user, pass, "")
        }, primary = true, height = 44.dp)
        acct.status?.let { KitTxt(it, KitStyle.SMALL, ipod = 14f, color = if (acct.busy) Color(0xCCFFFFFF) else Color(0xFFFFB0B0), maxLines = 3) }
    }
}

@Composable
private fun LoginChoice(title: String, detail: String, glyph: Glyph, primary: Boolean = false, focusFirst: Boolean = false, onClick: () -> Unit) {
    val sc = LocalScheme.current
    // D-pad / gamepad: the first choice starts focused (A picks it), and the focused one gets a visible ring
    val src = remember { MutableInteractionSource() }
    val focused by src.collectIsFocusedAsState()
    val fr = remember { FocusRequester() }
    if (focusFirst) LaunchedEffect(Unit) { try { fr.requestFocus() } catch (_: Exception) {} }
    val shape = RoundedCornerShape(16.dp)
    androidx.compose.foundation.layout.Row(
        Modifier.lively().fillMaxWidth().then(if (focusFirst) Modifier.focusRequester(fr) else Modifier).clip(shape)
            .background(if (primary) sc.accent.copy(alpha = 0.18f) else Color(0x14FFFFFF))
            .border(if (focused) 2.5.dp else if (primary) 1.dp else 0.dp, if (focused) Color.White else if (primary) sc.accent.copy(alpha = .7f) else Color.Transparent, shape)
            .clickable(interactionSource = src, indication = null, onClick = onClick)
            .padding(16.dp),
        horizontalArrangement = Arrangement.spacedBy(14.dp), verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(44.dp).clip(RoundedCornerShape(12.dp)).background(if (primary) sc.accent.copy(alpha = .26f) else Color(0x1FFFFFFF)), contentAlignment = Alignment.Center) {
            GlyphIcon(glyph, Modifier.size(24.dp), if (primary) sc.accent else Color.White)
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            KitTxt(title, KitStyle.BODY, ipod = 18f, color = Color.White, weight = FontWeight.SemiBold, maxLines = 3)
            KitTxt(detail, KitStyle.SMALL, ipod = 14f, color = Color(0xBBFFFFFF), maxLines = 8)
        }
    }
}
