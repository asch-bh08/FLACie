package com.ipodemu.player

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.ipodemu.library.FlacieWebClient
import com.ipodemu.library.Invite
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Together (owner, 18 Dec, 2h0: "…"), as
 * the web's /together: the invites waiting (Join, or put away), what you are on now with Invite, and a jam or live stations to start. Opening it marks
 * the invites seen, so they stop being notices; they still wait here.
 */
@Composable
fun TogetherScreen(nav: PlayerNav, inviteNow: Boolean = false) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    val scope = rememberCoroutineScope()
    var invites by remember { mutableStateOf<List<Invite>?>(null) }
    var on by remember { mutableStateOf<Triple<String, String, String>?>(null) }
    var tick by remember { mutableStateOf(0) }
    LaunchedEffect(tick, app.invites.waiting) {
        val got = withContext(Dispatchers.IO) { try { FlacieWebClient(app.prefs).together() } catch (_: Exception) { null } }
        if (got != null) {
            invites = got.first; on = got.second
            withContext(Dispatchers.IO) { for (i in got.first.filter { !it.seen }) FlacieWebClient(app.prefs).seenInvite(i.id) }
        } else if (invites == null) invites = emptyList()
    }
    SeenEffect(Unit) { while (true) { delay(15_000); tick++ } }
    FramePage(nav, "Together") {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
            Column(Modifier.widthIn(max = 560.dp).fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Section("Invites for you", Modifier.semantics { heading() })
                val list = invites
                if (list != null && list.isEmpty()) Small("No invites right now. When someone invites you to a jam or a live station, it waits here.", maxLines = 4)
                list?.forEachIndexed { n, i ->
                    Row(
                        Modifier.fillMaxWidth().entranceRise(0L, n).clip(RoundedCornerShape(Kit.rCard)).background(Kit.glassFill).border(1.dp, Kit.glassRim, RoundedCornerShape(Kit.rCard))
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Box(Modifier.size(36.dp).clip(CircleShape).background(sc.accent.copy(alpha = .3f)), contentAlignment = Alignment.Center) {
                            KitTxt(i.from.take(1).uppercase().ifEmpty { "?" }, KitStyle.SMALL, ipod = 15f, weight = FontWeight.Bold)
                        }
                        Column(Modifier.weight(1f)) {
                            KitTxt(i.name, KitStyle.SMALL, ipod = 15f, weight = FontWeight.Bold, maxLines = 2)
                            Small("${i.from} · ${if (i.kind == "jam") "Jam" else "Live station"} · ${ago(i.at)}", maxLines = 2)
                        }
                        GlossPill("Join", { app.invites.join(i); invites = invites?.filter { it.id != i.id } }, primary = true, height = 40.dp)
                        Box(Modifier.size(40.dp).clip(RoundedCornerShape(12.dp)).semantics { contentDescription = "Put away the invite to ${i.name}" }.lively()
                            .clickable { app.invites.putAway(i); invites = invites?.filter { it.id != i.id } }, contentAlignment = Alignment.Center) {
                            GlyphIcon(Glyph.CLOSE, Modifier.size(18.dp), sc.onBgDim)
                        }
                    }
                }
                on?.let { (kind, what, name) ->
                    Section("On now", Modifier.padding(top = 8.dp).semantics { heading() })
                    Row(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(Kit.rCard)).background(Kit.glassFill).border(1.dp, Kit.glassRim, RoundedCornerShape(Kit.rCard)).padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        GlyphIcon(if (kind == "jam") Glyph.JAM else Glyph.DJ, Modifier.size(24.dp), sc.accent)
                        Column(Modifier.weight(1f)) {
                            KitTxt(name, KitStyle.SMALL, ipod = 15f, weight = FontWeight.Bold, maxLines = 2)
                            Small(if (kind == "jam") "Your jam" else "Live station")
                        }
                        InviteButton(kind, what, name, primary = true, startOpen = inviteNow)
                    }
                }
                Section("Listen together", Modifier.padding(top = 8.dp).semantics { heading() })
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    TogetherTile("Start a Jam", "Everyone in it hears the same songs", Glyph.JAM, Modifier.weight(1f)) { nav.push(Screen.Jam) }
                    TogetherTile("Live stations", "Tune in with others, or start your own", Glyph.DJ, Modifier.weight(1f)) { nav.push(Screen.Stations) }
                }
            }
        }
    }
}

@Composable
private fun TogetherTile(title: String, sub: String, glyph: Glyph, modifier: Modifier, onClick: () -> Unit) {
    val sc = LocalScheme.current
    // big letters: the picture stands over the words, which get the whole tile, and no word is broken in two (26 Dec)
    val over = androidx.compose.ui.platform.LocalDensity.current.fontScale > 1.3f
    val room = (minOf(androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp, 640) - 44) / 2f - 24f - if (over) 0f else 32f
    WholeWords("$title $sub", room, 14.5f) { if (over) Column(
        modifier.clip(RoundedCornerShape(Kit.rCard)).background(Kit.glassFill).border(1.dp, Kit.glassRim, RoundedCornerShape(Kit.rCard))
            .semantics { contentDescription = title }.lively().clickable(onClick = onClick).padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        GlyphIcon(glyph, Modifier.size(22.dp), sc.accent)
        KitTxt(title, KitStyle.SMALL, ipod = 14.5f, weight = FontWeight.Bold, maxLines = 3)
        Small(sub, maxLines = 6)
    } else Row(
        modifier.heightIn(min = kitSizes().row).clip(RoundedCornerShape(Kit.rCard)).background(Kit.glassFill).border(1.dp, Kit.glassRim, RoundedCornerShape(Kit.rCard))
            .semantics { contentDescription = title }.lively().clickable(onClick = onClick).padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        GlyphIcon(glyph, Modifier.size(22.dp), sc.accent)
        Column(Modifier.weight(1f)) {
            KitTxt(title, KitStyle.SMALL, ipod = 14.5f, weight = FontWeight.Bold, maxLines = 2)
            Small(sub, maxLines = 3)
        }
    } }
}

private fun ago(at: Long): String {
    val m = ((System.currentTimeMillis() - at) / 60_000).toInt()
    return if (m < 1) "just now" else if (m < 60) "$m min ago" else "${m / 60} h ago"
}
