package com.ipodemu.player

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp

/*
 * The motions the owner picked from the mockup (13 Dec): 1B Now Playing grows out of the bar, 2B covers fly between pages, 3B menus unfold from
 * their button (4A, the lists, is entranceRise in Motion.kt). The numbers are in MotionSpec.kt (NpReveal, CoverFly, Unfold, Cascade) and tested
 * (MotionPicksTest). Only graphics-layer values move, and everything is still with Animations off (Tweaks.motion).
 */

/** Where a thing is on screen, kept from its last placement, so a tap can say where it came from. */
class Spot {
    var coords: LayoutCoordinates? = null
    fun rect(): Rect? = coords?.takeIf { it.isAttached }?.rootRect()
}

@Composable
fun rememberSpot(): Spot = remember { Spot() }

fun Modifier.spot(s: Spot): Modifier = onPlaced { s.coords = it }

/** The thing's whole rectangle in the root, with every scale and move on the way there, and not cut to what shows (boundsInRoot is). */
fun LayoutCoordinates.rootRect(): Rect {
    val a = localToRoot(Offset.Zero); val b = localToRoot(Offset(size.width.toFloat(), size.height.toFloat()))
    return Rect(minOf(a.x, b.x), minOf(a.y, b.y), maxOf(a.x, b.x), maxOf(a.y, b.y))
}

private fun Rect.edges() = Edges(left, top, right, bottom)

// ---- 1B: Now Playing grows out of the bar ----------------------------------------------------------------------------

/** Opens Now Playing from the bar (or the chip, or Home's card) at [from]: it grows out of that rectangle (owner, 13 Dec, motion pick 1B). */
fun PlayerNav.openNowPlayingFrom(from: Spot?) { from?.rect()?.let { npFrom = it }; coverFrom = null; nowPlaying = true }

/** A rounded rectangle at [e] in the shape's own box: Now Playing's edges part way between the bar's and the screen's. */
private class RevealShape(private val e: Edges, private val r: Float) : Shape {
    override fun createOutline(size: Size, layoutDirection: LayoutDirection, density: Density): Outline =
        Outline.Rounded(RoundRect(e.left, e.top, e.right, e.bottom, CornerRadius(r)))
}

/**
 * Now Playing's edges grow from the bar's rectangle ([bar], in the root) to the whole screen as [p] goes 0 -> 1, the bar's corners squaring off,
 * and back as it closes (owner, 13 Dec, motion pick 1B). At rest open nothing is clipped, so the open player costs what it always did.
 */
@Composable
fun Modifier.npReveal(p: State<Float>, bar: () -> Rect?): Modifier {
    if (!Tweaks.motion) return this
    val me = remember { Spot() }
    val density = LocalDensity.current
    val bandPx = remember(density) { with(density) { 88.dp.toPx() } }
    val cornerPx = remember(density) { with(density) { 18.dp.toPx() } }
    return this.spot(me).graphicsLayer {
        val v = p.value
        if (v == 1f) return@graphicsLayer
        val o = me.coords?.takeIf { it.isAttached }?.localToRoot(Offset.Zero) ?: Offset.Zero
        val b = bar()?.let { Edges(it.left - o.x, it.top - o.y, it.right - o.x, it.bottom - o.y) }
        val e = NpReveal.edges(b, Edges(0f, 0f, size.width, size.height), v, bandPx)
        shape = RevealShape(e, NpReveal.corner(v, cornerPx)); clip = true
        // it takes over from the bar in the first few frames, rather than its bottom simply appearing over the bar
        alpha = (v * 5f).coerceIn(0f, 1f)
        compositingStrategy = CompositingStrategy.ModulateAlpha
    }
}

/**
 * The page behind Now Playing sinks back to 92% and blurs (Android 12 and up) as [p] opens it (pick 1B; NpScrim dims it). The blur is drawn
 * only while it moves ([moving]): once open, the player covers the page whole, so nothing is blurred every frame under it.
 */
