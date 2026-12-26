package com.ipodemu.player

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.tween
import kotlinx.coroutines.launch
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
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
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.semantics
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
fun Modifier.npReveal(p: State<Float>, pull: () -> Float = { 0f }, bar: () -> Rect?): Modifier {
    if (!Tweaks.motion) return this
    val me = remember { Spot() }
    val density = LocalDensity.current
    val bandPx = remember(density) { with(density) { 88.dp.toPx() } }
    val cornerPx = remember(density) { with(density) { 18.dp.toPx() } }
    // the player's colours reach past its own box, under the status bar and the gesture bar
    val over = androidx.compose.foundation.layout.WindowInsets.statusBars.getTop(density).toFloat()
    val under = androidx.compose.foundation.layout.WindowInsets.navigationBars.getBottom(density).toFloat()
    return this.spot(me).graphicsLayer {
        val v = p.value; val q = pull()
        if (v == 1f && q == 0f) return@graphicsLayer
        val o = me.coords?.takeIf { it.isAttached }?.localToRoot(Offset.Zero) ?: Offset.Zero
        val b = bar()?.let { Edges(it.left - o.x, it.top - o.y, it.right - o.x, it.bottom - o.y) }
        if (q > 0f) {
            // under a finger (NpPull): the whole player, squeezed toward the bar
            val e = NpReveal.edges(b, Edges(0f, 0f, size.width, size.height), 1f - q, bandPx)
            transformOrigin = TransformOrigin(0f, 0f)
            translationX = e.left; translationY = e.top
            scaleX = e.width / size.width; scaleY = e.height / size.height
            val left = (1f - q).coerceIn(0f, 1f)
            shape = RevealShape(Edges(0f, -over * left, size.width, size.height + under * left), cornerPx * 2 * q.coerceIn(0f, 1f)); clip = true
            // (faded as one picture, or the words under its ground would show through it)
            alpha = NpPull.alpha(q); compositingStrategy = CompositingStrategy.Auto
            return@graphicsLayer
        }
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
    // (always a layer, also with the animations off: added while the app ran, as they went on again after battery saver, it left the whole page a status bar's
    // height too high, its header under the clock; 24 Dec, chip-rest-android.mjs)
    val blurPx = with(LocalDensity.current) { NpReveal.BLUR_DP.dp.toPx() }
    val blurs = NpReveal.blurs(android.os.Build.VERSION.SDK_INT)
    return this.graphicsLayer {
        val v = if (Tweaks.motion) p.value.coerceIn(0f, 1f) else 0f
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
class CoverFlight(val art: String, val from: Rect, val back: Boolean,
                  /** the one place this flight may land ([PLAYER]: Now Playing's big cover); null: the page's or the card's cover, as before */
                  val into: String? = null, val ms: Int = CoverFly.MS) {
    var target by mutableStateOf<LayoutCoordinates?>(null)
    /** A playlist page's four covers (its collage): the card's one cover turns into them as it flies up, and back into one on the way home (3c8). */
    var mosaic by mutableStateOf<List<String>>(emptyList())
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
    fun goBack(art: String?, from: Rect?, mosaic: List<String> = emptyList()) {
        if (!Tweaks.motion || art == null || from == null) return
        now = CoverFlight(art, from, back = true).also { it.mosaic = mosaic }
    }

    /** Now Playing's small cover, tapped on Visualisers, Info or Lyrics: it grows back into the big one (owner, 21 Dec, 3t4). */
    fun toPlayer(art: String?, from: Spot) {
        if (!Tweaks.motion || art == null) return
        val r = from.rect() ?: return
        now = CoverFlight(art, r, back = false, into = PLAYER, ms = CoverFly.PLAYER_MS)
    }
    const val PLAYER = "player"

    fun flying(art: String?, back: Boolean, into: String? = null): Boolean { val f = now; return f != null && f.art == art && f.back == back && f.into == into && !f.landed }
}

/**
 * A cover a flight lands on: an album page's big cover takes the cover flying in from the card (pick 2B), and a card takes it flying home on Back
 * ([home]). It stays hidden until the flying one is on it, so there is only ever one.
 */
@Composable
fun Modifier.coverFlightEnd(art: String?, home: Boolean, mosaic: List<String> = emptyList(), into: String? = null): Modifier {
    if (!Tweaks.motion || art == null) return this
    return this.onPlaced { c -> val f = CoverFlights.now; if (f != null && f.art == art && f.back == home && f.into == into && f.target == null) { f.target = c; if (!home && mosaic.size == 4) f.mosaic = mosaic } }
        .graphicsLayer { alpha = if (CoverFlights.flying(art, home, into)) 0f else 1f }
}

/**
 * An album page's big cover: where the flight in lands, and where the flight home starts when Back leaves the page ([nav] one shorter). A playlist's
 * four-cover square is the same (owner, 19-20 Dec, 3c8: "…"): it
 * opened with nothing flying, so its [mosaic] now takes the flight too, the card's cover turning into the four as it lands.
 */
@Composable
fun Modifier.albumHeaderCover(art: String?, nav: PlayerNav, mosaic: List<String> = emptyList()): Modifier {
    if (!Tweaks.motion || art == null) return this
    val depth = remember { nav.stack.size }
    val last = remember { arrayOfNulls<Rect>(1) }
    DisposableEffect(art) { onDispose { if (nav.stack.size < depth && !nav.nowPlaying) CoverFlights.goBack(art, last[0], mosaic) } }
    return this.onGloballyPositioned { last[0] = it.rootRect() }.coverFlightEnd(art, home = false, mosaic = mosaic)
}

/** Draws the cover in flight over the pages, from where it was to where it lands, with the open curve; gives up if nothing claims it soon. */
@Composable
fun CoverFlightLayer(into: String? = null) {
    val f = CoverFlights.now?.takeIf { it.into == into } ?: return
    LaunchedEffect(f) { kotlinx.coroutines.delay(CoverFly.GIVE_UP_MS); if (f.target == null && CoverFlights.now === f) CoverFlights.now = null }
    val target = f.target ?: return
    LaunchedEffect(f, target) {
        f.p.animateTo(1f, tween(f.ms, easing = OpenEase))
        f.landed = true
        if (CoverFlights.now === f) CoverFlights.now = null
    }
    val me = remember { Spot() }
    val density = LocalDensity.current
    val w: Dp; val h: Dp
    with(density) { w = target.size.width.toDp(); h = target.size.height.toDp() }
    // a cover is about 1/9 round at the end it lands on (12 dp on a 150 dp card, 22 dp on the album's big one)
    val corner = (minOf(w, h) / 9f).coerceIn(8.dp, 22.dp)
    val fly = Modifier.size(w, h).graphicsLayer {
        val to = target.takeIf { it.isAttached }?.rootRect()
        if (to == null || to.width <= 0f || size.width <= 0f) { alpha = 0f; return@graphicsLayer }
        val o = me.coords?.takeIf { it.isAttached }?.localToRoot(Offset.Zero) ?: Offset.Zero
        val e = f.from.edges().lerp(to.edges(), f.p.value)
        transformOrigin = TransformOrigin(0f, 0f)
        translationX = e.left - o.x; translationY = e.top - o.y
        scaleX = e.width / size.width; scaleY = e.height / size.height
    }
    Box(Modifier.fillMaxSize().spot(me)) {
        val four = f.mosaic
        if (four.size != 4) ArtImage(f.art, fly, corner = corner)
        // a playlist's collage: the one cover fades into its four as it flies up to the page (and the four into one on the way home to the card)
        else Box(fly.clip(RoundedCornerShape(corner))) {
            ArtImage(f.art, Modifier.fillMaxSize(), thumb = true, corner = 0.dp)
            Column(Modifier.fillMaxSize().graphicsLayer { alpha = CoverFly.mosaicAlpha(f.p.value, f.back) }) {
                for (r in 0..1) Row(Modifier.weight(1f)) {
                    for (k in 0..1) ArtImage(four[r * 2 + k], Modifier.weight(1f).fillMaxHeight(), thumb = true, corner = 0.dp)
                }
            }
        }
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
 * A menu unrolling from the button that opened it (owner, 16 Dec, pick B; it grew from a dot before): a clean edge runs from the button's side as [u]
 * goes 0 -> 1, and back as it closes ([Unfold]). [up] says which way when the menu has a window of its own (the account menu). Fresh for each [menu].
 */
@Composable
fun Modifier.unfold(menu: Any?, u: State<Float>, up: Boolean? = null): Modifier {
    if (!Tweaks.motion) return this
    val tap = remember(menu) { TapSpot.fresh() }
    val me = remember { Spot() }
    val footPx = with(LocalDensity.current) { 64.dp.toPx() }
    val screenH = androidx.compose.ui.platform.LocalView.current.rootView.height.toFloat()
    return this.spot(me).graphicsLayer {
        val v = u.value
        if (v >= 1f) return@graphicsLayer
        val at = me.coords?.takeIf { it.isAttached }?.localToRoot(Offset.Zero) ?: Offset.Zero
        val top = at.y
        // it grows out of the button that was tapped, as the web's menus (owner, 21 Dec, 3m1 / 3n1: "…"): scaled up from the tap point; with no tap (a D-pad, a keyboard) it unrolls from its side as before
        if (tap != null && size.width > 0f && size.height > 0f) {
            val o = GrowFrom.origin(tap.x - at.x, tap.y - at.y, size.width, size.height)
            transformOrigin = TransformOrigin(o.first, o.second)
            val k = GrowFrom.scale(v); scaleX = k; scaleY = k; alpha = GrowFrom.alpha(v)
            return@graphicsLayer
        }
        shape = RevealShape(Unfold.window(v, up ?: Unfold.up(tap?.y, top, size.height, screenH, footPx), size.width, size.height), 16.dp.toPx()); clip = true
        if (v <= 0f) alpha = 0f
    }
}

/** A menu growing out of the tapped button (3n1, the web's grow-from-tap: scale .08 to 1 from the tap point). Pure, unit-tested. */
object GrowFrom {
    /** The tap as a fraction of the menu (0..1 each way): where it grows from; a tap outside the menu is pulled to its nearest edge. */
    fun origin(x: Float, y: Float, w: Float, h: Float): Pair<Float, Float> = (x / w).coerceIn(0f, 1f) to (y / h).coerceIn(0f, 1f)
    fun scale(v: Float): Float = .08f + .92f * v.coerceIn(0f, 1f)
    fun alpha(v: Float): Float = (v * 2.5f).coerceIn(0f, 1f)
}

/** One pop-up's way in and out: [u] runs 0 -> 1 as it opens (for [unfold] and the dim behind it); [close] rolls it back up and only then lets it go. */
class PopMove(val u: State<Float>, val close: () -> Unit)

/** The one motion of every pop-up, sheet and dialog in a window or a box of its own (3f7, 22 Dec): opens as it appears, closes through [PopMove.close].
 *  EveryPopUpMovesTest fails on one that opens without it. */
@Composable
fun rememberPopMove(onClosed: () -> Unit): PopMove {
    val u = remember { Animatable(if (Tweaks.motion) 0f else 1f) }
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    val done = androidx.compose.runtime.rememberUpdatedState(onClosed)
    LaunchedEffect(Unit) { u.animateTo(1f, unfoldOpen()) }
    return remember {
        var closing = false
        PopMove(u.asState()) { if (!closing) { closing = true; scope.launch { if (Tweaks.motion) u.animateTo(0f, unfoldClose()); done.value() } } }
    }
}

/**
 * A whole page over the app (car mode, the remote, a server's settings, "What's this song?"): in as every deeper page comes in ([PageMove.PUSH] and its
 * spring), and quickly faded away (3f7, 23 Dec: these ten were simply there, and simply gone). [content] stays until it has faded; a page opened again
 * in that moment starts afresh. The move is in its layer only: nothing is composed or laid out again on the way.
 */
@Composable
fun PageOver(shown: Boolean, content: @Composable () -> Unit) {
    val times = remember { intArrayOf(0) }; val was = remember { booleanArrayOf(false) }
    if (shown && !was[0]) times[0]++
    was[0] = shown
    androidx.compose.runtime.key(times[0]) {
        val state = remember { androidx.compose.animation.core.MutableTransitionState(false) }
        state.targetState = shown
        androidx.compose.animation.AnimatedVisibility(state, enter = androidx.compose.animation.EnterTransition.None, exit = androidx.compose.animation.ExitTransition.None) {
            val p = transition.animateFloat({
                if (!Tweaks.motion) androidx.compose.animation.core.snap()
                else if (targetState == androidx.compose.animation.EnterExitState.Visible) pageSpring() else tween(Moves.EXIT_MS, easing = MoveEase)
            }, label = "page") { if (it == androidx.compose.animation.EnterExitState.Visible) 1f else 0f }
            // leaving, it takes no more taps: a second one on its button would press it again
            val leaving = !shown
            // (a group of its own: a screen reader stays on this page and does not wander into the one under it)
            Box(Modifier.fillMaxSize().semantics { isTraversalGroup = true }.graphicsLayer {
                val v = p.value; val left = 1f - v; val from = PageMove.PUSH.start
                if (state.targetState) { translationX = left * from.slide0 * size.width; translationY = left * from.rise0 * density; alpha = (from.alpha0 + (1f - from.alpha0) * v).coerceIn(0f, 1f) }
                else alpha = v.coerceIn(0f, 1f)
            }.then(if (leaving) Modifier.pointerInput(Unit) { awaitPointerEventScope { while (true) awaitPointerEvent(PointerEventPass.Initial).changes.forEach { it.consume() } } } else Modifier)) { content() }
        }
    }
}

/** A menu opening or closing: quick and smooth out, quicker back. */
fun <T> unfoldOpen() = tween<T>(Unfold.OPEN_MS, easing = MoveEase)
fun <T> unfoldClose() = tween<T>(Unfold.CLOSE_MS, easing = androidx.compose.animation.core.CubicBezierEasing(.5f, 0f, .9f, .4f))
