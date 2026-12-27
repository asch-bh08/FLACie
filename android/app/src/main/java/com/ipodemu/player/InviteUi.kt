package com.ipodemu.player

import androidx.compose.animation.AnimatedVisibility


import androidx.compose.animation.core.Spring

import androidx.compose.animation.core.spring

import androidx.compose.animation.fadeIn

import androidx.compose.animation.fadeOut

import androidx.compose.animation.slideInVertically

import androidx.compose.animation.slideOutVertically

import androidx.compose.foundation.background

import androidx.compose.foundation.border

import androidx.compose.foundation.clickable

import androidx.compose.foundation.gestures.detectTapGestures

import androidx.compose.foundation.gestures.detectVerticalDragGestures

import androidx.compose.foundation.layout.Arrangement

import androidx.compose.foundation.layout.Box

import androidx.compose.foundation.layout.Column

import androidx.compose.foundation.layout.Row

import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.navigationBars

import androidx.compose.foundation.layout.fillMaxSize

import androidx.compose.foundation.layout.fillMaxWidth

import androidx.compose.foundation.layout.height

import androidx.compose.foundation.layout.heightIn

import androidx.compose.foundation.layout.padding

import androidx.compose.foundation.layout.size

import androidx.compose.foundation.layout.statusBarsPadding

import androidx.compose.foundation.layout.width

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

import androidx.compose.ui.draw.clip

import androidx.compose.ui.draw.drawBehind

import androidx.compose.ui.graphics.Color

import androidx.compose.ui.graphics.graphicsLayer

import androidx.compose.ui.graphics.toArgb

import androidx.compose.ui.input.pointer.pointerInput

import androidx.compose.ui.layout.onGloballyPositioned

import androidx.compose.ui.platform.LocalDensity

import androidx.compose.ui.semantics.LiveRegionMode

import androidx.compose.ui.semantics.Role

import androidx.compose.ui.semantics.contentDescription

import androidx.compose.ui.semantics.liveRegion

import androidx.compose.ui.semantics.role

import androidx.compose.ui.semantics.semantics

import androidx.compose.ui.text.font.FontWeight

import androidx.compose.ui.text.style.TextAlign

import androidx.compose.ui.unit.IntOffset

import androidx.compose.ui.unit.IntRect

import androidx.compose.ui.unit.IntSize

import androidx.compose.ui.unit.LayoutDirection

import androidx.compose.ui.unit.dp

import androidx.compose.ui.window.Popup

import androidx.compose.ui.window.PopupPositionProvider

import androidx.compose.ui.window.PopupProperties

import com.ipodemu.library.FlacieWebClient

import com.ipodemu.library.Person

import com.ipodemu.playback.RepeatCycle

import kotlinx.coroutines.Dispatchers

import kotlinx.coroutines.launch

import kotlinx.coroutines.withContext

/** The invite that came in (owner, 17 Dec, 2c6): it drops in at the top of every screen with Join and Not now, as on the web. */
@Composable
internal fun InviteBanner(modifier: Modifier = Modifier) {
    val app = LocalApp.current
    val inv = app.ui.invite
    // kept while it slides away after Join or Not now
    var shown by remember { mutableStateOf(inv) }
    if (inv != null) shown = inv
    AnimatedVisibility(inv != null, modifier, enter = slideInVertically(spring(dampingRatio = .62f, stiffness = Spring.StiffnessMediumLow)) { -it * 2 } + fadeIn(),
        exit = slideOutVertically { -it * 2 } + fadeOut()) {
        val i = shown ?: return@AnimatedVisibility
        Row(Modifier.statusBarsPadding().padding(horizontal = 12.dp, vertical = 8.dp).fillMaxWidth().clip(RoundedCornerShape(20.dp))
            .background(androidx.compose.ui.graphics.Brush.horizontalGradient(listOf(Color(0xFF4A3420), Color(0xFF1F1B27))))
            .semantics(mergeDescendants = false) { liveRegion = LiveRegionMode.Polite }.padding(12.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.size(40.dp).clip(CircleShape).background(LocalScheme.current.accent), contentAlignment = Alignment.Center) {
                KitTxt(i.from.take(1).uppercase(), KitStyle.BODY, ipod = 16f, weight = FontWeight.Bold, color = Color(0xFF120C18))
            }
            Column(Modifier.weight(1f)) {
                KitTxt(i.name, KitStyle.BODY, ipod = 15f, weight = FontWeight.SemiBold, color = Color.White, maxLines = 2)
                KitTxt("${i.from} invited you · ${if (i.kind == "jam") "Jam" else "live station"}", KitStyle.SMALL, ipod = 12f, color = Color(0xCCFFFFFF), maxLines = 3)
            }
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                MainButton("Join", { app.invites.join(i) })
                SmallButton("Not now", { app.invites.clear(i) })
            }
        }
    }
}

