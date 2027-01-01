package com.ipodemu.player

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.background
import androidx.compose.ui.unit.dp
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.composed
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.input.pointer.PointerEvent
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.PointerType
import androidx.compose.ui.input.pointer.changedToDownIgnoreConsumed
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.Measurable
import androidx.compose.ui.layout.MeasureResult
import androidx.compose.ui.layout.MeasureScope
import androidx.compose.ui.layout.findRootCoordinates
import androidx.compose.ui.node.LayoutAwareModifierNode
import androidx.compose.ui.node.LayoutModifierNode
import androidx.compose.ui.node.invalidatePlacement
import androidx.compose.ui.node.ModifierNodeElement
import androidx.compose.ui.node.PointerInputModifierNode
import androidx.compose.ui.node.requireDensity
import androidx.compose.ui.platform.InspectorInfo
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.IntSize
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/** The picked animations' moving parts (LivelyRules has the numbers). All of it rests with Animations off, and the iPod themes are left as they are. */
object Lively {
    /** The app's own look is on (not an iPod theme); set by the player's root. */
    @Volatile var modern = true
    val on: Boolean get() = modern && Tweaks.motion
    /** The touch a button has already answered, so of one button inside another only the inner one gives. */
    internal var claimed = -1L
    /** The foot of the pages (above the player and the tabs), from the top of the window. */
    @Volatile var foot = 0f
}

/**
 * 11B and 5A: a button gives under the finger and springs back, and grows a touch under a mouse. Put first in a button's modifiers, so its whole shape
 * moves. [sparks]: a few small sparks fly off as it is pressed (heart, play, shuffle, download, switches). It only watches: the tap is the button's.
 */
fun Modifier.lively(sparks: Boolean = false): Modifier = this then LivelyElement(sparks)

private data class LivelyElement(val sparks: Boolean) : ModifierNodeElement<LivelyNode>() {
    override fun create() = LivelyNode(sparks)
    override fun update(node: LivelyNode) { node.sparks = sparks }
    override fun InspectorInfo.inspectableProperties() { name = "lively" }
}

private class LivelyNode(var sparks: Boolean) : Modifier.Node(), LayoutModifierNode, PointerInputModifierNode, LayoutAwareModifierNode {
    private var grow = Animatable(1f)
    // no layer of its own until it is first touched: a long list has hundreds of these
    private var awake by mutableStateOf(false)
    private var down = false; private var over = false; private var from = Offset.Zero; private var job: Job? = null
    private var at: LayoutCoordinates? = null
    override fun onPlaced(coordinates: LayoutCoordinates) { at = coordinates }

    override fun MeasureScope.measure(measurable: Measurable, constraints: Constraints): MeasureResult {
        val p = measurable.measure(constraints)
        return layout(p.width, p.height) { if (awake) p.placeWithLayer(0, 0) { val s = grow.value; scaleX = s; scaleY = s } else p.place(0, 0) }
    }
    private fun go(to: Float, press: Boolean) {
        awake = true; job?.cancel()
        job = coroutineScope.launch { if (press) grow.animateTo(to, tween(90)) else grow.animateTo(to, spring(dampingRatio = .42f, stiffness = 420f)) }
    }
    private fun rest() = if (over) 1f + LivelyRules.amount(LivelyRules.HOVER_PX, wDp()) else 1f
    private fun wDp() = (at?.size?.width ?: 0) / requireDensity().density

