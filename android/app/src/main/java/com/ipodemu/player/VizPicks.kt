package com.ipodemu.player

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin

/*
 * The five visualisers picked on 22 Dec (3t1), the web's own (flacie.js "the five picked on 22 Dec"), number for number: the cover breathing with the beat (the
 * main one), ribbons, bars round the cover, hills and drops. They move by the clock, not by the frame: the same at 60 and 120 Hz.
 */

/** What they remember between two frames, and the beat they all follow. */
internal class VizMind {
    /** The beat, 0..1: up at once, down slowly. */
    var e = 0f; private set
    /** How loud everything above the bass is. */
    var all = 0f; private set
    /** Their own clock, seconds: stands still while the song is paused. */
    var t = 0f; private set
    var dt = 0f; private set
    /** True on the frame a beat lands. */
    var hit = false; private set
    private var avg = Float.NaN; private var rest = 0f; private var lastNs = 0L
    private var v = FloatArray(0)
    val path = Path()

    class Ring(val x: Float, val y: Float, val k: Float) { var a = 0f }
    val rings = ArrayList<Ring>(); private var drops = 0
    val rows = ArrayDeque<FloatArray>(); var go = 0f

    private fun band(freq: IntArray, nyq: Float, f0: Float, f1: Float): Float {
        val b0 = (f0 / nyq * freq.size).toInt(); val b1 = max(b0 + 1, ceil(f1 / nyq * freq.size).toInt()); var s = 0; var n = 0
        for (k in b0 until min(b1, freq.size)) { s += freq[k]; n++ }
        return if (n == 0) 0f else s / n / 255f
    }

    fun pulse(freq: IntArray, nyq: Float, ns: Long, playing: Boolean) {
        dt = if (lastNs == 0L) 0f else ((ns - lastNs) / 1e9f).coerceIn(0f, .1f); lastNs = ns
        val low = band(freq, nyq, 30f, 160f)
        avg = if (avg.isNaN()) low else avg + (low - avg) * min(1f, dt * 1.6f)
        val kick = min(1f, max(0f, (low - avg) * 5) + low * .35f)
        e += (kick - e) * min(1f, dt * (if (kick > e) 26 else 5)); all += (band(freq, nyq, 160f, 8000f) - all) * min(1f, dt * 6)
        if (playing) t += dt
        rest -= dt; hit = playing && low - avg > .07f && rest <= 0f; if (hit) rest = .26f
    }

    /** How loud each of [n] steps from deep to high is, 0..1, rising quickly and falling smoothly. */
    fun steps(freq: IntArray, nyq: Float, n: Int): FloatArray {
        if (v.size != n) v = FloatArray(n)
        val hi = min(nyq, 15000f)
        for (i in 0 until n) {
            val f0 = 35 * (hi / 35).pow(i / n.toFloat()) / nyq * freq.size; val f1 = 35 * (hi / 35).pow((i + 1) / n.toFloat()) / nyq * freq.size; var m = 0f
            // (several deep steps share one slice of the analysis: read between two slices, so they lean into each other instead of standing as one block)
            if (f1 - f0 < 1) { val b = f0.toInt(); val k = f0 - b; m = freq[b] * (1 - k) + (freq.getOrElse(b + 1) { 0 }) * k } else for (k in f0.toInt() until min(ceil(f1).toInt(), freq.size)) m = max(m, freq[k].toFloat())
            val to = min(1f, (m / 255f).pow(1.7f) * (1 + .8f * i / n)); v[i] += (to - v[i]) * min(1f, dt * (if (to > v[i]) 30 else 7))
        }
        return v
    }

    /** A beat drops a ring; the old ones widen and go. */
    fun water(playing: Boolean) {
        if (hit && rings.size < 9) { val b = drops++; rings.add(Ring(.5f + sin(b * 2.4f) * .26f, .5f + cos(b * 1.7f) * .24f, .45f + min(.55f, e * .7f))) }
        if (playing) for (r in rings) r.a += dt
        rings.removeAll { it.a >= 4.2f }
    }

