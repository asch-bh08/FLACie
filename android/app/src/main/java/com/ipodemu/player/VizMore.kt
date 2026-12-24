package com.ipodemu.player

import android.graphics.Bitmap
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.media3.common.util.UnstableApi
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

// The five visualisers picked on 22 Dec (3t1): Breathing cover (car mode's; in the player the big cover itself breathes, VizCover.kt), Ribbons, Round bars, Landscape and Drops. The web's are the same
// (viz-more.js); keep the two alike.

/** The playing song's cover, for the graphs that show it and for their colours (null: no cover). */
internal val LocalVizArt = compositionLocalOf<String?> { null }

/** The graphs that are pictures, not scales: they go from edge to edge of the screen. */
internal val EDGE_GRAPHS = setOf("dust", "aura", "breathe", "ribbons", "hills", "drops")

/** One motion for every graph: [k] is how many sixtieths of a second since the last drawing, so a 120 Hz screen and the wall's 30 a second move alike. */
internal object VizMotion {
    /** Up quickly but never in one jump, down like something with weight. */
    fun ease(from: Float, to: Float, fall: Float, k: Float): Float =
        if (to > from) from + (to - from) * (1 - .35f.pow(k)) else max(to, from - fall * k * (.6f + .8f * from))
    /** The share of the way to go in [k] steps, when one step keeps [keep] of the distance. */
    fun share(keep: Float, k: Float): Float = 1 - keep.pow(k)
}

/**
 * How hard the bass hits now, 0 to 1, whatever the volume: measured between the quietest and the loudest bass of the last few seconds.
 * [level]: that, quick up and slow down. [hit]: a new beat began in this drawing.
 */
internal class VizBeat {
    var level = 0f; private set
    var raw = 0f; private set
    var hit = false; private set
    private var lo = Float.NaN; private var hi = 0f; private var since = 9f
    fun step(bass: Float, k: Float) {
        val s = k / 60
        if (lo.isNaN()) { lo = bass; hi = bass }
        lo = if (bass < lo) bass + (lo - bass) * exp(-s * 12) else lo + (bass - lo) * (1 - exp(-s * .5f))
        hi = if (bass > hi) bass else hi + (bass - hi) * (1 - exp(-s * .35f))
        val v = if (bass < .05f) 0f else ((bass - lo) / max(.1f, hi - lo)).coerceIn(0f, 1f).pow(1.4f); val was = raw
        since += s; hit = v > .5f && v - was > .12f && since > .22f; if (hit) since = 0f
        raw = if (v > was) v else was + (v - was) * (1 - exp(-s * 9))
        level += (v - level) * (1 - exp(-s * (if (v > level) 30 else 7)))
    }
}

/** A ring on the water: where, how old in seconds, how strong, and which of the cover's colours. */
internal class VizRing(val x: Float, val y: Float, val strength: Float, val colour: Int) { var age = 0f }

/** What the five remember from one drawing to the next. */
internal class VizMemory {
    val beat = VizBeat(); var levels = FloatArray(0); var mid = 0f; var t = 0f; val e = FloatArray(3)
    val rows = ArrayDeque<FloatArray>(); var at = 0f; var made = 0
    val rings = ArrayList<VizRing>(); var beats = 0
    var art: ImageBitmap? = null; var old: ImageBitmap? = null; var fade = 1f
    val path = Path(); val clip = Path()
}

/** The cover (for the graphs that show it) and three of its colours, deep sounds to high: the accent, then two others the cover has. */
@Composable
internal fun rememberVizLook(accent: Color, wantsCover: Boolean, small: Boolean): Pair<ImageBitmap?, List<Color>> {
    val key = LocalVizArt.current
    val bmp: Bitmap? = rememberArt(key, thumb = !wantsCover, full = wantsCover && !small)
    var six by remember { mutableStateOf(CoverColourMemo.shared.startFor(key)?.second) }
    LaunchedEffect(key, bmp) { if (key == null) six = null else (CoverColourMemo.shared[key] ?: bmp?.let { withContext(Dispatchers.Default) { coverReading(key, it) } })?.let { six = it.second } }
    val image = remember(bmp, wantsCover) { if (wantsCover) bmp?.asImageBitmap() else null }
    return image to remember(accent, six) { listOf(accent, six?.getOrNull(1)?.let { Color(it) } ?: accent, six?.getOrNull(2)?.let { Color(it) } ?: accent) }
}

