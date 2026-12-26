package com.ipodemu.player

import java.io.File
import java.security.MessageDigest
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

/*
 * The pure parts of the Living Sleeve player (LivingSleeve.kt): nothing here touches Android, so each rule has a plain JVM test.
 * They are the same rules as the web player's (flacie.js npAccent, npWave, npWaveMake), so a song looks the same in both.
 */

/**
 * The two colours the whole screen takes from the cover: [main] (at one lightness for every cover, so dark text on it is easy to read: the play
 * button, the played part of the seek bar, the glow) and [second] (the next most common hue at about 32%, the darker field in the corner).
 * Both are opaque ARGB ints. [fromCover] is false for the warm default shown when a cover has nothing usable in it.
 */
data class SleeveColours(
    val main: Int, val second: Int, val fromCover: Boolean,
    // design I: the ground (the dark colour the cover fades into), the tone (tinted buttons and chips) and the text on the tone, from the second colour where the cover has plenty of it, else the main one
    val ground: Int = argb(22, 58, 63), val tone: Int = argb(36, 82, 90), val toneFg: Int = argb(231, 243, 240),
    // the cover's hue (degrees) and strength (0: a grey), and the glow behind the top of its page (3u8)
    val hue: Double = 0.0, val sat: Double = 0.0, val glow: Int = argb(44, 87, 92),   // (with 47, 93, 98 the quiet words of a page without a cover read at 4.3 to 1, 25 Dec)
    // how much of the cover's colour is of the one hue (1: all of it): a cover with a bit of every colour has none that leads
    val lead: Double = 1.0,
) {
    /** The cover has a colour a page can wear: not a grey, not a bit of everything (3u9: a very abstract cover falls back). */
    val leads: Boolean get() = fromCover && sat > 0 && lead >= LEAD

    companion object {
        /** The least share of a cover's colour that must be of one hue and its neighbours for it to lead (every hue alike: an eighth). */
        const val LEAD = .2
        val DEFAULT = SleeveColours(argb(232, 119, 79), argb(47, 93, 98), false)

        private fun argb(r: Int, g: Int, b: Int) = (0xFF shl 24) or (r shl 16) or (g shl 8) or b

        /**
         * Reads the colours from the cover's pixels (ARGB ints; the caller shrinks the picture to about 24 by 24 first, so this costs nothing).
         * The colour most of the cover is wins, helped by how strong it is, so a small bright speck doesn't beat it; deep colours count too
         * (a black and green cover once got the orange default: owner, 1 Nov). Hues are averaged round the colour wheel, in families of a
         * 15-degree bin and its neighbours. A cover with no real colour (black and white, greys) gets a plain grey; only no picture at all
         * gives [DEFAULT]. The strongest family gives [main], the next one at least 45 degrees away gives [second] (else the same hue).
         * The same rules as flacie.js coverColours.
         */
        fun extract(pixels: IntArray): SleeveColours {
            val bins = 24
            val w = DoubleArray(bins); val x = DoubleArray(bins); val y = DoubleArray(bins); val sat = DoubleArray(bins); val n = IntArray(bins)
            var all = 0; var coloured = 0
            for (p in pixels) {
                if ((p ushr 24) < 128) continue
                all++
                val r = ((p shr 16) and 255) / 255.0; val g = ((p shr 8) and 255) / 255.0; val b = (p and 255) / 255.0
                val mx = max(r, max(g, b)); val mn = min(r, min(g, b)); val l = (mx + mn) / 2; val d = mx - mn
                val s = if (d == 0.0) 0.0 else d / (1 - abs(2 * l - 1))
                // near black, near white and greys have no colour of their own (a very dark pixel's saturation is unreliable, so its chroma is checked too)
                if (l < .03 || l > .96 || s < .15 || d < .07) continue
                coloured++
                val h = 60 * when (mx) { r -> ((g - b) / d + 6) % 6; g -> (b - r) / d + 2; else -> (r - g) / d + 4 }
                val k = (h / (360.0 / bins)).toInt() % bins
                val wt = (.15 + s) * (.15 + s) * (.5 + .5 * min(1.0, l / .3)); val a = Math.toRadians(h)
                w[k] += wt; x[k] += cos(a) * wt; y[k] += sin(a) * wt; sat[k] += s; n[k]++
            }
            if (all == 0) return DEFAULT
            if (coloured < all * .04) return of(0.0, 0.0, 0.0, 0.0)
            // a colour family: a bin and its two neighbours, so a hue split across a bin edge stays one colour
            class Fam(val h: Double, val s: Double, val w: Double)
            val fams = (0 until bins).map { k ->
                var fw = 0.0; var fx = 0.0; var fy = 0.0; var fs = 0.0; var fn = 0
                for (j in k - 1..k + 1) { val i = (j + bins) % bins; fw += w[i]; fx += x[i]; fy += y[i]; fs += sat[i]; fn += n[i] }
                Fam((Math.toDegrees(atan2(fy, fx)) + 360) % 360, (fs / max(1, fn)).coerceIn(.3, .85), fw)
            }.sortedByDescending { it.w }
            val one = fams[0]
            val two = fams.firstOrNull { f -> f.w > one.w * .15 && min(abs(f.h - one.h), 360 - abs(f.h - one.h)) >= 45 } ?: one
            // the second colour stands behind the page and its menus only when the cover has plenty of it (at least half as much as the first), so a red
            // cover with a speck of green is red all over, not red buttons on green (owner, 15 Dec)
            val back = if (two.w >= one.w * .5) two else one
            return of(one.h, one.s, two.h, two.s, back.h, back.s).copy(lead = one.w / w.sum())
        }

        /**
         * Up to six of the cover's colours for the lyrics background (owner, 10 Dec: "…"): the biggest colour families first, at least 28 degrees
         * apart, each at least 3% of the coloured pixels and at its own lightness (kept between dim and bright), so a dark cover gives a dark page
         * and a pale one a pale page; the rest of the six are lighter and darker turns of those. A cover with no colour gives six soft greys, no
         * picture six of [DEFAULT]'s. The same rules, number for number, as flacie.js coverPalette (CoverPaletteTest holds the web's own answers).
         */
        fun palette(pixels: IntArray): List<Int> {
            val bins = 36
            val w = DoubleArray(bins); val x = DoubleArray(bins); val y = DoubleArray(bins); val sat = DoubleArray(bins); val light = DoubleArray(bins); val n = IntArray(bins)
            var all = 0; var coloured = 0; var grey = 0.0
            for (p in pixels) {
                if ((p ushr 24) < 128) continue
                all++
                val r = ((p shr 16) and 255) / 255.0; val g = ((p shr 8) and 255) / 255.0; val b = (p and 255) / 255.0
                val mx = max(r, max(g, b)); val mn = min(r, min(g, b)); val l = (mx + mn) / 2; val d = mx - mn
                if (d < .1 || l < .06 || l > .95) { grey += l; continue }
                val s = d / (1 - abs(2 * l - 1))
                coloured++
                val h = 60 * when (mx) { r -> ((g - b) / d + 6) % 6; g -> (b - r) / d + 2; else -> (r - g) / d + 4 }
                val k = (h / (360.0 / bins)).toInt() % bins
                val wt = (.2 + s) * (.4 + min(1.0, l / .35)); val a = Math.toRadians(h)
                w[k] += wt; x[k] += cos(a) * wt; y[k] += sin(a) * wt; sat[k] += s; light[k] += l; n[k]++
            }
            fun col(h: Double, s: Double, l: Double): Int {
                val a = s * min(l, 1 - l)
                fun f(m: Int): Int { val kk = (m + h / 30) % 12; return (255 * (l - a * max(-1.0, min(min(kk - 3, 9 - kk), 1.0)))).roundToInt() }
                return argb(f(0), f(8), f(4))
            }
            if (all == 0) return List(6) { i -> if (i % 2 == 0) DEFAULT.main else DEFAULT.second }
            if (coloured < all * .04) {
                val gl = (grey / max(1, all - coloured)).coerceIn(.3, .6)
                return listOf(gl, gl + .12, gl - .08, gl + .2, gl - .14, gl + .05).map { col(0.0, 0.0, it.coerceIn(.2, .75)) }
            }
            // a colour family: a bin and its two neighbours, as in [extract]
            class Fam(val h: Double, val s: Double, val l: Double, val w: Double, val n: Int)
            val fams = (0 until bins).map { k ->
                var fw = 0.0; var fx = 0.0; var fy = 0.0; var fs = 0.0; var fl = 0.0; var fn = 0
                for (j in k - 1..k + 1) { val i = (j + bins) % bins; fw += w[i]; fx += x[i]; fy += y[i]; fs += sat[i]; fl += light[i]; fn += n[i] }
                Fam((Math.toDegrees(atan2(fy, fx)) + 360) % 360, fs / max(1, fn), fl / max(1, fn), fw, fn)
            }.filter { it.n > 0 }.sortedByDescending { it.w }
            val picked = ArrayList<Fam>()
            for (f in fams) {
                if (picked.size == 6) break
                if (f.n < coloured * .03 && picked.isNotEmpty()) continue
                if (picked.any { p -> min(abs(f.h - p.h), 360 - abs(f.h - p.h)) < 28 }) continue
                picked += f
            }
            fun tone(f: Fam, by: Double) = col(f.h, f.s.coerceIn(.35, .9), (f.l + by).coerceIn(.32, .68))
            val out = picked.map { tone(it, 0.0) }.toMutableList()
            var i = 0
            while (out.size < 6) { out += tone(picked[i % picked.size], if (i % 2 == 0) .14 else -.14); i++ }
            return out
        }

        // the two colours at the lightnesses the screen uses (s 0: a grey)
        private fun of(h1: Double, s1: Double, h2: Double, s2: Double, h3: Double = h2, s3: Double = s2): SleeveColours {
            fun col(h: Double, s0: Double, l: Double, smax: Double = .85): Int {
                val s = min(smax, s0); val a = s * min(l, 1 - l)
                fun f(m: Int): Int { val kk = (m + h / 30) % 12; return (255 * (l - a * max(-1.0, min(min(kk - 3, 9 - kk), 1.0)))).roundToInt() }
                return argb(f(0), f(8), f(4))
            }
            // the accent and the glow at one lightness and strength for every cover, the hue its own (3u8, as the web's)
            val own = col(h1, s1, .5)
            return SleeveColours(ThemeColour.evenly(own, .79, .13), col(h2, s2, .32), true, col(h3, s3, .16, .5), col(h3, s3, .26, .45), col(h3, s3, .92, .4),
                h1, s1, ThemeColour.evenly(own, .42, .10))
        }
    }
}

