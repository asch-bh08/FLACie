package com.ipodemu.player

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.ipodemu.library.Track

/**
 * Where the [InfinityPair]'s covers sit: a figure of eight (a lemniscate of Bernoulli) across the width. Quick picks go round the left loop and the
 * playlists round the right one, on their outer parts, clear of the middle where the loops cross (the chosen one is shown big there). Pure, unit-tested.
 */
object InfinityLayout {
    /** The point at [t] (radians) on a lemniscate of half-width [a] centred on ([cx], [cy]): t = 0 is the right tip, t = PI the left one. */
    fun point(t: Double, a: Double, cx: Double, cy: Double): Pair<Double, Double> {
        val d = 1 + Math.sin(t) * Math.sin(t)
        return (cx + a * Math.cos(t) / d) to (cy + a * Math.sin(t) * Math.cos(t) / d)
    }
    /** How far either side of a loop's tip the covers spread (radians): wide enough to use the loop, short of the crossing in the middle. */
    const val SPREAD = 0.82
    /** The angle of cover [k] of [n] on the [left] or right loop, spread evenly round its tip. */
    fun angle(k: Int, n: Int, left: Boolean): Double = (if (left) Math.PI else 0.0) + if (n <= 1) 0.0 else -SPREAD + 2 * SPREAD * k / (n - 1)
}

/** One choice on the [InfinityPair]: a quick pick (a song) or a playlist; [rows] are what is in it (its album's songs, or the playlist's). */
data class InfinityItem(val key: String, val artKey: String?, val title: String, val sub: String, val play: () -> Unit, val rows: () -> List<Track>, val open: () -> Unit, val now: Boolean = false)

/**
 * Home's selector, mockup 23 (owner, 3 Dec: "23 but the playlist ... displayed as a rounder square in the centre like it is in the picker wheel,
 * also use the space below it well"): Quick picks round the left loop of an infinity sign and the playlists round the right one; the chosen one
 * big where the loops cross (round for a song, a rounded square for a playlist) with Play; under it its name, and the first songs in it.
 * A tap on a cover only chooses it (and Home takes its colours, [onChosen]); only Play or a song row plays. Up and down stay the page's scroll.
 */