/** The colour [t] (0 to 1) of the way along [pal]. */
internal fun hueAt(pal: List<Color>, t: Float): Color { val x = t.coerceIn(0f, 1f) * (pal.size - 1); val i = x.toInt().coerceAtMost(pal.size - 2); return androidx.compose.ui.graphics.lerp(pal[i], pal[i + 1], x - i) }

@UnstableApi
private fun Gfx.beat(): Float { val b = st.more.beat; b.step(if (playing) band(30f, 150f) else 0f, k); return b.level }

/** [n] loudnesses from deep to high, each up quickly and down softly. */
@UnstableApi
private fun Gfx.levels(n: Int): FloatArray {
    val m = st.more; if (m.levels.size != n) m.levels = FloatArray(n)
    val hi = min(nyq, 14000f)
    for (i in 0 until n) {
        val from = (35 * (hi / 35).pow(i / n.toFloat()) / nyq * a.bins).toInt(); val to = max(from + 1, ceil(35 * (hi / 35).pow((i + 1) / n.toFloat()) / nyq * a.bins).toInt())
        var x = 0; for (q in from until min(to, a.bins)) x = max(x, a.freq[q])
        val v = min(1f, (x / 255f).pow(1.7f) * (1 + .8f * i / n)); val was = m.levels[i]
        m.levels[i] = if (v > was) was + (v - was) * VizMotion.share(.35f, k) else max(v, was - .035f * k * (.5f + was))
    }
    return m.levels
}

/** The cover with round corners; a new song's comes in over the old one's. */
@UnstableApi
private fun Gfx.cover(cx: Float, cy: Float, s: Float, r: Float, scale: Float) {
    val m = st.more
    if (art !== m.art) { m.old = m.art; m.art = art; m.fade = if (m.old == null || art == null) 1f else 0f }
    if (m.fade < 1f) m.fade = min(1f, m.fade + k / 24) else m.old = null
    val z = s * scale; val x = cx - z / 2; val y = cy - z / 2
    m.clip.rewind(); m.clip.addRoundRect(RoundRect(Rect(Offset(x, y), Size(z, z)), CornerRadius(r * scale)))
    d.clipPath(m.clip) {
        fun put(b: ImageBitmap, alpha: Float) { val q = min(b.width, b.height); drawImage(b, IntOffset((b.width - q) / 2, (b.height - q) / 2), IntSize(q, q), IntOffset(x.toInt(), y.toInt()), IntSize(ceil(z).toInt() + 1, ceil(z).toInt() + 1), alpha) }
        val now = m.art
        if (now == null) drawRect(Brush.linearGradient(pal, Offset(x, y), Offset(x + z, y + z)), Offset(x, y), Size(z, z))
        else { m.old?.let { put(it, 1f) }; put(now, m.fade) }
    }
}

/** Breathing cover: the cover itself, with light in its own colours spilling out from behind it on every beat. */
@UnstableApi
internal fun Gfx.breathe() {
    val m = st.more; val e = beat(); val calm = !Tweaks.motion; val cx = w / 2; val cy = h / 2; val s = min(w, h) * .62f
    m.mid += ((if (playing) band(200f, 2500f) else 0f) - m.mid) * VizMotion.share(.9f, k)
    if (playing && !calm) m.t += k / 60
    fun light(i: Int, size: Float, o: Float, dx: Float, dy: Float) {
        val r = s * size * (.66f + (if (calm) .06f else .24f) * e); val x = cx + dx * s; val y = cy + dy * s; val al = o * (.26f + .3f * m.mid + .55f * e); val c = pal[i]
        // it ends inside its space at the top and the foot, so no edge cuts it (a card on the wall cuts it anyway)
        val ry = if (small) r else min(r, min(y, h - y))
        d.withTransform({ scale(1f, ry / r, Offset(x, y)) }) {
            drawCircle(Brush.radialGradient(.16f to c.copy(alpha = al.coerceAtMost(1f)), .6f to c.copy(alpha = al * .34f), 1f to c.copy(alpha = 0f), center = Offset(x, y), radius = r), r, Offset(x, y), blendMode = BlendMode.Plus)
        }
    }
    light(0, 1.62f, .5f, 0f, 0f); light(1, 1.2f, .62f, cos(m.t * .5f) * .16f, sin(m.t * .5f) * .12f); light(2, 1.2f, .5f, -cos(m.t * .4f) * .16f, -sin(m.t * .4f) * .12f)
    cover(cx, cy, s, min(22 * dp, s * .09f), 1 + (if (calm) 0f else .045f * e))
}