/** Invite (2c6, mockup option A): the people on this server unroll up from the bottom, an Invite on each, one by one; Sent turns green.
 *  [link], when given, keeps the old "share a link" as the list's last row. */
@Composable
internal fun InviteButton(kind: String, what: String, name: String, primary: Boolean = false, link: (() -> Unit)? = null, startOpen: Boolean = false) {
    var open by remember { mutableStateOf(startOpen) }
    GlossPill("Invite", { open = true }, primary = primary, icon = Glyph.ARTIST, height = 40.dp)
    if (open) InviteSheet(kind, what, name, link) { open = false }
}

/** A sheet over the whole screen lies on the screen, not from its button on: opened from a live station's Invite, the list of people was below the screen's edge (27 Dec). */
internal object WholeScreen : PopupPositionProvider {
    override fun calculatePosition(anchorBounds: IntRect, windowSize: IntSize, layoutDirection: LayoutDirection, popupContentSize: IntSize) = androidx.compose.ui.unit.IntOffset.Zero
}

@Composable
private fun InviteSheet(kind: String, what: String, name: String, link: (() -> Unit)?, onClose: () -> Unit) {
    val app = LocalApp.current
    val scope = rememberCoroutineScope()
    var people by remember { mutableStateOf<List<Person>?>(null) }
    var problem by remember { mutableStateOf<String?>(null) }
    val sent = remember { mutableStateListOf<String>() }
    LaunchedEffect(Unit) {
        try { people = withContext(Dispatchers.IO) { FlacieWebClient(app.prefs).people() } }
        catch (e: Exception) { people = emptyList(); problem = "Couldn't reach FLACie Web for the list of people" }
    }
    val pop = rememberPopMove(onClose); val u = pop.u
    @Suppress("NAME_SHADOWING") val onClose = pop.close
    val sc = LocalScheme.current
    // down to the screen's edge and no wider than the app's other sheets (25 Dec: the tabs stuck out under it, and on an open fold the buttons stood a screen from their words)
    val foot = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
    Popup(popupPositionProvider = WholeScreen, onDismissRequest = onClose, properties = PopupProperties(focusable = true, clippingEnabled = false)) {
        Box(Modifier.fillMaxSize().drawBehind { drawRect(Color.Black.copy(alpha = .55f * u.value)) }.pointerInput(Unit) { detectTapGestures { onClose() } }) {
            Column(Modifier.align(Alignment.BottomCenter).cappedWidth(1f, 640.dp).heightIn(max = 560.dp + foot).unfold("invite", u, up = true)
                .clip(RoundedCornerShape(topStart = 26.dp, topEnd = 26.dp)).background(Palette.surface).border(1.dp, Line, RoundedCornerShape(topStart = 26.dp, topEnd = 26.dp))
                .pointerInput(Unit) { detectTapGestures { } }.verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 24.dp + foot)) {
                Box(Modifier.align(Alignment.CenterHorizontally).size(40.dp, 5.dp).clip(RoundedCornerShape(3.dp)).background(sc.onBg.copy(alpha = .25f)))
                Spacer(Modifier.height(12.dp))
                KitTxt("Invite to $name", KitStyle.TITLE, ipod = 18f, maxLines = 3)
                KitTxt("They get a notification and can join in one tap.", KitStyle.SMALL, ipod = 12f, color = sc.onBgDim, maxLines = 3, modifier = Modifier.padding(bottom = 10.dp))
                val list = people
                when {
                    list == null -> KitTxt("Looking for people", KitStyle.SMALL, ipod = 13f, color = sc.onBgDim)
                    list.isEmpty() -> KitTxt(problem ?: "Nobody else on this server has used FLACie yet.", KitStyle.SMALL, ipod = 13f, color = sc.onBgDim, maxLines = 4)
                    else -> list.forEachIndexed { i, p ->
                        val done = p.id in sent
                        Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).cascadeIn(i, "invite"), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            Box(Modifier.size(40.dp).clip(CircleShape).background(LocalScheme.current.accent), contentAlignment = Alignment.Center) {
                                KitTxt(p.name.take(1).uppercase(), KitStyle.BODY, ipod = 16f, weight = FontWeight.Bold, color = Color(0xFF120C18))
                            }
                            KitTxt(p.name, KitStyle.BODY, ipod = 15f, weight = FontWeight.SemiBold, maxLines = 2, modifier = Modifier.weight(1f))
                            Box(Modifier.lively().clip(RoundedCornerShape(11.dp)).background(if (done) Color(0xFF7FD6A4) else sc.onBg.copy(alpha = .08f))
                                .semantics { contentDescription = if (done) "Invite sent to ${p.name}" else "Invite ${p.name}"; role = Role.Button }
                                .clickable(enabled = !done) {
                                    sent.add(p.id)
                                    scope.launch {
                                        try { withContext(Dispatchers.IO) { FlacieWebClient(app.prefs).invite(p.id, kind, what, name) } }
                                        catch (_: Exception) { sent.remove(p.id); app.ui.say("Couldn't send the invite to ${p.name}", warn = true) }
                                    }
                                }.padding(horizontal = 14.dp, vertical = 9.dp)) {
                                KitTxt(if (done) "Sent" else "Invite", KitStyle.SMALL, ipod = 13f, weight = FontWeight.SemiBold, color = if (done) Color(0xFF0B1A12) else sc.onBg)
                            }
                        }
                    }
                }
                if (link != null) {
                    Spacer(Modifier.height(8.dp))
                    Row(Modifier.lively().fillMaxWidth().clip(RoundedCornerShape(12.dp)).clickable { onClose(); link() }.padding(vertical = 12.dp, horizontal = 6.dp),
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        GlyphIcon(Glyph.SHARE, Modifier.size(18.dp), sc.onBgDim)
                        KitTxt("Share a link instead", KitStyle.SMALL, ipod = 13f, color = sc.onBgDim)
                    }
                }
            }
        }
    }
}