@Composable
fun Modifier.npSink(p: State<Float>, moving: () -> Boolean): Modifier {
    if (!Tweaks.motion) return this
    val blurPx = with(LocalDensity.current) { NpReveal.BLUR_DP.dp.toPx() }
    val blurs = NpReveal.blurs(android.os.Build.VERSION.SDK_INT)
    return this.graphicsLayer {
        val v = p.value.coerceIn(0f, 1f)
        if (v == 0f) return@graphicsLayer
        val k = NpReveal.sinkScale(v); scaleX = k; scaleY = k
        if (blurs && moving()) renderEffect = androidx.compose.ui.graphics.BlurEffect(blurPx * v, blurPx * v, androidx.compose.ui.graphics.TileMode.Decal)
    }
}

/** The 55% scrim over the whole screen behind Now Playing as it opens (pick 1B); it draws nothing while closed. */
@Composable
fun NpScrim(p: State<Float>) {
    if (!Tweaks.motion) return
    Box(Modifier.fillMaxSize().drawBehind {
        val a = NpReveal.scrim(p.value)
        if (a > 0f) drawRect(androidx.compose.ui.graphics.Color.Black.copy(alpha = a))
    })
}

// ---- 2B: covers fly between pages -------------------------------------------------------------------------------------

/** One cover in flight: from [from] (in the root) to whatever claims it ([target]), forward to an album's page or [back] to the card it left. */
class CoverFlight(val art: String, val from: Rect, val back: Boolean) {
    var target by mutableStateOf<LayoutCoordinates?>(null)
    var landed by mutableStateOf(false)
    val p = Animatable(0f)
}

object CoverFlights {
    /** The cover in flight now, if any (one at a time). */
    var now by mutableStateOf<CoverFlight?>(null)

    /** A tap on a card's cover at [from]: its cover flies to the page it opens (owner, 13 Dec, motion pick 2B). */
    fun launch(art: String?, from: Spot) {
        if (!Tweaks.motion || art == null) return
        val r = from.rect() ?: return
        now = CoverFlight(art, r, back = false)
    }

    /** Back from that page: the header's cover flies home to its card. */
    fun goBack(art: String?, from: Rect?) {
        if (!Tweaks.motion || art == null || from == null) return
        now = CoverFlight(art, from, back = true)
    }

    fun flying(art: String?, back: Boolean): Boolean { val f = now; return f != null && f.art == art && f.back == back && !f.landed }
}

/**
 * A cover a flight lands on: an album page's big cover takes the cover flying in from the card (pick 2B), and a card takes it flying home on Back
 * ([home]). It stays hidden until the flying one is on it, so there is only ever one.
 */
@Composable
fun Modifier.coverFlightEnd(art: String?, home: Boolean): Modifier {
    if (!Tweaks.motion || art == null) return this
    return this.onPlaced { c -> val f = CoverFlights.now; if (f != null && f.art == art && f.back == home && f.target == null) f.target = c }
        .graphicsLayer { alpha = if (CoverFlights.flying(art, home)) 0f else 1f }
}

/** An album page's big cover: where the flight in lands, and where the flight home starts when Back leaves the page ([nav] one shorter). */
@Composable
fun Modifier.albumHeaderCover(art: String?, nav: PlayerNav): Modifier {
    if (!Tweaks.motion || art == null) return this
    val depth = remember { nav.stack.size }
    val last = remember { arrayOfNulls<Rect>(1) }
    DisposableEffect(art) { onDispose { if (nav.stack.size < depth && !nav.nowPlaying) CoverFlights.goBack(art, last[0]) } }
    return this.onGloballyPositioned { last[0] = it.rootRect() }.coverFlightEnd(art, home = false)
}

