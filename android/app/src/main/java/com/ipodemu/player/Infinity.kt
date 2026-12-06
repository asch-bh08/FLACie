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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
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
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import com.ipodemu.library.Track

/**
 * Where the [InfinityPair]'s covers sit: one ring round the big cover, the picked place at the top (12 o'clock). Every Quick pick and then every
 * playlist is on it, but only the seven round the top are out; they shrink and fade toward the sides and the rest wait behind the middle (mockup 11,
 * owner 6 Dec: "combine 01 and 03, there's too many covers on 03 but we need that many quick picks"). Pure, unit-tested; the web's flacie.js
 * orbitDial uses the same numbers.
 */
object DialLayout {
    /** The angle between neighbouring covers (radians): three a side reach about 137 degrees from the top. */
    const val STEP = Math.PI * 0.76 / 3
    /** How many places either side of the top a cover is still out (it fades over the last 0.9). */
    const val VISIBLE = 3.3

    /** Cover [k]'s place from the top when the ring has turned to [pos] (cover pos at the top), in -n/2..n/2: the ring loops. */
    fun offset(k: Int, pos: Float, n: Int): Float { var o = ((k - pos) % n + n) % n; if (o >= n / 2f) o -= n; return o }
    /** Its angle: -PI/2 (the top) plus [o] places clockwise. */
    fun angle(o: Float): Double = -Math.PI / 2 + o * STEP
    /** Its size, 1 at the top down to 0.58 at the edge of what shows. */
    fun scale(o: Float): Float { val f = (kotlin.math.abs(o) / VISIBLE.toFloat()).coerceAtMost(1f); return 1f - .42f * f * f }
    /** How much of it shows: whole near the top, fading out past [VISIBLE]. */
    fun alpha(o: Float): Float = ((VISIBLE.toFloat() - kotlin.math.abs(o)) / .9f).coerceIn(0f, 1f)
    /** The cover at the top. */
    fun index(pos: Float, n: Int): Int = if (n == 0) 0 else ((kotlin.math.round(pos).toInt() % n) + n) % n

    /** The ring's sizes for a square [side] dp across: a cover, the ring's radius (to the covers' centres), the big cover in the middle. */
    data class Sizes(val cover: Float, val radius: Float, val middle: Float)
    fun sizes(side: Float, width: Float = side): Sizes {
        val half = side / 2
        val cover = (half * .36f).coerceAtMost(118f)
        val radius = half - cover * .55f - 2f
        return Sizes(cover, radius, minOf((radius - cover * .62f) * 1.38f, width * .5f))
    }
}

/** One choice on the [InfinityPair]: a quick pick (a song) or a playlist; [rows] are what is in it (its album's songs, or the playlist's). */
data class InfinityItem(val key: String, val artKey: String?, val title: String, val sub: String, val play: () -> Unit, val rows: () -> List<Track>, val open: () -> Unit, val now: Boolean = false)

/**
 * Home's selector, mockup 11 (owner, 6 Dec): one ring round the big cover with every Quick pick and then every playlist, seven out at a time
 * ([DialLayout]). A slow drag round the ring turns it and it snaps cover by cover with a tick; a quick flick up or down stays the page's scroll; it
 * drifts slowly on its own, and the pick stays put until a tap or a turn; a tap on any cover picks it and turns it to the top. The switch jumps
 * to Quick picks or Your playlists and lights up for the half the pick is in; the line under the ring says where you are. The big cover in the
 * middle (a rounded square) plays. Under it its name and its first songs. The web's Home has the same dial (OrbitDial.razor).
 */