    override fun onPointerEvent(pointerEvent: PointerEvent, pass: PointerEventPass, bounds: IntSize) {
        if (!Lively.on) { if (down) { down = false; go(1f, false) }; return }
        val c = pointerEvent.changes.firstOrNull() ?: return
        if (pass == PointerEventPass.Main) {
            if (c.type == PointerType.Mouse && !down) {
                if (pointerEvent.type == PointerEventType.Enter) { over = true; go(rest(), false) }
                if (pointerEvent.type == PointerEventType.Exit) { over = false; go(1f, false) }
            }
            if (c.changedToDownIgnoreConsumed() && Lively.claimed != c.uptimeMillis) {
                Lively.claimed = c.uptimeMillis; down = true; from = c.position
                go(LivelyRules.press(wDp()), true)
            }
        } else if (pass == PointerEventPass.Final && down) {
            val slop = 18f * requireDensity().density
            if (!c.pressed) { down = false; go(rest(), false); if (sparks && (c.position - from).getDistance() < slop) at?.let { if (it.isAttached) Sparks.fly(it) } }
            // the list is being scrolled, or a swipe began: not a press any more
            else if ((c.position - from).getDistance() > slop) { down = false; go(rest(), false) }
        }
    }
    override fun onCancelPointerInput() { if (down) { down = false; go(1f, false) } }
    // a list hands a row that left to the next song: flung away while it sprang back, it stayed a little small there and its next press showed nothing (28 Dec, 4u1)
    override fun onDetach() { job = null; grow = Animatable(1f); awake = false; down = false; over = false }
}

/**
 * 2d8, selecting (owner, 17 Dec: "…"): when [on] turns true, not when it is drawn already on, the thing springs
 * into place with 11B's spring, once. Its layer only: nothing is laid out again.
 */
fun Modifier.pickPop(on: Boolean): Modifier = composed {
    val s = remember { Animatable(1f) }
    val was = remember { booleanArrayOf(on) }
    LaunchedEffect(on) {
        val turnedOn = on && !was[0]; was[0] = on
        if (turnedOn && Lively.on) { s.snapTo(LivelyRules.PICK_FROM); s.animateTo(1f, androidx.compose.animation.core.spring(LivelyRules.PICK_DAMPING, LivelyRules.PICK_STIFFNESS)) }
    }
    graphicsLayer { scaleX = s.value; scaleY = s.value }
}

/** 5A: the sparks in the air, drawn over everything by [SparkLayer]. */
object Sparks {
    /** Off (owner, 21 Dec, 3o5: "…"): presses keep their squash and jump, without the sparks. */
    const val ON = false
    class Burst(val at: Offset, val w: Float, val h: Float)
    internal val flying = mutableStateListOf<Burst>()
    fun fly(c: LayoutCoordinates) {
        if (!ON) return
        val r = c.rootRect(); if (r.width <= 0f) return
        if (flying.size > 4) flying.removeAt(0)
        flying += Burst(r.center, r.width / 2, r.height / 2)
    }
}

@Composable
fun SparkLayer(color: Color) = OverPage(Sparks.flying.isNotEmpty()) {
    for (b in Sparks.flying.toList()) androidx.compose.runtime.key(b) {
        val t = remember { Animatable(0f) }
        LaunchedEffect(b) { t.animateTo(1f, tween(560, easing = androidx.compose.animation.core.LinearEasing)); Sparks.flying.remove(b) }
        Canvas(Modifier.fillMaxSize()) {
            val k = t.value; val a = (if (k < .2f) k / .2f else 1f - (k - .2f) / .8f) * .9f
            for (i in 0 until 9) {
                val (x, y) = LivelyRules.spark(i, k, b.w / density, b.h / density)
                drawCircle(if (i % 3 == 0) Color.White else color, (2.4f - k) * density, b.at + Offset(x, y) * density, alpha = a.coerceIn(0f, 1f))
            }
        }
    }
}

/** A layer over the page that things placed by the root's own measure ([rootRect]) are drawn in: the page starts under the status bar, the root above it. */
@Composable
internal fun OverPage(shown: Boolean, clipFoot: Boolean = false, content: @Composable () -> Unit) {
    if (!shown) return
    val place = remember { arrayOf(Offset.Zero) }
    val ready = remember { androidx.compose.runtime.mutableStateOf(false) }
    androidx.compose.foundation.layout.Box(Modifier.fillMaxSize().onPlaced { place[0] = it.localToRoot(Offset.Zero); ready.value = true }) {
        if (ready.value) androidx.compose.foundation.layout.Box(Modifier.fillMaxSize().graphicsLayer { translationX = -place[0].x; translationY = -place[0].y }
            .drawWithContent { if (clipFoot && Lively.foot > 0f) clipRect(bottom = Lively.foot) { this@drawWithContent.drawContent() } else drawContent() }) { content() }
    }
}