/** Draws the cover in flight over the pages, from where it was to where it lands, with the open curve; gives up if nothing claims it soon. */
@Composable
fun CoverFlightLayer() {
    val f = CoverFlights.now ?: return
    LaunchedEffect(f) { kotlinx.coroutines.delay(CoverFly.GIVE_UP_MS); if (f.target == null && CoverFlights.now === f) CoverFlights.now = null }
    val target = f.target ?: return
    LaunchedEffect(f, target) {
        f.p.animateTo(1f, tween(CoverFly.MS, easing = OpenEase))
        f.landed = true
        if (CoverFlights.now === f) CoverFlights.now = null
    }
    val me = remember { Spot() }
    val density = LocalDensity.current
    val w: Dp; val h: Dp
    with(density) { w = target.size.width.toDp(); h = target.size.height.toDp() }
    // a cover is about 1/9 round at the end it lands on (12 dp on a 150 dp card, 22 dp on the album's big one)
    val corner = (minOf(w, h) / 9f).coerceIn(8.dp, 22.dp)
    Box(Modifier.fillMaxSize().spot(me)) {
        ArtImage(f.art, Modifier.size(w, h).graphicsLayer {
            val to = target.takeIf { it.isAttached }?.rootRect()
            if (to == null || to.width <= 0f || size.width <= 0f) { alpha = 0f; return@graphicsLayer }
            val o = me.coords?.takeIf { it.isAttached }?.localToRoot(Offset.Zero) ?: Offset.Zero
            val e = f.from.edges().lerp(to.edges(), f.p.value)
            transformOrigin = TransformOrigin(0f, 0f)
            translationX = e.left - o.x; translationY = e.top - o.y
            scaleX = e.width / size.width; scaleY = e.height / size.height
        }, corner = corner)
    }
}

// ---- 3B: menus unfold from their button -------------------------------------------------------------------------------

/** The last touch anywhere in the player (in the root) and when: the ⋯ button that opened a menu, when the menu opens straight after. */
object TapSpot {
    var at: Offset = Offset.Zero
    var time: Long = 0L

    /** The tap that opened a menu opening now, or null (none, or too long ago: a D-pad or a keyboard opened it). */
    fun fresh(): Offset? = if (Unfold.fresh(time, android.os.SystemClock.uptimeMillis())) at else null
}

/** Notes every touch-down in this box (without taking it) as [TapSpot], so a menu knows which button it came from (pick 3B). */
@Composable
fun Modifier.recordTaps(): Modifier {
    val me = remember { Spot() }
    return this.spot(me).pointerInput(Unit) {
        awaitPointerEventScope {
            while (true) {
                val ev = awaitPointerEvent(PointerEventPass.Initial)
                val down = ev.changes.firstOrNull { it.pressed && !it.previousPressed } ?: continue
                val c = me.coords?.takeIf { it.isAttached }
                TapSpot.at = c?.localToRoot(down.position) ?: down.position
                TapSpot.time = android.os.SystemClock.uptimeMillis()
            }
        }
    }
}

/**
 * A menu unfolding from the button that opened it (owner, 13 Dec, motion pick 3B): it grows from 15% with the tapped button as its transform
 * origin to full size, with a little bounce, as [u] goes 0 -> 1 (and folds back that way, quickly, as it closes). Opened with no tap (a D-pad)
 * it unfolds from its own bottom middle. Fresh for each [menu].
 */
@Composable
fun Modifier.unfold(menu: Any?, u: State<Float>): Modifier {
    if (!Tweaks.motion) return this
    val tap = remember(menu) { TapSpot.fresh() }
    val me = remember { Spot() }
    return this.spot(me).graphicsLayer {
        val v = u.value
        if (v == 1f) return@graphicsLayer
        val k = Unfold.scale(v); scaleX = k; scaleY = k
        alpha = (v * 3f).coerceIn(0f, 1f)
        val o = me.coords?.takeIf { it.isAttached }?.localToRoot(Offset.Zero)
        val (px, py) = Unfold.pivot(tap?.x, tap?.y, o?.x ?: 0f, o?.y ?: 0f, if (o == null) 0f else size.width, size.height)
        transformOrigin = TransformOrigin(px, py)
    }
}

/** The unfold's spring: about 450 ms with a little bounce (pick 3B); a close folds back quickly. */
fun <T> unfoldSpring() = androidx.compose.animation.core.spring<T>(dampingRatio = 0.6f, stiffness = 300f)