/** The words around the title, the same rules as the web player's (NowPlaying.razor Lead, Last and WhereLine). */
object SleeveText {
    /** The title split for the serif heading: everything up to and including the last space, and the last word, which is set in italics. */
    fun split(title: String): Pair<String, String> {
        val s = title.trimEnd()
        val i = s.lastIndexOf(' ')
        return if (i < 0) "" to s else s.substring(0, i + 1) to s.substring(i + 1)
    }

    /** The line at the top: "ALBUM · TRACK n", the album alone without a number, else [fallback] (what is playing: a playlist's name). Never the
     *  source: its chip is already by the title (owner, 12 Dec: "…"). */
    fun where(album: String, trackNo: Int, fallback: String): String = when {
        album.isNotBlank() && trackNo > 0 -> "${album.uppercase()} · TRACK $trackNo"
        album.isNotBlank() -> album.uppercase()
        else -> fallback.uppercase()
    }

    /** A title longer than this gets the smaller heading (40 sp instead of 52), as on the web. */
    const val LONG_TITLE = 26
    /** A title longer than this gets the smallest heading and up to three lines (the web's h2.longer). */
    const val LONGER_TITLE = 44

    /**
     * The title's serif size as the web sets it (living-sleeve.css): a phone 40, 32 when long, 26 when longer, and 32 on a phone 760 dp tall or less;
     * a wide screen 52, 40 when long, 30 when longer. NowPlayingFit may cap it lower on a short screen.
     */
    fun titleSize(wide: Boolean, screenHeightDp: Int, title: String): Float {
        val n = title.length
        return when {
            wide -> if (n > LONGER_TITLE) 30f else if (n > LONG_TITLE) 40f else 52f
            n > LONGER_TITLE -> 26f
            n > LONG_TITLE || screenHeightDp <= 760 -> 32f
            else -> 40f
        }
    }