/** Ribbons: three smooth ribbons of the cover's colours, for the bass, the middle and the highs, that swell with their part of the song. */
@UnstableApi
internal fun Gfx.ribbons() {
    val m = st.more; val e = beat(); val calm = if (Tweaks.motion) 1f else .4f; val size = min(h / 560, 1.5f * dp)
    fun part(i: Int, from: Float, to: Float, up: Float) { val v = if (playing) min(1f, band(from, to).pow(1.2f) * up) else 0f; m.e[i] += (v - m.e[i]) * VizMotion.share(if (v > m.e[i]) .7f else .93f, k) }
    part(0, 30f, 160f, 1f); part(1, 160f, 2000f, 1.4f); part(2, 2000f, 12000f, 2.4f)
    if (playing) m.t += k / 60 * calm * (.8f + .5f * m.e[1])
    val t = m.t; val step = max(4 * dp, w / 120)
    for (r in 0..2) {
        val amp = (18 + 74 * m.e[r] + 46 * e * (1 - r * .3f)) * calm * size; val mid = h / 2 + (r - 1) * 30 * size
        fun y(x: Float, late: Float): Float {
            val p = x / w; val en = sin(p * PI.toFloat())
            return mid + sin(p * 5.2f + t * (1.1f + r * .35f) + r * 1.9f + late) * amp * en + sin(p * 11 - t * 1.7f + r) * amp * .28f * en + (if (late > 0f) (4 + en * (18 + 16 * m.e[r])) * size else 0f)
        }
        val p = m.path; p.rewind(); p.moveTo(0f, y(0f, 0f))
        var x = step; while (x < w + step) { val q = min(x, w); p.lineTo(q, y(q, 0f)); x += step }
        x = w; while (x > -step) { val q = max(x, 0f); p.lineTo(q, y(q, .5f)); x -= step }
        p.close(); val o = .62f + .3f * m.e[r]; val c = pal[r]
        d.drawPath(p, Brush.horizontalGradient(0f to c.copy(alpha = 0f), .25f to c.copy(alpha = o), .75f to c.copy(alpha = o), 1f to c.copy(alpha = 0f), startX = 0f, endX = w))
    }
}

/** Round bars: fine bars in a ring, tall where the sound is loud, round a light that swells with the beat (no cover in it since 4j4). */
@UnstableApi
internal fun Gfx.halo() {
    val n = 48; val lev = levels(n); val e = beat(); val box = min(w, h); val cx = w / 2; val cy = h / 2; val s = box * .4f; val r = s * .79f; val room = box / 2 - r - 4 * dp
    val lr = r * (.62f + (if (Tweaks.motion) .3f else .1f) * e); val c0 = hueAt(pal, 0f); val c1 = hueAt(pal, .5f)
    d.drawCircle(androidx.compose.ui.graphics.Brush.radialGradient(0f to c0.copy(alpha = .5f + .4f * e), .6f to c1.copy(alpha = .2f + .2f * e), 1f to c1.copy(alpha = 0f), center = Offset(cx, cy), radius = lr), lr, Offset(cx, cy))
    val lw = max(1.6f * dp, PI.toFloat() * r / n * .5f)
    for (i in 0 until n) {
        val l = 3 * dp + lev[i] * (room - 3 * dp); val c = hueAt(pal, i / (n - 1f))
        for (side in 0..1) { val g = PI.toFloat() / 2 + (if (side == 0) 1 else -1) * (i + .5f) / n * PI.toFloat(); val x = cos(g); val y = sin(g); d.drawLine(c, Offset(cx + x * r, cy + y * r), Offset(cx + x * (r + l), cy + y * (r + l)), lw, StrokeCap.Round) }
    }
}