/** Where this is in what scrolls it, in its own heights or widths, to pose it by (nothing is laid out again: only its layer moves). */
private fun Modifier.posed(origin: TransformOrigin, pose: (top: Float, left: Float, w: Float, h: Float, screenH: Float, density: Float) -> LivelyRules.Pose): Modifier = this.then(PosedElement(origin, pose))
private class PosedElement(val origin: TransformOrigin, val pose: (Float, Float, Float, Float, Float, Float) -> LivelyRules.Pose) : ModifierNodeElement<PosedNode>() {
    override fun create() = PosedNode(origin, pose)
    override fun update(node: PosedNode) { node.pose = pose }
    override fun hashCode() = origin.hashCode(); override fun equals(other: Any?) = other is PosedElement && other.origin == origin
}
// A row only moves as its list scrolls: it is not laid out again, so its pose was worked out once, where it first appeared, and never moved after
// (owner, 19 Dec, 3b0: the tip-in and the growing front cover could not be seen). Every time it is moved, its placing is done again.
private class PosedNode(val origin: TransformOrigin, var pose: (Float, Float, Float, Float, Float, Float) -> LivelyRules.Pose) : Modifier.Node(), LayoutModifierNode,
    androidx.compose.ui.node.GlobalPositionAwareModifierNode {
    private var lastTop = Float.NaN; private var lastLeft = Float.NaN
    // The pose it was last placed with, and the one worked out from where it has just moved to. Placing again only when the pose really changes
    // (owner, 20 Dec, 3g0: scrolling was laggy): a row in the middle of the screen, or a sideways row's cover while the page scrolls up and down,
    // looks the same at every step, so it is left alone instead of being placed again on every frame of the scroll.
    private var placed: LivelyRules.Pose? = null; private var next: LivelyRules.Pose? = null
    override fun onGloballyPositioned(coordinates: LayoutCoordinates) {
        if (!Lively.on) return
        val root = coordinates.findRootCoordinates()
        val o = root.localPositionOf(coordinates, Offset.Zero)
        if (o.y == lastTop && o.x == lastLeft) return
        lastTop = o.y; lastLeft = o.x
        val q = pose(o.y, o.x, coordinates.size.width.toFloat(), coordinates.size.height.toFloat(), root.size.height.toFloat(), requireDensity().density)
        if (q != placed) { next = q; invalidatePlacement() }
    }
    override fun MeasureScope.measure(measurable: Measurable, constraints: Constraints): MeasureResult {
        val p = measurable.measure(constraints)
        return layout(p.width, p.height) {
            val c = if (Lively.on) coordinates else null
            val ahead = next; next = null
            val q = if (c == null || !c.isAttached) LivelyRules.Pose() else ahead ?: run { val root = c.findRootCoordinates(); val o = root.localPositionOf(c, Offset.Zero); pose(o.y, o.x, p.width.toFloat(), p.height.toFloat(), root.size.height.toFloat(), density) }
            placed = q
            if (q == LivelyRules.Pose()) p.place(0, 0)
            else p.placeWithLayer(0, 0) {
                transformOrigin = origin; scaleX = q.scale; scaleY = q.scale; rotationX = q.tip; translationY = q.rise * density; alpha = q.alpha; cameraDistance = 10f
            }
        }
    }
}

/** 7C: a row of a long list tips up into place as it comes in at the foot of the screen. */
fun Modifier.tipsIn(index: Int): Modifier = if (index < 12) this else posed(TransformOrigin(.5f, 1f)) { top, _, _, h, screen, _ ->
    LivelyRules.rowTip(((if (Lively.foot > 0f) Lively.foot else screen) - top) / h)
}

/** 9F: a cover in a row that scrolls sideways is big at the front and hands its size on to the next. */
fun Modifier.frontGrows(edge: Float = 16f): Modifier = posed(TransformOrigin(0f, 1f)) { _, left, w, _, _, d -> LivelyRules.Pose(scale = LivelyRules.front((left - edge * d) / w + .08f)) }