    /** The remote's top pill, where this phone's player names the album: "LISTENING ON KITCHEN", as the web's strip says it. */
    fun listeningOn(device: String): String = "LISTENING ON ${device.uppercase()}"

    /** The remote bar's small line, as the web's (RemoteNowPlaying.razor): "Artist · 1:02 / 3:45", the times only when the length is known. */
    fun remoteLine(artist: String, posMs: Long, durMs: Long, fmt: (Long) -> String): String =
        if (durMs > 0) "$artist · ${fmt(posMs.coerceIn(0, durMs))} / ${fmt(durMs)}" else artist
}

/**
 * The ring seek bar: the song's loudness as [BARS] bars round the play button, starting at 12 o'clock and going clockwise.
 * The same geometry as the web's (flacie.js drawRing and ringFrac).
 */
object RingSeek {
    const val BARS = 80

    /**
     * Where a touch at ([x], [y]) inside a [w] by [h] box falls on the ring, as a fraction of the song (0 at 12 o'clock, 0.25 at 3 o'clock),
     * or null when it is on the play button in the middle (inside 55% of the radius) or outside the ring, so a tap on play never seeks.
     */
    fun fraction(x: Float, y: Float, w: Float, h: Float): Float? {
        val dx = x - w / 2f; val dy = y - h / 2f
        val d = sqrt(dx * dx + dy * dy) / (min(w, h) / 2f)
        if (d < .55f || d > 1.05f) return null
        return angleFraction(dx, dy)
    }