@Composable
fun InfinityPair(picks: List<InfinityItem>, lists: List<InfinityItem>, onChosen: (String?) -> Unit = {}) {
    if (picks.isEmpty() && lists.isEmpty()) return
    val sc = LocalScheme.current
    val haptic = LocalHapticFeedback.current
    // the chosen one: the side (true = a playlist) and its place; the song playing now if it is a quick pick, else the first
    var onList by rememberSaveable { mutableStateOf(picks.isEmpty()) }
    var at by rememberSaveable { mutableIntStateOf(picks.indexOfFirst { it.now }.coerceAtLeast(0)) }
    val side = if (onList) lists else picks
    val cur = side.getOrNull(at) ?: (picks.firstOrNull() ?: lists.first())
    val curIsList = (onList && lists.getOrNull(at) != null) || picks.isEmpty()
    LaunchedEffect(cur.key) { onChosen(cur.artKey) }
    fun choose(list: Boolean, i: Int) { if (list != onList || i != at) haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove); onList = list; at = i }
    BoxWithConstraints(Modifier.fillMaxWidth().semantics { contentDescription = "Quick picks and your playlists" }) {
        val w = maxWidth
        val h = 340.dp
        val a = (w.value * .47f).toDouble(); val cx = w.value / 2.0; val cy = 170.0
        // bigger (owner, 3 Dec: "too small ... we won't be able to tell what song it is")
        val coverD = 60.dp; val chosenD = 72.dp; val centreD = 128.dp
        Column(Modifier.fillMaxWidth()) {
            Box(Modifier.fillMaxWidth().height(h)) {
                // the dotted figure of eight the covers sit on
                Canvas(Modifier.fillMaxSize()) {
                    val p = Path()
                    for (k in 0..120) { val (x, y) = InfinityLayout.point(k / 120.0 * Math.PI * 2, a, cx, cy); val o = Offset(x.toFloat() * density, y.toFloat() * density); if (k == 0) p.moveTo(o.x, o.y) else p.lineTo(o.x, o.y) }
                    drawPath(p, sc.onBg.copy(alpha = .16f), style = Stroke(width = 2.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(2.dp.toPx(), 8.dp.toPx()))))
                }
                MonoLabel("Quick picks", Modifier.padding(start = 16.dp, top = 4.dp), color = sc.onBg.copy(alpha = .75f))
                MonoLabel("Your playlists", Modifier.align(Alignment.TopEnd).padding(end = 16.dp, top = 4.dp), color = sc.onBg.copy(alpha = .75f))
                for ((list, items) in listOf(false to picks, true to lists)) items.take(5).forEachIndexed { i, it ->
                    val on = list == onList && i == at
                    val d = if (on) chosenD else coverD
                    val (x, y) = InfinityLayout.point(InfinityLayout.angle(i, minOf(items.size, 5), !list), a, cx, cy)
                    val shape = if (list) RoundedCornerShape(if (on) 18.dp else 14.dp) else CircleShape
                    ArtImage(it.artKey, Modifier.offset((x.toFloat() - d.value / 2).dp, (y.toFloat() - d.value / 2).dp).size(d)
                        .border(if (on) 3.dp else 2.dp, if (on) sc.accent else Color.White.copy(alpha = .2f), shape).clip(shape)
                        .clickable { choose(list, i) }
                        .semantics { contentDescription = (if (list) "Playlist " else "") + it.title + ", " + it.sub; selected = on; role = Role.Button },
                        corner = if (list) 14.dp else d / 2)
                }
                // the chosen one, big where the loops cross: round for a song, a rounded square for a playlist (the same shapes as on the loops)
                val centreShape = if (curIsList) RoundedCornerShape(30.dp) else CircleShape
                Box(Modifier.offset((cx.toFloat() - centreD.value / 2).dp, (cy.toFloat() - centreD.value / 2).dp).size(centreD)
                    .border(5.dp, Palette.bg, centreShape).border(7.dp, sc.accent, centreShape).clip(centreShape)
                    .clickable(onClick = cur.play).semantics { contentDescription = "Play ${cur.title}"; role = Role.Button }) {
                    ArtImage(cur.artKey, Modifier.fillMaxSize(), corner = if (curIsList) 30.dp else centreD / 2)
                }
                Box(Modifier.offset((cx.toFloat() + centreD.value / 2 - 30).dp, (cy.toFloat() + centreD.value / 2 - 30).dp).size(46.dp).clip(CircleShape)
                    .background(sc.accent).clickable(onClick = cur.play).semantics { contentDescription = "Play ${cur.title}"; role = Role.Button }, contentAlignment = Alignment.Center) {
                    GlyphIcon(Glyph.PLAY, Modifier.size(18.dp), Color(DesignColour.readableOn(sc.accent.toArgb())))
                }
                // its name under the crossing
                Column(Modifier.align(Alignment.BottomCenter).fillMaxWidth().padding(horizontal = 24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    MonoLabel(if (curIsList) "Playlist" else "Quick pick", color = sc.accent)
                    SerifTitle(cur.title, size = 24f, maxLines = 1, align = TextAlign.Center, italicWords = 0)
                    KitTxt(cur.sub, KitStyle.SMALL, ipod = 12f, color = sc.onBgDim, maxLines = 1)
                }
            }
            // the space under it (owner: "use the space below it well"): what is in the chosen one, its first three songs; See all opens it
            val rows = remember(cur.key) { cur.rows().take(3) }
            if (rows.isNotEmpty()) Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp)) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    MonoLabel((if (curIsList) "In " else "From the album · ") + (if (curIsList) cur.title else rows.first().album.ifBlank { cur.title }), Modifier.weight(1f))
                    KitTxt("See all", KitStyle.SMALL, ipod = 12f, color = sc.accent, weight = FontWeight.SemiBold,
                        modifier = Modifier.clip(RoundedCornerShape(10.dp)).clickable(onClick = cur.open).padding(horizontal = 10.dp, vertical = 10.dp).semantics { role = Role.Button })
                }
                val app = LocalApp.current
                rows.forEachIndexed { i, t ->
                    Row(Modifier.fillMaxWidth().heightIn(min = 52.dp).clip(RoundedCornerShape(10.dp)).clickable { app.player.play(rows, i, null, cur.title, from = "home") }
                        .semantics { contentDescription = "Play ${t.title} by ${t.artist}" }.padding(vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        ArtImage(t.artKey, Modifier.size(40.dp), thumb = true, corner = 9.dp)
                        Column(Modifier.weight(1f)) {
                            KitTxt(t.title, KitStyle.BODY, ipod = 14f, weight = FontWeight.SemiBold, maxLines = 1)
                            KitTxt(t.artist, KitStyle.SMALL, ipod = 12f, color = sc.onBgDim, maxLines = 1)
                        }
                        if (t.durationMs > 0) MonoLabel(timeOf(t.durationMs))
                    }
                }
            }
        }
    }
}

private fun timeOf(ms: Long): String { val s = ms / 1000; return "${s / 60}:${(s % 60).toString().padStart(2, '0')}" }