/** A playlist's Share (owner, 17 Dec, 2d1: "…"; 1y5: new playlists start private), as on
 *  the web: Make public first, then the people on this server one by one, then the old "…". Kept with the playlist; the next sync gives it
 *  to Jellyfin. Shown over everything while [UiState.sharingPlaylist] names a playlist. */
@Composable
internal fun PlaylistShareHost() {
    val app = LocalApp.current
    val id = app.ui.sharingPlaylist ?: return
    val p = app.userData.playlists.firstOrNull { it.id == id } ?: run { app.ui.sharingPlaylist = null; return }
    PlaylistShareSheet(app, p) { app.ui.sharingPlaylist = null }
}

@Composable
private fun PlaylistShareSheet(app: com.ipodemu.App, p: com.ipodemu.library.UserPlaylist, onClose: () -> Unit) {
    var people by remember { mutableStateOf<List<Pair<String, String>>?>(null) }
    var problem by remember { mutableStateOf<String?>(null) }
    var pub by remember { mutableStateOf(p.pub) }
    val with = remember { mutableStateListOf<String>().also { it.addAll(p.with) } }
    var away by remember { mutableStateOf(0) }
    LaunchedEffect(p.id, p.paths.size) { away = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) { app.account.notOnJellyfin(p) } }
    LaunchedEffect(Unit) { app.account.otherUsers { users, err -> people = users; problem = err } }
    val pop = rememberPopMove(onClose); val u = pop.u
    @Suppress("NAME_SHADOWING") val onClose = pop.close
    val sc = LocalScheme.current
    // down to the screen's edge and no wider than the app's other sheets (25 Dec: the tabs stuck out under it, and on an open fold the buttons stood a screen from their words)
    val foot = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
    Popup(popupPositionProvider = WholeScreen, onDismissRequest = onClose, properties = PopupProperties(focusable = true, clippingEnabled = false)) {
        Box(Modifier.fillMaxSize().drawBehind { drawRect(Color.Black.copy(alpha = .55f * u.value)) }.pointerInput(Unit) { detectTapGestures { onClose() } }) {
            Column(Modifier.align(Alignment.BottomCenter).cappedWidth(1f, 640.dp).heightIn(max = 600.dp + foot).unfold("share", u, up = true)
                .clip(RoundedCornerShape(topStart = 26.dp, topEnd = 26.dp)).background(Palette.surface).border(1.dp, Line, RoundedCornerShape(topStart = 26.dp, topEnd = 26.dp))
                .pointerInput(Unit) { detectTapGestures { } }.verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 24.dp + foot)) {
                Box(Modifier.align(Alignment.CenterHorizontally).size(40.dp, 5.dp).clip(RoundedCornerShape(3.dp)).background(sc.onBg.copy(alpha = .25f)))
                Spacer(Modifier.height(12.dp))
                KitTxt("Share ${p.name}", KitStyle.TITLE, ipod = 18f, maxLines = 3)
                Spacer(Modifier.height(8.dp))
                Row(Modifier.lively().fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(sc.onBg.copy(alpha = .06f))
                    .semantics { contentDescription = if (pub) "Make public, on" else "Make public, off"; role = Role.Switch }
                    .clickable { pub = !pub; app.userData.setPublic(p.id, pub) }.padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Column(Modifier.weight(1f)) {
                        KitTxt("Make public", KitStyle.BODY, ipod = 15f, weight = FontWeight.SemiBold)
                        KitTxt(com.ipodemu.library.ListsLate.publicWords(pub, app.prefs.hasJellyfinAccount, p.id in app.account.turnedDown || p.id in app.account.late), KitStyle.SMALL, ipod = 12f, color = sc.onBgDim, maxLines = 3)
                    }
                    SwitchPill(pub)
                }
                // what is not true yet is said, as on the web, and goes away by itself once the server has it
                if (app.account.cannotShare) KitTxt("This Jellyfin is too old to share playlists: it needs version 10.9 or newer.", KitStyle.SMALL, ipod = 12f, color = sc.onBgDim, maxLines = 5, modifier = Modifier.padding(top = 10.dp))
                else if (p.id in app.account.turnedDown) KitTxt("Jellyfin turned this change down, so nobody sees it.", KitStyle.SMALL, ipod = 12f, color = sc.onBgDim, maxLines = 5, modifier = Modifier.padding(top = 10.dp))
                else if (p.id in app.account.late) KitTxt("Jellyfin isn't answering, so nobody sees this change yet. FLACie keeps trying.", KitStyle.SMALL, ipod = 12f, color = sc.onBgDim, maxLines = 5, modifier = Modifier.padding(top = 10.dp))
                com.ipodemu.library.PlaylistMerge.missingWords(if (pub || with.isNotEmpty()) away else 0, p.paths.size)?.let { KitTxt(it, KitStyle.SMALL, ipod = 12f, color = sc.onBgDim, maxLines = 5, modifier = Modifier.padding(top = 10.dp)) }
                KitTxt("Or share it with people, one by one:", KitStyle.SMALL, ipod = 12f, color = sc.onBgDim, maxLines = 3, modifier = Modifier.padding(top = 12.dp, bottom = 4.dp))
                val list = people
                when {
                    list == null -> KitTxt("Looking for people…", KitStyle.SMALL, ipod = 13f, color = sc.onBgDim)
                    list.isEmpty() -> KitTxt(problem ?: "Nobody else on this server yet.", KitStyle.SMALL, ipod = 13f, color = sc.onBgDim, maxLines = 4)
                    else -> list.forEachIndexed { i, (uid, name) ->
                        val on = uid in with
                        Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).cascadeIn(i, "share"), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            Box(Modifier.size(40.dp).clip(CircleShape).background(LocalScheme.current.accent), contentAlignment = Alignment.Center) {
                                KitTxt(name.take(1).uppercase(), KitStyle.BODY, ipod = 16f, weight = FontWeight.Bold, color = Color(0xFF120C18))
                            }
                            KitTxt(name, KitStyle.BODY, ipod = 15f, weight = FontWeight.SemiBold, maxLines = 2, modifier = Modifier.weight(1f))
                            Box(Modifier.lively().clip(RoundedCornerShape(11.dp)).background(if (on) Color(0xFF7FD6A4) else sc.onBg.copy(alpha = .08f))
                                .semantics { contentDescription = if (on) "Shared with $name, tap to stop" else "Share with $name"; role = Role.Button }
                                .clickable { if (on) with.remove(uid) else with.add(uid); app.userData.share(p.id, uid, !on) }
                                .padding(horizontal = 14.dp, vertical = 9.dp)) {
                                KitTxt(if (on) "Shared" else "Share", KitStyle.SMALL, ipod = 13f, weight = FontWeight.SemiBold, color = if (on) Color(0xFF0B1A12) else sc.onBg)
                            }
                        }
                    }
                }
                Spacer(Modifier.height(8.dp))
                Row(Modifier.lively().fillMaxWidth().clip(RoundedCornerShape(12.dp)).clickable {
                        onClose(); val lib = app.library; val ud = app.userData
                        shareSongs(app, "playlist", p.name, p.paths.mapNotNull { lib.resolve(it, ud.meta[it]) })
                    }.padding(vertical = 12.dp, horizontal = 6.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    GlyphIcon(Glyph.SHARE, Modifier.size(18.dp), sc.onBgDim)
                    KitTxt("Share a link instead", KitStyle.SMALL, ipod = 13f, color = sc.onBgDim)
                }
            }
        }
    }
}