    /** The fraction for a point relative to the centre, whatever its distance: used while a drag that started on the ring goes on. */
    fun angleFraction(dx: Float, dy: Float): Float {
        val a = (Math.atan2(dx.toDouble(), (-dy).toDouble()) / (2 * Math.PI)).toFloat()
        return ((a + 1f) % 1f).coerceIn(0f, 1f)
    }

    /** Whether bar [i] of [n] is in the played part (its middle is at or before [played]). */
    fun isPlayed(i: Int, n: Int, played: Float): Boolean = (i + .5f) / n <= played

    /** How many steps the bar being played fills in: too small to see one, and only that bar is drawn again for it. */
    const val STEPS = 12

    /** How far the next bar after the played ones is filled, 0..1 in [STEPS] steps: 1 is where it becomes a played one ([isPlayed]). */
    fun filling(n: Int, played: Float): Float = (played * n + .5f).let { val f = it - kotlin.math.floor(it); kotlin.math.floor(f * STEPS) / STEPS }

    /** How often to look, so each step is drawn: one step's time, between a frame and a tenth of a second. */
    fun lookEveryMs(n: Int, durationMs: Long): Long = if (n <= 0 || durationMs <= 0) 100 else (durationMs / n / STEPS).coerceIn(16, 100)
}

/**
 * The frame seek bar round the cover (the web's PC player, flacie.js frameGeo): the cover is a square of side [side] with corners of radius [corner];
 * the frame is that square grown by [gap] on every side, and the bars stand out from it. Positions are relative to the cover's centre, y down.
 * The walk starts at 12 o'clock and goes clockwise, so a fraction of the song is a fraction of the way round.
 */
class FrameSeek(val side: Float, corner: Float, val gap: Float) {
    /** Half the frame's side (from the centre to the middle of an edge). */
    val half = side / 2f + gap
    private val rr = min(corner + gap, half)
    private val straight = 2f * half - 2f * rr
    private val arc = (Math.PI / 2 * rr).toFloat()
    /** The length of the whole way round. */
    val perimeter = 4f * straight + 4f * arc

