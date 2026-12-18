package com.ipodemu.player

import androidx.compose.foundation.layout.aspectRatio

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay

/** Jam: start one, join one on this Jellyfin server, see who's listening, or leave. */
@Composable
fun JamScreen() {
    val app = LocalApp.current
    val ui = app.ui
    val jam = app.jam
    val sc = LocalScheme.current
    BackHandler { ui.jamOpen = false }
    LaunchedEffect(jam.inJam) { while (!jam.inJam) { jam.loadGroups(); delay(5_000) } }

    // ONE APP 1k: a Standard page of the frame (the shared top bar, the tab bar, the mini player); its own header only in the iPod theme's overlay
    val frameNav = LocalPlayerNav.current
    FramePage(frameNav, "Jam") {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        Column(
            Modifier.widthIn(max = 560.dp).fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            if (frameNav == null) Row(verticalAlignment = Alignment.CenterVertically) {
                IconAction(Glyph.BACK, "Back", { ui.jamOpen = false }, tint = Color.White)
                Title("Jam", Modifier.padding(start = 4.dp), color = Color.White)   // design I: the serif heading, as on the web
            }
            if (!app.connect.available) {
                Body("Jams need a Jellyfin sign-in. Sign out and sign in with Jellyfin to listen together.", color = Color(0xCCFFFFFF), maxLines = 3)
                return@Column
            }
            // what plays, big on its own cover (owner, 30 Nov: "the Jam page needs a revamp so bad"; the web's jam-now)
            val snap = rememberSnap(app.player, app.prefs)
            if (snap.track == null) Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).background(sc.card).padding(20.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                KitTxt(if (jam.inJam) "PLAYING FOR EVERYONE" else "PLAYING NOW", KitStyle.LABEL, ipod = 12f, color = sc.accent)
                Title("Nothing playing yet", color = Color.White, maxLines = 2)
                Body("Play a song and it plays for the whole Jam.", color = Color(0xCCFFFFFF), maxLines = 3)
            }
            snap.track?.let { t ->
                Box(Modifier.fillMaxWidth().aspectRatio(1f).clip(RoundedCornerShape(24.dp)).background(sc.card)) {
                    ArtImage(t.artKey, Modifier.fillMaxSize())
                    Box(Modifier.fillMaxSize().background(androidx.compose.ui.graphics.Brush.verticalGradient(0.45f to Color.Transparent, 1f to Color(0xDD000000))))
                    Column(Modifier.align(Alignment.BottomStart).padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        KitTxt(if (jam.inJam) "PLAYING FOR EVERYONE" else "PLAYING NOW", KitStyle.LABEL, ipod = 12f, color = sc.accent)
                        Title(t.title, color = Color.White, maxLines = 2)
                        Body(t.artist, color = Color(0xCCFFFFFF), maxLines = 1)
                    }
                }
            }
            if (jam.inJam) {
                KitTxt(jam.groupName, KitStyle.SECTION, ipod = 20f, color = Color.White, weight = FontWeight.SemiBold)
                Small("Play, pause, skip or add songs as usual: they happen for everyone.", color = Color(0xCCFFFFFF), maxLines = 3)
                KitTxt("IN THE JAM", KitStyle.LABEL, ipod = 12f, color = Color(0x99FFFFFF), weight = FontWeight.Bold)
                for (p in jam.people) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Box(Modifier.size(36.dp).clip(CircleShape).background(sc.accent.copy(alpha = 0.3f)), contentAlignment = Alignment.Center) {
                        Body(p.take(1).uppercase(), weight = FontWeight.Bold, color = Color.White)
                    }
                    Body(p, color = Color.White)
                }
                // what plays next for everyone (the web's "Up next for everyone"), five at most
                val next = androidx.compose.runtime.remember(snap.track?.path, snap.index, snap.count, snap.rev) { app.player.upNext(5) }
                if (next.isNotEmpty()) {
                    KitTxt("UP NEXT FOR EVERYONE", KitStyle.LABEL, ipod = 12f, color = Color(0x99FFFFFF), weight = FontWeight.Bold)
                    for ((_, t) in next) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        ArtImage(t.artKey, Modifier.size(40.dp).clip(RoundedCornerShape(8.dp)))
                        Column(Modifier.weight(1f)) {
                            Body(t.title, color = Color.White, weight = FontWeight.SemiBold, maxLines = 2)
                            Small(t.artist, color = Color(0xBBFFFFFF), maxLines = 2)
                        }
                    }
                }
                val ctx = androidx.compose.ui.platform.LocalContext.current
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                    // Invite (2c6): the people on this server, one by one, each with a notification; the Jam's link with the share sheet is still in the list
                    InviteButton("jam", jam.groupId ?: "", jam.groupName.ifBlank { "the Jam" }, primary = true, link = {
                        val web = app.prefs.flacieWebUrl.trimEnd('/')
                        if (web.isBlank()) app.ui.say("No link: open FLACie on the web once so this phone learns its address", warn = true)
                        else {
                            val send = android.content.Intent(android.content.Intent.ACTION_SEND).setType("text/plain")
                                .putExtra(android.content.Intent.EXTRA_TEXT, "$web/jam").putExtra(android.content.Intent.EXTRA_SUBJECT, "Join my Jam on FLACie")
                            try { ctx.startActivity(android.content.Intent.createChooser(send, "Invite").addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (_: Exception) { }
                        }
                    })
                    GlossPill("Leave the Jam", { jam.leave() }, height = 40.dp)
                }
            } else {
                Title("Listen together", color = Color.White)
                Small("Everyone in a Jam hears the same song at the same moment, and anyone can play, pause, skip or add songs.", color = Color(0xCCFFFFFF), maxLines = 3)
                GlossPill("Start a Jam", { jam.start() }, primary = true, icon = Glyph.JAM, height = 44.dp)
                KitTxt("JOIN ONE", KitStyle.LABEL, ipod = 12f, color = Color(0x99FFFFFF), weight = FontWeight.Bold)
                if (jam.groups.isEmpty()) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Small("No Jams going on right now.", color = Color(0x99FFFFFF), modifier = Modifier.weight(1f))
                    GlossPill("Look again", { jam.loadGroups() }, height = 36.dp)
                }
                for (g in jam.groups) Column(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Color(0x14FFFFFF)).padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Body(g.name, weight = FontWeight.SemiBold, color = Color.White)
                    Small(g.people.joinToString(", ").ifBlank { "Nobody yet" }, color = Color(0xBBFFFFFF), maxLines = 2)
                    GlossPill("Join", { jam.join(g) }, primary = true, height = 36.dp)
                }
            }
            jam.status?.let { Small(it, color = Color(0xFFFFB0B0), maxLines = 4) }
        }
    }
    }
}