    /** The hills' rows, newest first: nine new ones a second, the bass in the middle. */
    fun roll(freq: IntArray, nyq: Float, playing: Boolean) {
        val s = steps(freq, nyq, WIDE / 2)
        while (rows.size <= ROWS) rows.addLast(FloatArray(WIDE))
        if (playing) go += dt * 9
        while (go >= 1f) { go--; val row = rows.removeLast(); for (i in 0 until WIDE) row[i] = s[min(WIDE / 2 - 1, abs(i - (WIDE - 1) / 2f).toInt())] * (.62f + .38f * sin(i * 1.7f + t * 5).pow(2)); rows.addFirst(row) }
    }

    companion object {
        const val WIDE = 34
        const val ROWS = 26
        val ALL = setOf("breath", "ribbons", "round", "hills", "drops")
        fun has(mode: String) = mode in ALL

        private fun lum(c: Color) = (c.red * .2126f + c.green * .7152f + c.blue * .0722f) * 255
        /** Three colours of the cover that show on the dark ground: the main one, its next one, and the main one lightened (a dark one is lifted). */
        fun three(accent: Color, tone: Color, pal: List<Color>): List<Color> {
            fun lift(c: Color): Color { var x = c; for (i in 0 until 8) { if (lum(x) >= 92) break; x = lerp(x, Color.White, .16f) }; return x }
            fun far(c: Color) = (abs(c.red - accent.red) + abs(c.green - accent.green) + abs(c.blue - accent.blue)) * 255 > 90
            return listOf(lift(accent), lift(pal.firstOrNull(::far) ?: lerp(accent, tone, .5f)), lerp(lift(accent), Color.White, .45f))
        }
    }
}

/** The playing song's cover for the two that show it; [small]: a tile on the wall. */
@Composable
internal fun vizCover(small: Boolean): ImageBitmap? {
    val app = LocalApp.current
    val bmp = rememberArt(rememberSnap(app.player, app.prefs).track?.artKey, thumb = small, full = !small)
    return remember(bmp) { bmp?.asImageBitmap() }
}

@Composable
internal fun vizColours(accent: Color, tone: Color): List<Color> {
    val app = LocalApp.current
    val key = rememberSnap(app.player, app.prefs).track?.artKey
    return remember(accent, tone, key) { VizMind.three(accent, tone, key?.let { CoverColourMemo.shared[it]?.second }?.map { Color(it) } ?: emptyList()) }
}

private fun DrawScope.coverAt(m: VizMind, img: ImageBitmap?, tone: Color, c: Offset, s: Float, r: Float) {
    m.path.rewind(); m.path.addRoundRect(RoundRect(Rect(c.x - s / 2, c.y - s / 2, c.x + s / 2, c.y + s / 2), CornerRadius(r)))
    if (img == null) { drawPath(m.path, tone); return }
    val k = min(img.width, img.height)
    clipPath(m.path) {
        drawImage(img, IntOffset((img.width - k) / 2, (img.height - k) / 2), IntSize(k, k), IntOffset((c.x - s / 2).roundToInt(), (c.y - s / 2).roundToInt()), IntSize(s.roundToInt(), s.roundToInt()), filterQuality = FilterQuality.Medium)
    }
}