    /** The point at fraction [t] of the way round and the outward normal there: x, y, nx, ny. */
    fun walk(t: Float): FloatArray {
        var d = (((t % 1f) + 1f) % 1f) * perimeter
        val a = half
        fun corner(cx: Float, cy: Float, q0: Double, u: Float): FloatArray {
            val q = q0 + u / rr
            val c = Math.cos(q).toFloat(); val s = Math.sin(q).toFloat()
            return floatArrayOf(cx + rr * c, cy + rr * s, c, s)
        }
        val segs: List<Pair<Float, (Float) -> FloatArray>> = listOf(
            straight / 2f to { u -> floatArrayOf(u, -a, 0f, -1f) },
            arc to { u -> corner(a - rr, -a + rr, -Math.PI / 2, u) },
            straight to { u -> floatArrayOf(a, -a + rr + u, 1f, 0f) },
            arc to { u -> corner(a - rr, a - rr, 0.0, u) },
            straight to { u -> floatArrayOf(a - rr - u, a, 0f, 1f) },
            arc to { u -> corner(-a + rr, a - rr, Math.PI / 2, u) },
            straight to { u -> floatArrayOf(-a, a - rr - u, -1f, 0f) },
            arc to { u -> corner(-a + rr, -a + rr, Math.PI, u) },
            straight / 2f to { u -> floatArrayOf(-a + rr + u, -a, 0f, -1f) },
        )
        for ((len, f) in segs) { if (d <= len) return f(d); d -= len }
        return floatArrayOf(0f, -a, 0f, -1f)
    }

    /**
     * Where a touch at ([x], [y]) (relative to the cover's centre) falls on the frame, as a fraction of the song, or null when it is on the picture
     * itself, which is play / pause and never a seek. The nearest of 400 points round the frame wins, as on the web.
     */
    fun fraction(x: Float, y: Float): Float? {
        if (max(abs(x), abs(y)) < side / 2f) return null
        return nearest(x, y)
    }

    /** The nearest fraction round the frame to ([x], [y]), wherever it is: used while a drag that started on the frame goes on. */
    fun nearest(x: Float, y: Float): Float {
        var best = 0f; var bd = Float.MAX_VALUE
        for (i in 0 until 400) {
            val p = walk(i / 400f); val dx = p[0] - x; val dy = p[1] - y; val dd = dx * dx + dy * dy
            if (dd < bd) { bd = dd; best = i / 400f }
        }
        return best
    }

    /** How many 3-unit bars fit round the frame, never fewer than 60 (the web's rule: one bar every 2.3 bar widths). */
    fun bars(barWidth: Float): Int = max(60, (perimeter / (barWidth * 2.3f)).roundToInt())
}

/**
 * Turns decoded audio into the song's loudness shape: [slices] numbers from 0 to 255 along its length (the RMS of each slice, which follows the ear
 * better than peaks, scaled so the loudest slice is 255). Feed it the decoder's blocks in any order with their start times; only the first channel counts.
 */
class WaveSlicer(private val slices: Int, private val durationUs: Long) {
    private val sum = DoubleArray(slices)
    private val count = IntArray(slices)

    /** [samples] holds [count] interleaved 16-bit samples of [channels] channels, the first of which starts at [ptsUs]. */
    fun add(ptsUs: Long, samples: ShortArray, count: Int, channels: Int) {
        val slice = (ptsUs.coerceAtLeast(0L) * slices / durationUs).coerceIn(0L, (slices - 1).toLong()).toInt()
        val step = max(1, channels)
        var s = 0.0; var c = 0
        var i = 0
        while (i < count) { val v = samples[i].toDouble(); s += v * v; c++; i += step }
        sum[slice] += s; this.count[slice] += c
    }

    /** The shape so far: silence everywhere (and no division by zero) when nothing, or only silence, was decoded. */
    fun result(): IntArray {
        val rms = DoubleArray(slices) { if (count[it] == 0) 0.0 else sqrt(sum[it] / count[it]) }
        val peak = rms.max()
        return IntArray(slices) { if (peak <= 0.0) 0 else (255 * rms[it] / peak).roundToInt() }
    }

    companion object {
        /** Slices in a song's shape: the same 200 as the web. */
        const val SLICES = 200
        /** A slicer, or null when the song's length is not known (there is nothing to divide it by). */
        fun orNull(slices: Int, durationUs: Long): WaveSlicer? = if (durationUs > 0) WaveSlicer(slices, durationUs) else null
    }
}