/** 2B: opens from a dot in the middle and spins round into place, once, as it first shows. Shows: after a start of the app it is built under the rows that say
 *  the music is loading, and it opened there, out of sight; the dial then just stood there (5b7). */
@Composable
fun Modifier.dialOpens(key: Any? = Unit): Modifier {
    if (!Lively.on) return this
    val p = remember(key) { Animatable(0f) }
    val seen = remember(key) { androidx.compose.runtime.mutableStateOf(false) }
    LaunchedEffect(key, seen.value) { if (seen.value) p.animateTo(1f, tween(1250, easing = OutEase)) }
    return this.onGloballyPositioned { if (!seen.value && it.isAttached) { val r = it.rootRect(); if (LivelyRules.inSight(r.top, r.bottom, Lively.foot)) seen.value = true } }
        .graphicsLayer { val q = LivelyRules.dialOpen(p.value); scaleX = q.scale; scaleY = q.scale; rotationZ = q.tip; alpha = q.alpha }
}

/** The web's --mv-out. */
val OutEase = androidx.compose.animation.core.CubicBezierEasing(.16f, 1f, .3f, 1f)

/** 5A for a switch or a tick: sparks fly when [key] changes (not when it first shows). */
@Composable
fun Modifier.sparksOn(key: Any?): Modifier {
    val was = remember { arrayOf(key) }
    val at = remember { arrayOfNulls<LayoutCoordinates>(1) }
    LaunchedEffect(key) { if (was[0] != key) { was[0] = key; if (Lively.on) at[0]?.let { if (it.isAttached) Sparks.fly(it) } } }
    return this.onPlaced { at[0] = it }
}

/** True inside a row that scrolls sideways: its cards' covers pass the front place in turn ([frontGrows]). */
val LocalSideways = androidx.compose.runtime.staticCompositionLocalOf { false }

/** A row of cards that scrolls sideways (9F). */
@Composable
fun SideRow(modifier: Modifier = Modifier, state: androidx.compose.foundation.lazy.LazyListState = rememberSideListState(),
            contentPadding: androidx.compose.foundation.layout.PaddingValues = androidx.compose.foundation.layout.PaddingValues(),
            horizontalArrangement: androidx.compose.foundation.layout.Arrangement.Horizontal = androidx.compose.foundation.layout.Arrangement.Start,
            verticalAlignment: androidx.compose.ui.Alignment.Vertical = androidx.compose.ui.Alignment.Top, content: androidx.compose.foundation.lazy.LazyListScope.() -> Unit) =
    androidx.compose.runtime.CompositionLocalProvider(LocalSideways provides true) {
        androidx.compose.foundation.lazy.LazyRow(modifier, state, contentPadding, horizontalArrangement = horizontalArrangement, verticalAlignment = verticalAlignment, content = content)
    }

/** A card's cover, growing as it comes to the front when its row scrolls sideways. */
@Composable
fun Modifier.frontInRow(): Modifier = if (LocalSideways.current) frontGrows() else this

/** 1A, what lands after the cover: the page's name springs up from below, turning a little. */
@Composable
fun Modifier.landsName(since: Long): Modifier = lands(since, 220, 52f, 0f, 1f, 4f, TransformOrigin(0f, 1f))
/** ... its buttons pop, one after another ... */
@Composable
fun Modifier.landsButton(since: Long, i: Int): Modifier = lands(since, 440 + i * 70, 0f, 0f, .25f, 0f, TransformOrigin.Center)
/** ... and its songs fly in from the right. */
@Composable
fun Modifier.landsSong(since: Long, i: Int): Modifier = if (i > 13) this else lands(since, 540 + i * 60, 0f, 180f, 1f, 0f, TransformOrigin.Center)

