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
import androidx.compose.foundation.layout.Spacer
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
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.animation.core.animateFloat
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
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
 * Home's selector (owner, 3 Dec, after b149.8: "use the space better, the album art in the middle bigger, a semi circle on either edge that rotates
 * with the pics, an infinite carousel"): Quick picks on a half circle at the left edge and the playlists on one at the right, each turned by a
 * sideways swipe and looping; the cover facing the middle is the one chosen on that side, and the last side touched shows big in the middle (round
 * for a song, spinning while it plays; a rounded square for a playlist). A tap on the middle plays it (no separate Play button); a tap on a cover
 * turns it to the middle. Under it its name and its first songs. Up and down stay the page's scroll.
 */
@Composable
fun InfinityPair(picks: List<InfinityItem>, lists: List<InfinityItem>, onChosen: (String?) -> Unit = {}) {
    if (picks.isEmpty() && lists.isEmpty()) return
    val sc = LocalScheme.current
    val haptic = LocalHapticFeedback.current
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    var onList by rememberSaveable { mutableStateOf(picks.isEmpty()) }
    val step = 26f
    // each ring's turn in degrees: cover k sits at k * step + turn (0 faces the middle); unbounded, wrapped, so it loops
    val turnL = remember(picks.size) { androidx.compose.animation.core.Animatable(-(picks.indexOfFirst { it.now }.coerceAtLeast(0)) * step) }
    val turnR = remember(lists.size) { androidx.compose.animation.core.Animatable(0f) }
    fun idx(turn: Float, n: Int) = if (n == 0) 0 else (((kotlin.math.round(-turn / step).toInt()) % n) + n) % n
    // what is picked on each side, apart from where the ring has turned to (owner, 4 Dec: "make them spin on their own and you can tap on any"): the
    // rings drift round by themselves; a tap on any cover picks it; a swipe on one side turns that side and picks the cover it stops on
    var pickL by rememberSaveable { mutableStateOf(picks.indexOfFirst { it.now }.coerceAtLeast(0)) }
    var pickR by rememberSaveable { mutableStateOf(0) }
    val curIsList = (onList && lists.isNotEmpty()) || picks.isEmpty()
    val cur = if (curIsList) lists[pickR.coerceIn(0, lists.size - 1)] else picks[pickL.coerceIn(0, picks.size - 1)]
    LaunchedEffect(cur.key) { onChosen(cur.artKey); haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove) }
    fun settle(a: androidx.compose.animation.core.Animatable<Float, androidx.compose.animation.core.AnimationVector1D>, n: Int, right: Boolean) = scope.launch {
        a.animateTo(kotlin.math.round(a.value / step) * step, androidx.compose.animation.core.spring(dampingRatio = .8f, stiffness = 300f))
        if (right) pickR = idx(a.value, n) else pickL = idx(a.value, n)
    }
    fun bring(a: androidx.compose.animation.core.Animatable<Float, androidx.compose.animation.core.AnimationVector1D>, k: Int, n: Int) = scope.launch {
        val now = -a.value / step; var d = (k - now) % n; if (d > n / 2f) d -= n; if (d < -n / 2f) d += n
        a.animateTo(-kotlin.math.round(now + d) * step, androidx.compose.animation.core.spring(dampingRatio = .8f, stiffness = 300f))
    }
    // the drift: a cover every 6 s or so, both rings, paused for 5 s after any touch (and with reduced motion off)
    var touchedAt by remember { mutableStateOf(0L) }
    // (25 small steps a second, not every frame: a slow drift, light on the battery; off with reduced motion)
    if (Tweaks.motion) LaunchedEffect(picks.size, lists.size) {
        while (true) {
            delay(40)
            if (System.currentTimeMillis() - touchedAt > 5000 && !turnL.isRunning && !turnR.isRunning) {
                turnL.snapTo(turnL.value - .18f); turnR.snapTo(turnR.value - .18f)
            }
        }
    }
    // the playing song in the middle turns like a record (as the old carousel's did)
    val spin by androidx.compose.animation.core.rememberInfiniteTransition(label = "spin").animateFloat(0f, 360f,
        androidx.compose.animation.core.infiniteRepeatable(androidx.compose.animation.core.tween(18000, easing = androidx.compose.animation.core.LinearEasing)), label = "spin")
    BoxWithConstraints(Modifier.fillMaxWidth().semantics { contentDescription = "Quick picks and your playlists" }) {
        val w = maxWidth.value
        val wide = w >= 600f
        // the middle one and the two half circles side by side, never on top of each other: each ring's innermost cover stops short of the middle one
        val centreD = (w * .5f).coerceAtMost(if (wide) 320f else 300f)
        val coverD = if (wide) (w * .1f).coerceIn(56f, 84f) else (w * .14f).coerceIn(44f, 64f)
        val r = (w * .4f).coerceAtMost(170f)            // the up-and-down radius
        val inner = (w - centreD) / 2 - 10f - coverD / 2   // where the cover facing the middle sits (its centre)
        // across: a circle on a phone; on the Fold open or a tablet an oval reaching from the screen's edge to the middle one, so the rings fill the
        // room either side instead of leaving it empty (owner, 4 Dec: "there's clearly spaces either side, make it fit well")
        val rx = if (wide) inner - (coverD / 2 + 10f) else r
        val h = maxOf(centreD + 24f, 2 * r * .94f + coverD)
        val cy = h / 2
        Column(Modifier.fillMaxWidth()) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
                MonoLabel("Quick picks", color = sc.onBg.copy(alpha = .75f)); Spacer(Modifier.weight(1f)); MonoLabel("Your playlists", color = sc.onBg.copy(alpha = .75f))
            }
            Box(Modifier.fillMaxWidth().height(h.dp)) {
                // ONE touch area for both rings (b149.11 had a full-size one per ring, the playlists' on top: Quick picks could not be tapped and a swipe
                // on them turned the playlists): a swipe turns the ring on the half of the screen it starts on
                var dragRight by remember { mutableStateOf(false) }
                Box(Modifier.fillMaxSize().pointerInput(picks.size, lists.size) {
                    detectHorizontalDragGestures(
                        onDragStart = { o -> dragRight = (o.x / density) > w / 2 && lists.isNotEmpty() || picks.isEmpty(); touchedAt = System.currentTimeMillis() },
                        onDragEnd = { if (dragRight) settle(turnR, lists.size, true) else settle(turnL, picks.size, false); onList = dragRight },
                        onDragCancel = { if (dragRight) settle(turnR, lists.size, true) else settle(turnL, picks.size, false) },
                    ) { ch, dx ->
                        ch.consume(); touchedAt = System.currentTimeMillis()
                        val t = if (dragRight) turnR else turnL
                        scope.launch { t.snapTo(t.value + (if (dragRight) -dx else dx) * .35f / density) }
                    }
                }) {
                    for (right in listOf(false, true)) {
                        val items = if (right) lists else picks
                        if (items.isEmpty()) continue
                        val turn = if (right) turnR else turnL
                        val n = items.size
                        val pick = if (right) pickR else pickL
                        // the ring's centre is off the edge (a phone) or at it (an oval on a wide screen)
                        val ox = if (right) w - inner + rx else inner - rx
                        for (k in 0 until n) {
                            // wrapped by the number of covers, not 360 degrees, so the loop is seamless however many there are
                            var rel = (k + turn.value / step) % n; if (rel >= n / 2f) rel -= n; if (rel < -n / 2f) rel += n
                            val a = rel * step
                            if (kotlin.math.abs(a) > 80f) continue
                            val rad = Math.toRadians(a.toDouble())
                            val x = ox + (if (right) -1 else 1) * rx * Math.cos(rad).toFloat(); val y = cy + r * Math.sin(rad).toFloat()
                            val on = (right == curIsList) && k == pick
                            val d = if (on) coverD * 1.12f else coverD
                            val shape = if (right) RoundedCornerShape((d * .28f).dp) else CircleShape
                            val it = items[k]
                            ArtImage(it.artKey, Modifier.offset((x - d / 2).dp, (y - d / 2).dp).size(d.dp)
                                .graphicsLayer { alpha = 1f - (kotlin.math.abs(a) / 80f) * .45f }
                                .border(if (on) 3.dp else 2.dp, if (on) sc.accent else Color.White.copy(alpha = .2f), shape).clip(shape)
                                .clickable { touchedAt = System.currentTimeMillis(); onList = right; if (right) pickR = k else pickL = k; bring(turn, k, n) }
                                .semantics { contentDescription = (if (right) "Playlist " else "") + it.title + ", " + it.sub; selected = on; role = Role.Button },
                                corner = if (right) (d * .28f).dp else (d / 2).dp)
                        }
                    }
                }
                // the chosen one, big in the middle; a tap plays it
                val centreShape = if (curIsList) RoundedCornerShape((centreD * .18f).dp) else CircleShape
                Box(Modifier.align(Alignment.Center).size(centreD.dp).border(5.dp, Palette.bg, centreShape).border(7.dp, sc.accent, centreShape).clip(centreShape)
                    .clickable(onClick = cur.play).semantics { contentDescription = "Play ${cur.title}"; role = Role.Button }) {
                    ArtImage(cur.artKey, Modifier.fillMaxSize().graphicsLayer { if (!curIsList && cur.now) rotationZ = spin }, corner = if (curIsList) (centreD * .18f).dp else (centreD / 2).dp)
                }
            }
            Column(Modifier.fillMaxWidth().padding(horizontal = 24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                MonoLabel(if (curIsList) "Playlist" else if (cur.now) "Playing now" else "Quick pick", color = sc.accent)
                SerifTitle(cur.title, size = 24f, maxLines = 1, align = TextAlign.Center, italicWords = 0)
                KitTxt(cur.sub, KitStyle.SMALL, ipod = 12f, color = sc.onBgDim, maxLines = 1)
            }
            // what is in the chosen one: its first three songs; See all opens it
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