/**
 * The exact shape measured from the sound as it is heard (the player's LiveAudio tap, before the volume): the energy of what was decoded since the last
 * look is put in the slice of the song the playhead is in. Slices not heard yet are FlacWave.UNKNOWN, so the frame-size estimate shows there; once every
 * slice has been heard the shape is complete and is kept. A jump of the playhead (a seek) drops that look's energy, which belonged to the old place.
 */
class HeardShape(private val durationMs: Long, private val slices: Int = WaveSlicer.SLICES) {
    private val sum = DoubleArray(slices)
    private val count = LongArray(slices)
    private var lastPos = -1L

    /** [sumSq] is the sum of squared samples (first channel, -1..1) of [n] frames decoded since the last call; [posMs] is where the playhead is now. */
    fun add(posMs: Long, sumSq: Double, n: Long, elapsedMs: Long) {
        if (durationMs <= 0 || n <= 0) { lastPos = posMs; return }
        val expected = if (lastPos < 0) posMs else lastPos + elapsedMs
        val jumped = lastPos >= 0 && kotlin.math.abs(posMs - expected) > 1500
        lastPos = posMs
        if (jumped) return
        val s = (posMs.coerceIn(0, durationMs - 1) * slices / durationMs).toInt()
        sum[s] += sumSq; count[s] += n
    }

    val complete: Boolean get() = count.all { it > 0 }
    val heard: Int get() = count.count { it > 0 }

    /** 0-255 between the 2nd and 98th percentiles of the heard slices' RMS (as FlacWave scales its estimate, so the two sit together), else UNKNOWN. */
    fun shape(): IntArray? {
        val rms = DoubleArray(slices) { if (count[it] > 0) sqrt(sum[it] / count[it]) else -1.0 }
        val known = rms.filter { it >= 0 }.sorted()
        if (known.size < 4) return null
        val lo = known[(known.size * .02).toInt()]; val hi = known[(known.size * .98).toInt().coerceAtMost(known.size - 1)]
        return IntArray(slices) { i ->
            if (rms[i] < 0) FlacWave.UNKNOWN else if (hi - lo < 1e-12) 128 else (255 * ((rms[i] - lo) / (hi - lo)).coerceIn(0.0, 1.0)).roundToInt()
        }
    }

    companion object {
        /** The heard slices over the estimate: what was measured wins, the rest keeps the estimate (or UNKNOWN). */
        fun merge(heard: IntArray?, estimate: IntArray?): IntArray? = when {
            heard == null -> estimate
            estimate == null -> heard
            else -> IntArray(heard.size) { if (heard[it] >= 0) heard[it] else estimate.getOrElse(it) { FlacWave.UNKNOWN } }
        }
    }
}

/** Shapes kept on disk, one small file per song (200 bytes), so a song is only ever decoded once. */
object WaveCache {
    /** The file name for a song: the SHA-1 of its path in hex (a path can hold characters a file name cannot, and can be very long). */
    fun key(path: String): String = MessageDigest.getInstance("SHA-1").digest(path.toByteArray()).joinToString("") { "%02x".format(it) }

    private val jellyfinId = Regex("/Audio/([0-9a-fA-F]{32})/")

    /** A Jellyfin song is kept by its item id, so the same song reached through another address (the server directly, or the FLACie account) shares one shape. */
    fun idKey(path: String): String = jellyfinId.find(path)?.groupValues?.get(1)?.lowercase()?.let { "jf$it" } ?: key(path)

    private fun file(dir: File, path: String, rough: Boolean = false) = File(dir, idKey(path) + if (rough) ".rough" else ".wave")

    /**
     * The saved shape, or null when there is none or the file is not exactly one shape long (a half-written file is never trusted). [rough] reads the
     * frame-size shape (FlacWave) instead of the decoded one; a shape saved by an older version under the path's hash is still found.
     */
    fun read(dir: File, path: String, rough: Boolean = false): IntArray? = try {
        val f = file(dir, path, rough).takeIf { it.isFile } ?: if (rough) null else File(dir, key(path) + ".wave")
        if (f == null || !f.isFile || f.length() != WaveSlicer.SLICES.toLong()) null else f.readBytes().let { b -> IntArray(b.size) { b[it].toInt() and 255 } }
    } catch (_: Exception) { null }