@Composable
private fun Modifier.lands(since: Long, delayMs: Int, rise: Float, slide: Float, from: Float, turn: Float, origin: TransformOrigin): Modifier {
    if (!Lively.on) return this
    val fresh = remember { since > 0L && android.os.SystemClock.uptimeMillis() - since < 500L }
    if (!fresh) return this
    val p = remember { Animatable(0f) }
    LaunchedEffect(Unit) { kotlinx.coroutines.delay(delayMs.toLong()); p.animateTo(1f, spring(dampingRatio = .58f, stiffness = 190f)) }
    return this.graphicsLayer {
        val q = 1f - p.value; val s = 1f - (1f - from) * q
        transformOrigin = origin; translationY = q * rise * density; translationX = q * minOf(slide * density, size.width * .4f); scaleX = s; scaleY = s; rotationZ = q * turn
        alpha = (p.value / .3f).coerceIn(0f, 1f)
    }
}

/** 8F: the circle of covers that spins faster and faster while songs are on their way. Still, in a circle, with Animations off. */
@Composable
fun WaitingDial(modifier: Modifier = Modifier) {
    val turn = remember { androidx.compose.runtime.mutableFloatStateOf(0f) }
    if (Lively.on) LaunchedEffect(Unit) { val t0 = androidx.compose.runtime.withFrameMillis { it }; while (true) androidx.compose.runtime.withFrameMillis { turn.floatValue = LivelyRules.waitTurn(it - t0) } }
    Canvas(modifier.onPlaced { Flung.dialAt(it) }) {
        val r = 40f * density; val d = 36f * density
        DIAL_DOTS.forEachIndexed { i, (a, b) ->
            val (x, y) = LivelyRules.waitSpot(i, DIAL_DOTS.size, r, turn.floatValue)
            drawCircle(androidx.compose.ui.graphics.Brush.linearGradient(listOf(Color(a), Color(b)), center + Offset(x - d / 2, y - d / 2), center + Offset(x + d / 2, y + d / 2)), d / 2, center + Offset(x, y))
        }
    }
}
private val DIAL_DOTS = listOf(0xFFFF8A5C to 0xFFB3234E, 0xFF1C9CA6 to 0xFF0C2E4A, 0xFF8A5FF0 to 0xFF2A1463, 0xFFF2C14E to 0xFFD65A2E, 0xFF5FD08A to 0xFF14573A, 0xFFE76FB0 to 0xFF5A1A5E)

/** 8F, its end: the covers that were waited for fly out of the dial into their places. */
object Flung {
    private var x = 0f; private var y = 0f; private var at = 0L; private var n = 0
    internal fun dialAt(c: LayoutCoordinates) { val r = c.rootRect(); x = r.center.x; y = r.center.y; at = android.os.SystemClock.uptimeMillis(); n = 0 }
    /** Still spinning a moment ago? The dial notes the time as it goes. */
    internal fun gone() { at = android.os.SystemClock.uptimeMillis(); n = 0 }
    internal fun claim(): Triple<Float, Float, Int>? = if (at > 0L && android.os.SystemClock.uptimeMillis() - at < 700L && n < 14) Triple(x, y, n++) else null
}

/** A cover in a list: out of the waiting dial when the list has only just come, else still. */
@Composable
fun Modifier.flungIn(): Modifier {
    if (!Lively.on) return this
    val from = remember { Flung.claim() } ?: return this
    val p = remember { Animatable(0f) }
    val at = remember { arrayOfNulls<LayoutCoordinates>(1) }
    LaunchedEffect(Unit) { kotlinx.coroutines.delay(from.third * 35L); p.animateTo(1f, tween(820, easing = OutEase)) }
    return this.onPlaced { at[0] = it }.graphicsLayer {
        val q = 1f - p.value; if (q <= 0f) return@graphicsLayer
        val r = at[0]?.takeIf { it.isAttached }?.rootRect() ?: return@graphicsLayer
        translationX = (from.first - r.center.x) * q; translationY = (from.second - r.center.y) * q; val s = 1f - .2f * q; scaleX = s; scaleY = s
        rotationZ = (if (from.third % 2 == 0) 300f else -300f) * q
    }
}