internal fun DrawScope.vizPick(mode: String, m: VizMind, freq: IntArray, nyq: Float, ns: Long, playing: Boolean, cols: List<Color>, tone: Color, cover: ImageBitmap?) {
    m.pulse(freq, nyq, ns, playing)
    val w = size.width; val h = size.height; val mid = Offset(w / 2, h / 2); val calm = !Tweaks.motion; val (a, b, light) = cols
    when (mode) {
        "breath" -> {
            val s = min(w, h) * .54f * (if (calm) 1f else 1 + m.e * .045f)
            for (g in 0..1) {
                val col = if (g == 0) b else a; val r = s * (if (g == 0) 1.9f else 1.4f) * (.8f + m.e * .3f); val k = (if (g == 0) .42f else .7f) * (.32f + m.e * .68f)
                // (gone before the graph's own edges, wide or tall, so it is never cut off by them)
                scale(min(w / 2, r) / 100f, min(h / 2, r) / 100f, mid) {
                    drawCircle(Brush.radialGradient(.25f to col.copy(alpha = k), .6625f to col.copy(alpha = k * .34f), 1f to col.copy(alpha = 0f), center = mid, radius = 100f), 100f, mid)
                }
            }
            coverAt(m, cover, tone, mid, s, min(22.dp.toPx(), s * .09f))
        }
        "ribbons" -> for (r in 0..2) {
            val n = 56; val amp = h * (.06f + m.all * .1f + m.e * .2f * (1 - r * .22f) + r * .02f) * (if (calm) .4f else 1f); val y0 = h / 2 + (r - 1) * h * .065f; val pi = PI.toFloat()
            fun y(k: Float, add: Float) = y0 + (sin(k * 5.2f + m.t * (1.1f + r * .35f) + r * 1.9f + add) * amp + sin(k * 11 - m.t * 1.7f + r) * amp * .28f) * sin(k * pi)
            m.path.rewind(); m.path.moveTo(0f, y(0f, 0f))
            for (i in 1..n) { val k = i / n.toFloat(); m.path.lineTo(k * w, y(k, 0f)) }
            for (i in n downTo 0) { val k = i / n.toFloat(); m.path.lineTo(k * w, y(k, .5f) + h * (.008f + .055f * sin(k * pi))) }
            m.path.close(); val c = cols[r]
            drawPath(m.path, Brush.horizontalGradient(listOf(c.copy(alpha = 0f), c.copy(alpha = .82f), c.copy(alpha = 0f))))
        }
        "round" -> {
            val q = min(w, h); val s = q * .4f; val r = s * .79f; val half = 48; val v = m.steps(freq, nyq, half); val lw = max(1.5f.dp.toPx(), 2 * PI.toFloat() * r / (half * 2) * .46f)
            coverAt(m, cover, tone, mid, s, min(22.dp.toPx(), s * .12f))
            for (i in 0 until half * 2) {
                val k = if (i < half) i else half * 2 - 1 - i; val at = (i + .5f) / half * PI.toFloat() + PI.toFloat() / 2; val l = q * (.012f + v[k] * .15f); val dir = Offset(cos(at), sin(at))
                drawLine(lerp(a, light, k / half.toFloat()), mid + dir * r, mid + dir * (r + l), lw, StrokeCap.Round)
            }
        }
        "hills" -> {
            m.roll(freq, nyq, playing); val n = VizMind.WIDE
            for (r in VizMind.ROWS downTo 0) {
                val d = min(1f, (r + m.go) / VizMind.ROWS); val z = (1 - d).pow(1.7f); val y = h * (.3f + z * .64f); val wide = w * (.5f + z * .75f); val row = m.rows[r]
                m.path.rewind(); m.path.moveTo(w / 2 - wide / 2, y)
                for (i in 0 until n) m.path.lineTo(w / 2 - wide / 2 + i / (n - 1f) * wide, y - row[i] * h * .3f * (.25f + z * .75f) * sin(i / (n - 1f) * PI.toFloat()))
                m.path.lineTo(w / 2 + wide / 2, y); drawPath(m.path, Color.Black, blendMode = BlendMode.Clear); drawPath(m.path, lerp(a, light, d).copy(alpha = .12f + z * .88f), style = Stroke((.8f + z * 1.4f).dp.toPx()))
            }
        }
        "drops" -> {
            m.water(playing)
            for (r in m.rings) for (j in 0..2) {
                val q = r.a - j * .28f; if (q <= 0) continue
                val rx = q * max(w * .2f, h * .22f); val o = max(0f, 1 - q / 3.6f) * (1 - j * .28f) * r.k
                drawOval(cols[if (j == 0) 2 else j - 1].copy(alpha = o), Offset(r.x * w - rx, r.y * h - rx * .42f), Size(rx * 2, rx * .84f), style = Stroke((2.6f - j * .6f).dp.toPx()))
            }
        }
    }
}