/** Landscape: the last seconds of sound as hills that roll away; the bass in the middle, the newest nearest. */
@UnstableApi
internal fun Gfx.hills() {
    val m = st.more; val deep = 18; val n = 26; val lev = levels(n / 2)
    if (playing) m.at += k / 60 * (if (Tweaks.motion) 6.5f else 2f)
    if (m.rows.isEmpty()) m.rows.addFirst(FloatArray(n))
    while (m.at >= 1f) {
        m.at -= 1f; val row = if (m.rows.size > deep) m.rows.removeLast() else FloatArray(n)
        for (i in 0 until n) row[i] = lev[abs(i - (n - 1) / 2f).toInt()] * (.72f + .28f * sin(i * 1.7f + m.made * .6f))
        m.made++; m.rows.addFirst(row)
    }
    val tall = min(h * .3f, 150 * dp)
    for (r in m.rows.indices.reversed()) {
        val far = min(1f, (r + m.at) / deep); val z = (1 - far).pow(1.7f); val y = h * .24f + z * h * .7f; val wide = w * (.5f + z * .62f); val x0 = w / 2 - wide / 2; val row = m.rows[r]
        fun px(i: Int) = x0 + i / (n - 1f) * wide
        fun py(i: Int) = y - row[i] * tall * (.25f + z * .75f) * sin(i / (n - 1f) * PI.toFloat())
        val p = m.path; p.rewind(); p.moveTo(x0, y); for (i in 1 until n - 1) if (r > 7) p.lineTo(px(i), py(i)) else p.quadraticBezierTo(px(i), py(i), (px(i) + px(i + 1)) / 2, (py(i) + py(i + 1)) / 2); p.lineTo(x0 + wide, y)
        val fade = min(1f, (1 - far) * 5)
        d.drawPath(p, ground.copy(alpha = fade))
        d.drawPath(p, hueAt(pal, far).copy(alpha = (.15f + z * .85f) * fade), style = Stroke((1 + z * 1.4f) * dp, join = StrokeJoin.Round))
    }
}

/** Drops: each beat drops a ring on still water; a quiet song stays almost still. */
@UnstableApi
internal fun Gfx.drops() {
    val m = st.more; val e = beat()
    if (m.beat.hit) { val b = m.beats++; m.rings.add(VizRing(w / 2 + sin(b * 2.4f) * w * .2f, h / 2 + cos(b * 1.7f) * h * .18f, .55f + .45f * m.beat.raw, b % 3)); if (m.rings.size > 12) m.rings.removeAt(0) }
    // the water's own faint light, so a quiet part is not an empty page
    val c = Offset(w / 2, h / 2)
    d.withTransform({ scale(w / h, 1f, c) }) { drawCircle(Brush.radialGradient(listOf(pal[0].copy(alpha = .1f + .1f * e), pal[0].copy(alpha = 0f)), c, h / 2), h / 2, c) }
    if (playing) for (r in m.rings) r.age += k / 60 * (if (Tweaks.motion) 1f else .5f)
    m.rings.removeAll { it.age >= 4.2f }
    val reach = min(w * .24f, h * .2f)
    for (r in m.rings) for (j in 0..2) {
        val q = r.age - j * .28f; if (q <= 0f) continue; val rx = q * reach; val o = max(0f, 1 - q / 3.6f) * (1 - j * .28f) * r.strength
        d.drawOval(pal[r.colour].copy(alpha = o), Offset(r.x - rx, r.y - rx * .42f), Size(rx * 2, rx * .84f), style = Stroke((2.8f - j * .7f) * dp))
    }
}