/** 6B: a cover on its way: grey, its colour over it as far up as the song has come ([share], 0 to 1). */
@Composable
fun FillingCover(artKey: String?, share: Float, modifier: Modifier, corner: androidx.compose.ui.unit.Dp) {
    val up by androidx.compose.animation.core.animateFloatAsState(share.coerceIn(0f, 1f), if (Lively.on) tween(1100, easing = OutEase) else androidx.compose.animation.core.snap(), label = "fills")
    val grey = remember { androidx.compose.ui.graphics.Paint().apply {
        colorFilter = androidx.compose.ui.graphics.ColorFilter.colorMatrix(androidx.compose.ui.graphics.ColorMatrix().apply { setToSaturation(0f); timesAssign(androidx.compose.ui.graphics.ColorMatrix().apply { setToScale(.55f, .55f, .55f, 1f) }) }) } }
    androidx.compose.foundation.layout.Box(modifier.drawWithContent {
        val top = size.height * (1f - up)
        drawIntoCanvas { c -> c.saveLayer(androidx.compose.ui.geometry.Rect(Offset.Zero, size), grey); drawContent(); c.restore() }
        clipRect(top = top) { this@drawWithContent.drawContent() }
    }) { ArtImage(artKey, Modifier.fillMaxSize(), thumb = true, corner = corner) }
}

/**
 * 4A, the search sifts: a result that no longer matches is knocked out sideways and the rest close up with a bounce. A row that leaves the list is drawn
 * once more over the page ([SiftLayer]) as it flies off. Only while somebody is typing ([typed]), never as a list scrolls.
 */
internal object Sift {
    class Ghost(val at: androidx.compose.ui.geometry.Rect, val i: Int, val row: @Composable () -> Unit)
    val ghosts = mutableStateListOf<Ghost>()
    private var until = 0L
    private var q = ""
    fun query(now: String) { if (now != q) { q = now; typed() } }
    fun typed() { until = android.os.SystemClock.uptimeMillis() + 4000 }
    fun out(at: androidx.compose.ui.geometry.Rect?, i: Int, row: @Composable () -> Unit) {
        if (!Lively.on || at == null || at.height <= 0f || ghosts.size > 12 || android.os.SystemClock.uptimeMillis() > until) return
        ghosts += Ghost(at, i, row)
    }
}

/** A search result that can be knocked out by the next letter typed. */
@Composable
internal fun SiftRow(i: Int, modifier: Modifier, row: @Composable () -> Unit) {
    val spot = rememberSpot()
    val now = androidx.compose.runtime.rememberUpdatedState(row)
    val place = remember { arrayOfNulls<androidx.compose.ui.geometry.Rect>(1) }
    androidx.compose.runtime.DisposableEffect(Unit) { onDispose { Sift.out(place[0], i, now.value) } }
    androidx.compose.foundation.layout.Box(modifier.spot(spot).onPlaced { place[0] = it.rootRect() }) { row() }
}

@Composable
internal fun SiftLayer() {
    val d = androidx.compose.ui.platform.LocalDensity.current
    // above the player and the tabs only, as the list it came from
    OverPage(Sift.ghosts.isNotEmpty(), clipFoot = true) {
    for (g in Sift.ghosts.toList()) androidx.compose.runtime.key(g) {
        val t = remember { Animatable(0f) }
        LaunchedEffect(g) { kotlinx.coroutines.delay(minOf(g.i * 25L, 120L)); t.animateTo(1f, tween(520, easing = androidx.compose.animation.core.LinearEasing)); Sift.ghosts.remove(g) }
        androidx.compose.foundation.layout.Box(Modifier.size(with(d) { g.at.width.toDp() }, with(d) { g.at.height.toDp() }).graphicsLayer {
            val q = LivelyRules.knock(g.i, t.value, size.width / density)
            translationX = g.at.left + q.scale * density; translationY = g.at.top + q.rise * density; rotationZ = q.tip; alpha = q.alpha
            // a card of its own, so the row that took its place does not show through it
        }.background(Palette.bg, androidx.compose.foundation.shape.RoundedCornerShape(12.dp))) { g.row() }
    }
    }
}