    /** The server's answer to GET /api/wave (a JSON array of 200 numbers from 0 to 255), or null when it is anything else. */
    fun parseJson(text: String): IntArray? {
        val s = text.trim()
        if (!s.startsWith("[") || !s.endsWith("]")) return null
        val parts = s.substring(1, s.length - 1).split(',').map { it.trim() }.filter { it.isNotEmpty() }
        if (parts.size != WaveSlicer.SLICES) return null
        val out = IntArray(parts.size)
        for (i in parts.indices) out[i] = parts[i].toIntOrNull()?.takeIf { it in 0..255 } ?: return null
        return out
    }

    fun write(dir: File, path: String, shape: IntArray, rough: Boolean = false) {
        try {
            dir.mkdirs()
            val tmp = File(dir, idKey(path) + ".tmp")
            tmp.writeBytes(ByteArray(shape.size) { shape[it].coerceIn(0, 255).toByte() })
            val dest = file(dir, path, rough)
            if (!tmp.renameTo(dest)) { dest.delete(); if (!tmp.renameTo(dest)) tmp.delete() }
        } catch (_: Exception) { }
    }
}

/** The seek bar's bars: a count that fits the width, and a height for each from the shape. */
object WaveBars {
    /** How many 3 dp bars with 2 dp gaps fit [widthPx] (never fewer than 8). */
    fun count(widthPx: Float, barPx: Float, gapPx: Float): Int = max(8, ((widthPx + gapPx) / (barPx + gapPx)).toInt())

    /**
     * Each bar's height as a fraction of the bar area, from 0.1 (quiet) to 1 (loudest): the loudest slice under it, so a short loud hit is never lost.
     * Until the shape is known ([shape] null) every bar is level at 0.4.
     */
    fun heights(shape: IntArray?, n: Int): FloatArray {
        if (shape == null || shape.isEmpty()) return FloatArray(n) { 0.4f }
        // a loudly mastered song lives between about 130 and 180 out of 255, so drawn as it is every bar looks the same: each song is stretched between
        // its own 3rd and 97th percentiles instead, as the web does (flacie.js npWave span / level)
        // a shape still being worked out from the download has bars it does not reach yet (FlacWave.UNKNOWN): those rest at the level height
        val sorted = shape.filter { it >= 0 }.sorted()
        if (sorted.isEmpty()) return FloatArray(n) { 0.4f }
        val p3 = sorted[(sorted.size * 3 / 100).coerceIn(0, sorted.size - 1)].toFloat()
        val p97 = sorted[(sorted.size * 97 / 100).coerceIn(0, sorted.size - 1)].toFloat()
        val span = p97 - p3
        val h = FloatArray(n) { i ->
            val a = (i.toLong() * shape.size / n).toInt().coerceAtMost(shape.size - 1)
            val b = max(a + 1, ((i + 1).toLong() * shape.size / n).toInt()).coerceAtMost(shape.size)
            var m = -1; for (k in a until b) m = max(m, shape[k])
            if (m < 0 || span <= 0f) 0.4f else 0.12f + 0.88f * ((m - p3) / span).coerceIn(0f, 1f)
        }
        // only a complete shape is drawn as a loop (a part-known one keeps its resting bars as they are)
        return if (shape.all { it >= 0 }) blendSeam(h) else h
    }

    /**
     * The frame is a loop: the song's last bar stands right beside its first at 12 o'clock, so a loud ending would jump to a quiet start. The bars on both
     * sides of that seam (about 6% of the frame each) ease towards the height where the two ends meet, along a smooth curve, so the loop closes cleanly.
     */
    fun blendSeam(h: FloatArray): FloatArray {
        val n = h.size
        if (n < 8) return h
        val k = max(3, n * 6 / 100)
        val meet = (h[0] + h[n - 1]) / 2f
        val out = h.copyOf()
        for (j in 0 until k) {
            val w = 0.5f * (1f + kotlin.math.cos(Math.PI.toFloat() * j / k))   // 1 at the seam, easing to 0
            out[j] = h[j] + (meet - h[j]) * w
            out[n - 1 - j] = h[n - 1 - j] + (meet - h[n - 1 - j]) * w
        }
        return out
    }
}