@Composable
fun InfinityPair(picks: List<InfinityItem>, lists: List<InfinityItem>, onChosen: (String?) -> Unit = {}) {
    val all = remember(picks, lists) { picks + lists }
    if (all.isEmpty()) return
    val n = all.size
    val sc = LocalScheme.current
    val haptic = LocalHapticFeedback.current
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    val nowAt = all.indexOfFirst { it.now }.coerceAtLeast(0)
    // the pick, by key, so it survives the lists being rebuilt (a new song played, the hour moving on)
    var pickKey by rememberSaveable { mutableStateOf(all[nowAt].key) }
    val pick = all.indexOfFirst { it.key == pickKey }.let { if (it < 0) nowAt else it }
    // where the ring has turned to, in covers: cover pos is at the top; unbounded, wrapped by the count so it loops
    val pos = remember(n) { androidx.compose.animation.core.Animatable(pick.toFloat()) }
    val cur = all[pick]
    val onList = pick >= picks.size
    LaunchedEffect(cur.key) { onChosen(cur.artKey) }
    val spring = androidx.compose.animation.core.spring<Float>(dampingRatio = .8f, stiffness = 300f)
    var touchedAt by remember { mutableStateOf(0L) }
    fun bring(k: Int) = scope.launch {
        val d = DialLayout.offset(k, pos.value, n)
        pos.animateTo(kotlin.math.round(pos.value + d), spring)
    }
    fun choose(k: Int) { touchedAt = System.currentTimeMillis(); pickKey = all[k].key; bring(k) }
    // the drift: about a cover every 25 s, paused for 5 s after any touch, off with reduced motion; it never changes the pick (owner, 4 Dec)
    if (Tweaks.motion) LaunchedEffect(n) {
        while (true) {
            delay(40)
            if (System.currentTimeMillis() - touchedAt > 5000 && !pos.isRunning) pos.snapTo(pos.value + .0016f)   // 0.04 covers a second, as the web
        }
    }
    BoxWithConstraints(Modifier.fillMaxWidth().semantics { contentDescription = "Quick picks and your playlists" }) {
        val w = maxWidth.value
        // square, as wide as the screen allows; on the Fold open and a tablet up to 620 dp, so it fills them instead of floating
        val side = minOf(w - 8f, 620f, androidx.compose.ui.platform.LocalConfiguration.current.screenHeightDp * .66f)
        val sz = DialLayout.sizes(side, w)
        val c = side / 2
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
            // the switch: jumps to each half, lit for the half the pick is in
            Row(Modifier.clip(RoundedCornerShape(50)).background(Color(0x47000000)).padding(3.dp), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                if (picks.isNotEmpty()) DialChip("Quick picks", !onList) { choose(0) }
                if (lists.isNotEmpty()) DialChip("Your playlists", onList) { choose(picks.size) }
            }
            Box(Modifier.size(side.dp).pointerInput(n) {
                // a slow drag round the ring turns it; a quick flick up or down is the page's (owner, 4 Dec: "I keep accidentally doing it when trying
                // to scroll down the home screen"). Watched before the covers see the touch, so a drag that starts on a cover still turns the ring.
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
                    val slop = viewConfiguration.touchSlop
                    val cx = c * density; val cy = c * density
                    fun ang(o: Offset) = kotlin.math.atan2(o.y - cy, o.x - cx)
                    var last = ang(down.position); var turning = false
                    var lastTop = DialLayout.index(pos.value, n)
                    while (true) {
                        val ev = awaitPointerEvent(PointerEventPass.Initial)
                        val ch = ev.changes.firstOrNull { it.id == down.id } ?: break
                        if (!ch.pressed) break
                        val dx = ch.position.x - down.position.x; val dy = ch.position.y - down.position.y
                        if (!turning) {
                            if (kotlin.math.abs(dx) < slop && kotlin.math.abs(dy) < slop) continue
                            val quick = ch.uptimeMillis - down.uptimeMillis < 110
                            if (kotlin.math.abs(dy) > kotlin.math.abs(dx) * 1.1f && quick) break
                            turning = true; last = ang(ch.position)
                        }
                        ch.consume(); touchedAt = System.currentTimeMillis()
                        val a = ang(ch.position); var da = a - last; if (da > Math.PI) da -= (2 * Math.PI).toFloat(); if (da < -Math.PI) da += (2 * Math.PI).toFloat(); last = a
                        val to = pos.value - (da / DialLayout.STEP).toFloat()
                        scope.launch { pos.snapTo(to) }
                        val top = DialLayout.index(to, n)
                        if (top != lastTop) { lastTop = top; haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove) }
                    }
                    if (turning) scope.launch {
                        pos.animateTo(kotlin.math.round(pos.value), spring)
                        pickKey = all[DialLayout.index(pos.value, n)].key
                    }
                }
            }) {
                // the ring's band, faint, behind the covers
                Canvas(Modifier.fillMaxSize()) {
                    drawCircle(Color.White.copy(alpha = .06f), sz.radius * density, Offset(c * density, c * density), style = Stroke(sz.cover * 1.05f * density))
                }
                for (k in 0 until n) {
                    val o = DialLayout.offset(k, pos.value, n)
                    val al = DialLayout.alpha(o)
                    if (al <= .02f) continue
                    val a = DialLayout.angle(o)
                    val s = DialLayout.scale(o)
                    val d = sz.cover
                    val x = c + sz.radius * Math.cos(a).toFloat(); val y = c + sz.radius * Math.sin(a).toFloat()
                    val on = k == pick
                    val shape = RoundedCornerShape((d * .22f).dp)
                    val it = all[k]
                    ArtImage(it.artKey, Modifier.offset((x - d / 2).dp, (y - d / 2).dp).size(d.dp)
                        .graphicsLayer { alpha = al; scaleX = s; scaleY = s }
                        .border(if (on) 3.dp else 1.dp, if (on) sc.accent else Color.White.copy(alpha = .14f), shape).clip(shape)
                        .clickable { choose(k) }
                        .semantics { contentDescription = (if (k >= picks.size) "Playlist " else "") + it.title + ", " + it.sub; selected = on; role = Role.Button },
                        thumb = true, corner = (d * .22f).dp)
                }
                // the notch over the middle points at the top place
                Canvas(Modifier.align(Alignment.Center).offset(y = (-(sz.middle / 2) - 14f).dp).size(14.dp, 9.dp)) {
                    drawPath(Path().apply { moveTo(size.width / 2, 0f); lineTo(size.width, size.height); lineTo(0f, size.height); close() }, Color(0xFFF4EFE6))
                }
                // the chosen one, big in the middle, a rounded square; a tap plays it
                val centreShape = RoundedCornerShape((sz.middle * .18f).dp)
                Box(Modifier.align(Alignment.Center).size(sz.middle.dp).border(5.dp, Palette.bg, centreShape).border(7.dp, sc.accent, centreShape).clip(centreShape)
                    .clickable(onClick = cur.play).semantics { contentDescription = "Play ${cur.title}"; role = Role.Button }) {
                    ArtImage(cur.artKey, Modifier.fillMaxSize(), corner = (sz.middle * .18f).dp)
                }
            }
            MonoLabel(if (onList) "Playlists  ${pick - picks.size + 1}/${lists.size}" else "Quick picks  ${pick + 1}/${picks.size}", color = sc.onBg.copy(alpha = .75f))
            Column(Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 4.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                MonoLabel(if (onList) "Playlist" else if (cur.now) "Playing now" else "Quick pick", color = sc.accent)
                SerifTitle(cur.title, size = 24f, maxLines = 1, align = TextAlign.Center, italicWords = 0)
                KitTxt(cur.sub, KitStyle.SMALL, ipod = 12f, color = sc.onBgDim, maxLines = 1)
            }
            // what is in the chosen one: its first three songs; See all opens it
            val rows = remember(cur.key) { cur.rows().take(3) }
            if (rows.isNotEmpty()) Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp)) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    MonoLabel((if (onList) "In " else "From the album · ") + (if (onList) cur.title else rows.first().album.ifBlank { cur.title }), Modifier.weight(1f))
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

/** One side of the dial's switch: cream when on (the web's .odial-chips). */
@Composable
private fun DialChip(word: String, on: Boolean, onClick: () -> Unit) {
    val shape = RoundedCornerShape(50)
    Box(Modifier.heightIn(min = 40.dp).clip(shape).then(if (on) Modifier.background(Color(0xFFF4EFE6), shape) else Modifier)
        .clickable(onClick = onClick).semantics { role = Role.Tab; selected = on; contentDescription = word }.padding(horizontal = 16.dp), contentAlignment = Alignment.Center) {
        KitTxt(word, KitStyle.SMALL, ipod = 13f, weight = FontWeight.SemiBold, color = if (on) Color(0xFF1A1714) else Color(0xC7F4EFE6))
    }
}

private fun timeOf(ms: Long): String { val s = ms / 1000; return "${s / 60}:${(s % 60).toString().padStart(2, '0')}" }
