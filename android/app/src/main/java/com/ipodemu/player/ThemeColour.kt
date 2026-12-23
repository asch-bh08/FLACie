package com.ipodemu.player

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.findRootCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cbrt
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin

/**
 * The theme colour (3u8, pick B, 22 Dec), the web's rules (flacie.js themePaint and evenly): a page with a cover of its own (an album, an artist, a
 * playlist, a radio station) wears that cover's colour, its menus and the tabs too, with a glow of it at the top; Home and the pages without one wear the
 * playing song's (nothing playing: what Home shows). The bar and the chip keep the song's, unless the two are nearly the same: then they are one.
 */
object ThemeColour {
    /** Hues closer than this many degrees count as one colour. */
    const val NEAR = 25.0

    fun near(a: SleeveColours, b: SleeveColours): Boolean =
        if (!a.fromCover || !b.fromCover) false
        else if (a.sat > 0 && b.sat > 0) abs((a.hue - b.hue + 540) % 360 - 180) < NEAR
        else a.sat == 0.0 && b.sat == 0.0

    /** What the bar and the chip wear for a [song] on a [page] (null: a page with no colour of its own). */
    fun bar(page: SleeveColours?, song: SleeveColours): SleeveColours = if (page != null && near(page, song)) page else song

    /**
     * A colour's hue at one lightness [l] and at most one strength [cMax], so a yellow and a blue weigh the same and any two sit together (OKLCH). A
     * strength the screen can't show at this lightness is lowered, never clipped: clipping turns the hue. Opaque ARGB in and out.
     */
    fun evenly(argb: Int, l: Double, cMax: Double): Int {
        fun lin(v: Int): Double { val x = v / 255.0; return if (x <= .04045) x / 12.92 else ((x + .055) / 1.055).pow(2.4) }
        val r = lin((argb shr 16) and 255); val g = lin((argb shr 8) and 255); val b = lin(argb and 255)
        val lc = cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b)
        val mc = cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b)
        val sc = cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b)
        val oa = 1.9779984951 * lc - 2.428592205 * mc + .4505937099 * sc
        val ob = .0259040371 * lc + .7827717662 * mc - .808675766 * sc
        val hue = atan2(ob, oa)
        var c = min(hypot(oa, ob), cMax)
        while (true) {
            val k = c.coerceAtLeast(0.0); val x = k * cos(hue); val y = k * sin(hue)
            val p = (l + .3963377774 * x + .2158037573 * y).pow(3); val q = (l - .1055613458 * x - .0638541728 * y).pow(3); val s = (l - .0894841775 * x - 1.291485548 * y).pow(3)
            val out = doubleArrayOf(4.0767416621 * p - 3.3077115913 * q + .2309699292 * s, -1.2684380046 * p + 2.6097574011 * q - .3413193965 * s, -.0041960863 * p - .7034186147 * q + 1.707614701 * s)
            if (c > 0 && out.any { it < -.002 || it > 1.002 }) { c -= .01; continue }
            val (ro, go, bo) = out.map { v -> val u = v.coerceIn(0.0, 1.0); (255 * (if (u <= .0031308) 12.92 * u else 1.055 * u.pow(1 / 2.4) - .055)).roundToInt() }
            return (0xFF shl 24) or (ro shl 16) or (go shl 8) or bo
        }
    }
}

/** The glow at the top of the page on screen (transparent: none), fading as the page changes. AppRoot sets it. */
val LocalPageGlow = staticCompositionLocalOf<State<Color>> { mutableStateOf(Color.Transparent) }

/** The colours read from the cover [key], null until they are (or with no cover, or nothing usable). Read off the main thread, once per cover. */
@Composable
internal fun coverColoursOrNull(key: String?, place: String? = null): SleeveColours? {
    val app = LocalApp.current
    var cols by remember(key) { mutableStateOf(key?.let { CoverColourMemo.shared[it]?.first }) }
    LaunchedEffect(key) {
        if (cols == null && key != null) app.art.load(key, thumb = true)?.let { b -> cols = withContext(Dispatchers.Default) { coverReading(key, b) }.first }
    }
    if (place != null) ColourSignal.Of(place, key, cols != null, if (Tweaks.motion) 400 else 0)
    return cols?.takeIf { it.fromCover }
}

/** The glow itself: widest and strongest at the middle of the screen's top edge, gone 460 dp down. [at]: where this drawing sits in the screen. */
fun DrawScope.drawPageGlow(colour: Color, at: Offset, screenWidth: Float) {
    if (colour.alpha == 0f || at.y > 460.dp.toPx()) return
    val tall = 460.dp.toPx(); val mid = Offset(screenWidth / 2f - at.x, -at.y)
    withTransform({ clipRect(); translate(mid.x, mid.y); scale(screenWidth * 1.2f / tall, 1f, Offset.Zero) }) {
        drawRect(Brush.radialGradient(listOf(colour, colour.copy(alpha = 0f)), Offset.Zero, tall), Offset(-tall, 0f), Size(tall * 2, tall))
    }
}

/** The ground of every page: the plain dark with the page's glow, lined up with the screen's top wherever this sits, so pages, tabs and rail are one. */
fun Modifier.pageGround(): Modifier = composed {
    val glow = LocalPageGlow.current
    val spot = remember { arrayOfNulls<LayoutCoordinates>(1) }
    onGloballyPositioned { spot[0] = it }.drawBehind {
        drawRect(Palette.bg)
        val c = spot[0]?.takeIf { it.isAttached }
        drawPageGlow(glow.value, c?.positionInRoot() ?: Offset.Zero, c?.findRootCoordinates()?.size?.width?.toFloat() ?: size.width)
    }
}