/** What is behind each page of Now Playing (3h3a, 23 Dec): only Lyrics moves. [coloured]: Settings, "Cover colours in the player"; off = the plain ground everywhere. */
object SleeveGround {
    /** The moving glows, which read the music and repaint many times a second. */
    fun moves(page: String?, coloured: Boolean): Boolean = coloured && page == "lyrics"
    /** The glows at all: Lyrics' moving, the Visualisers' standing still. Every other page has the calm fade. */
    fun glows(page: String?, coloured: Boolean): Boolean = moves(page, coloured) || coloured && page == "viz"

    /** The still ground is one fade over the whole screen, clock and gesture bar too: this share of the height, then the foot's colour (.ls, 75%). */
    const val SHARE = .75f
    /** The fade's colours: the cover's tone and its ground, both dimmed toward black by the web's shares (living-sleeve.css --ls-top and --ls-foot). */
    fun top(tone: Int): Int = toward(tone, .62)
    fun foot(ground: Int): Int = toward(ground, .52)
    private fun toward(c: Int, share: Double): Int {
        fun part(shift: Int, dark: Int) = (((c shr shift) and 255) * share + dark * (1 - share)).roundToInt() shl shift
        return (0xFF shl 24) or part(16, 0x0A) or part(8, 0x0A) or part(0, 0x0F)
    }
}

object SleeveMotion {
    /** The background fields drift only while a song plays, with the app's animations on and the phone's animation scale above zero. */
    fun drifts(playing: Boolean, motionPref: Boolean, animatorScale: Float): Boolean = playing && motionPref && animatorScale > 0f
}

/**
 * One song = one accent everywhere (owner, 11 Dec: "…"). The
 * mini player read the small cover, Now Playing the big one, each starting from the orange default, so they could show different colours, and
 * the bar stayed orange while its copy was still loading. Now the first reading of a cover is kept here and every place showing that cover takes
 * it; a cover still loading starts from the last colours read instead of the orange default. Thread-safe; keeps the newest [size] covers.
 */
class CoverColourMemo(private val size: Int = 64) {
    private val map = object : LinkedHashMap<String, Pair<SleeveColours, List<Int>>>(16, .75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, Pair<SleeveColours, List<Int>>>?) = this.size > this@CoverColourMemo.size
    }
    private var last: Pair<SleeveColours, List<Int>>? = null

    @Synchronized operator fun get(key: String): Pair<SleeveColours, List<Int>>? = map[key]

    /** Keeps [cols] for [key] unless a reading is already kept, and returns the one kept. */
    @Synchronized fun remember(key: String, cols: SleeveColours, six: List<Int>): Pair<SleeveColours, List<Int>> {
        val kept = map[key] ?: (cols to six).also { map[key] = it }
        last = kept
        return kept
    }

    /** What a place showing [key] starts from: its own colours if read, else the last ones read (null: nothing read yet). */
    @Synchronized fun startFor(key: String?): Pair<SleeveColours, List<Int>>? = key?.let { map[it] } ?: last

    companion object { val shared = CoverColourMemo() }
}

/** The pages of Now Playing on a phone, as tabs (owner, 12 Dec): Cover first, then the web's Up next, Lyrics, Visualisers ("Visuals", the word that
 *  fits a narrow phone) and Info. */
object NowPlayingPages {
    val TABS = listOf("art" to "Cover", "queue" to "Up next", "lyrics" to "Lyrics", "viz" to "Visuals", "info" to "Info")
    fun selected(id: String, current: String) = id == current
    /** The smallest side, in dp, from which a screen is a tablet or an open fold: it remembers its page, a phone does not (owner, 15 Dec). */
    const val REMEMBERS = 600
    /** The page Now Playing opens on, from the one it was [saved] on. */
    fun reopen(saved: String?, smallest: Int): String = TABS.firstOrNull { it.first == saved && smallest >= REMEMBERS }?.first ?: "art"
}
