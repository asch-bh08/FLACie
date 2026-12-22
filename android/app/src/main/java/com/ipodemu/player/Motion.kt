package com.ipodemu.player

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.VisibilityThreshold
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.drawscope.clipPath
import kotlinx.coroutines.launch
import androidx.compose.foundation.interaction.collectIsPressedAsState

/** Small shared motion: things pop, rise and spring instead of just appearing. */

/** Pops in (grows from a little smaller, fades up, with a springy overshoot) on first show and again whenever [key] changes: a new song's cover. */
@Composable
fun Modifier.popIn(key: Any?, from: Float = 0.86f): Modifier {
    if (!Tweaks.motion) return this
    val a = remember(key) { Animatable(0f) }
    // a row in a list can be built before it is scrolled to (3g0): it moves when it first comes onto the screen, not while nobody sees it
    val seen = remember(key) { kotlinx.coroutines.CompletableDeferred<Unit>() }
    LaunchedEffect(key) { seen.await(); a.animateTo(1f, spring(dampingRatio = 0.55f, stiffness = 380f)) }
    return this.onPlaced { seen.complete(Unit) }.graphicsLayer { val s = from + (1f - from) * a.value; scaleX = s; scaleY = s; alpha = (a.value * 2f).coerceIn(0f, 1f) }
}

/** Slides up a little and fades in when it first appears; [delayMs] staggers a few of these one after another; [riseDp] is how far it comes up from. */
@Composable
fun Modifier.riseIn(delayMs: Int = 0, key: Any? = Unit, riseDp: Float = 28f): Modifier {
    if (!Tweaks.motion) return this
    val a = remember(key) { Animatable(0f) }
    val seen = remember(key) { kotlinx.coroutines.CompletableDeferred<Unit>() }   // as popIn: from when it is first on the screen
    LaunchedEffect(key) { seen.await(); a.animateTo(1f, tween(420, delayMs, FastOutSlowInEasing)) }
    return this.onPlaced { seen.complete(Unit) }.graphicsLayer { translationY = (1f - a.value) * riseDp * density; alpha = a.value }
}

/** When a list or grid screen first showed: its rows rise in only then, not every time one scrolls back into view (that would flicker), and not
 *  on a page come back to with Back (owner, 13 Dec, motion pick 4A: "…"); 0 leaves them still. */
@Composable
fun rememberEntrance(): Long {
    val back = LocalPageBack.current
    return remember { Cascade.since(back, android.os.SystemClock.uptimeMillis()) ?: 0L }
}

/** True on a page that came in by Back (PageMove.BACK): its rows were seen already, so they do not cascade again. */
val LocalPageBack = androidx.compose.runtime.staticCompositionLocalOf { false }
/** Whether this page is the one sliding out: its buttons go with it. */
val LocalPageLeaving = androidx.compose.runtime.staticCompositionLocalOf { false }

/**
 * A row or a card coming in with the screen: it rises from 14 dp below and from see-through, landing with the one spring, one after another 40 ms
 * apart down the first 12 (owner, 13 Dec, motion pick 4A; [cascade] gives an album's songs after its cover's flight their slower rise, pick 2B).
 * Rows laid out later, by scrolling, just appear. Only graphics-layer values move, so nothing is laid out again and nothing can overlap its
 * neighbour; off with Animations off (Tweaks.motion: the app's switch, the phone's Remove animations, battery saver).
 */
@Composable
fun Modifier.entranceRise(since: Long, index: Int, cascade: Cascade = Cascade.LIST): Modifier {
    if (!Tweaks.motion) return this
    val fresh = remember { since > 0L && android.os.SystemClock.uptimeMillis() - since < 500L }
    if (!fresh) return this
    return this.springIn(cascade.delay(index), riseDp = cascade.riseDp, from = 1f)
}

/** The spring every entrance lands with: a touch over, then rest (the web's --m-spring). */
fun <T> moveSpring(visibility: T? = null) = spring(dampingRatio = Moves.SPRING_DAMPING, stiffness = Moves.SPRING_STIFFNESS, visibilityThreshold = visibility)

/** The ease for things that fill or grow (the web's --m-ease, cubic-bezier(.2,.8,.2,1)). */
val MoveEase = androidx.compose.animation.core.CubicBezierEasing(0.2f, 0.8f, 0.2f, 1f)

/** Comes in after [delayMs]: rises [riseDp], grows from [from] and fades up, springing; again whenever [key] changes (a new menu). */
@Composable
fun Modifier.springIn(delayMs: Int, key: Any? = Unit, riseDp: Float = 14f, from: Float = 0.94f): Modifier {
    if (!Tweaks.motion) return this
    val a = remember(key) { Animatable(0f) }
    LaunchedEffect(key) { if (delayMs > 0) kotlinx.coroutines.delay(delayMs.toLong()); a.animateTo(1f, moveSpring()) }
    return this.graphicsLayer {
        val v = a.value
        val s = from + (1f - from) * v; scaleX = s; scaleY = s
        translationY = (1f - v) * riseDp * density
        alpha = (v * 1.6f).coerceIn(0f, 1f)
    }
}

/** A menu's rows coming in close behind its unrolling edge ([Cascade.MENU]): [index] down the menu, each from 10 dp toward that edge and from see-through;
 *  [down] for a menu unrolling downwards. Fresh for each [menu]. */
@Composable
fun Modifier.cascadeIn(index: Int, menu: Any?, down: Boolean = false): Modifier {
    if (!Tweaks.motion) return this
    val c = Cascade.MENU
    val a = remember(menu) { Animatable(0f) }
    LaunchedEffect(menu) { kotlinx.coroutines.delay(c.delay(index).toLong()); a.animateTo(1f, tween(Unfold.ROW_MS, easing = MoveEase)) }
    return this.graphicsLayer { val v = a.value; translationY = (1f - v) * (if (down) -c.riseDp else c.riseDp) * density; alpha = v.coerceIn(0f, 1f) }
}


/** A press makes the thing dip and spring back. */
@Composable
fun Modifier.pressSpring(pressed: Boolean, to: Float = KitTokens.PRESS): Modifier {
    if (!Tweaks.motion) return this
    val s by animateFloatAsState(if (pressed) to else 1f, spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessMedium), label = "press")
    return this.graphicsLayer { scaleX = s; scaleY = s }
}

/** A bounce each time [key] changes (a heart turning solid), not on first show. */
@Composable
fun Modifier.bumpOnChange(key: Any?): Modifier {
    if (!Tweaks.motion) return this
    val a = remember { Animatable(1f) }
    val first = remember { booleanArrayOf(true) }
    LaunchedEffect(key) {
        if (first[0]) { first[0] = false; return@LaunchedEffect }
        a.snapTo(0.6f); a.animateTo(1f, spring(dampingRatio = 0.35f, stiffness = 420f))
    }
    return this.graphicsLayer { scaleX = a.value; scaleY = a.value }
}

/** Where an incoming page starts, as fractions: [slide0] of its width to the right, [rise0] dp below, [alpha0] see-through. It springs to rest. */
data class PageStart(val slide0: Float, val rise0: Float, val alpha0: Float)

/**
 * How a page change moves, matching the web's pages (the overhaul of 10 Dec: "smooth animations ... opening pages"): going deeper, the page rises
 * a little, from a touch to the right, and fades up, landing with a spring; Back comes the other way (from a touch left and above) out of a part
 * fade, the swipe-back drag having moved the old one; a tab change rises and fades. The page's own header and rows then come in one after another
 * (entranceRise). All off with Animations off.
 */
enum class PageMove(val start: PageStart) {
    PUSH(PageStart(0.08f, 18f, 0.1f)), BACK(PageStart(-0.05f, -10f, 0.35f)), TAB(PageStart(0f, 14f, 0f)), NONE(PageStart(0f, 0f, 1f));
    companion object {
        fun of(motion: Boolean, fromDepth: Int, toDepth: Int, sameTop: Boolean): PageMove = when {
            !motion || sameTop -> NONE
            toDepth > fromDepth -> PUSH
            toDepth < fromDepth -> BACK
            else -> TAB
        }
    }
}

/** The spring every page change uses: the one spring, a little firmer so a whole page lands with only a hint of overshoot. */
fun <T> pageSpring() = spring<T>(dampingRatio = 0.78f, stiffness = 420f)

/** A row in a keyed list glides to its new place when the list changes (Up next reordered, a song removed) and fades in/out; off with Animations off. */
@Composable
fun Modifier.glide(scope: androidx.compose.foundation.lazy.LazyItemScope): Modifier =
    if (!Tweaks.motion) this else with(scope) { this@glide.animateItem(fadeInSpec = tween(180), placementSpec = spring(dampingRatio = 0.86f, stiffness = 420f, visibilityThreshold = androidx.compose.ui.unit.IntOffset.VisibilityThreshold), fadeOutSpec = tween(140)) }

/** The same for a card in a keyed grid (Playlists, albums). */
@Composable
fun Modifier.glide(scope: androidx.compose.foundation.lazy.grid.LazyGridItemScope): Modifier =
    if (!Tweaks.motion) this else with(scope) { this@glide.animateItem(fadeInSpec = tween(180), placementSpec = spring(dampingRatio = 0.86f, stiffness = 420f, visibilityThreshold = androidx.compose.ui.unit.IntOffset.VisibilityThreshold), fadeOutSpec = tween(140)) }

/** Keys for the songs in Up next that follow the song, not its place: the path plus which copy of it this is (a song queued twice gets #0 and #1). */
object QueueKeys {
    fun of(paths: List<String>): List<String> {
        val seen = HashMap<String, Int>()
        return paths.map { p -> val n = seen.getOrDefault(p, 0); seen[p] = n + 1; "$p#$n" }
    }
}

/** A cover card dips a little while pressed and springs back (as the web's covers lift on press). */
@Composable
fun Modifier.pressLift(src: androidx.compose.foundation.interaction.MutableInteractionSource, to: Float = 0.96f): Modifier {
    // pressed, and where, from ONE collector (owner, 20 Dec, 3g0: scrolling was laggy): it was two coroutines per cover, and a shelf or a grid
    // builds a cover for every card that scrolls into view. The same as Compose's own: pressed while any press is still down.
    var pressed by remember { androidx.compose.runtime.mutableStateOf(false) }
    // it leans towards the finger, with a light sliding to where it is (owner's pick 10A, gentler, 17 Dec; the web's does it under the mouse)
    var at by remember { androidx.compose.runtime.mutableStateOf(androidx.compose.ui.geometry.Offset.Unspecified) }
    LaunchedEffect(src) {
        val presses = ArrayList<androidx.compose.foundation.interaction.PressInteraction.Press>()
        src.interactions.collect { i ->
            when (i) {
                is androidx.compose.foundation.interaction.PressInteraction.Press -> { presses.add(i); at = i.pressPosition }
                is androidx.compose.foundation.interaction.PressInteraction.Release -> presses.remove(i.press)
                is androidx.compose.foundation.interaction.PressInteraction.Cancel -> presses.remove(i.press)
            }
            pressed = presses.isNotEmpty()
        }
    }
    if (!Lively.on) return pressSpring(pressed, to)
    val k by animateFloatAsState(if (pressed) 1f else 0f, spring(dampingRatio = .45f, stiffness = 420f), label = "lean")
    return this.graphicsLayer {
        val s = 1f - (1f - to) * k; scaleX = s; scaleY = s
        if (k != 0f && at != androidx.compose.ui.geometry.Offset.Unspecified && size.width > 0f) {
            val (x, y) = LivelyRules.lean(at.x / size.width, at.y / size.height, size.width > 260 * density)
            rotationX = x * k; rotationY = y * k; cameraDistance = 10f
        }
    }.drawWithContent {
        drawContent()
        if (k > .01f && at != androidx.compose.ui.geometry.Offset.Unspecified) drawRect(androidx.compose.ui.graphics.Brush.radialGradient(
            listOf(androidx.compose.ui.graphics.Color(0x52FFFFFF), androidx.compose.ui.graphics.Color.Transparent), at, size.maxDimension * .52f), alpha = k.coerceIn(0f, 1f))
    }
}

/** 0 -> 1 as something becomes the chosen one (a tab, a chip), springing; jumps straight there with Animations off. */
@Composable
fun chosenAmount(selected: Boolean, label: String = "chosen"): Float {
    val target = if (selected) 1f else 0f
    if (!Tweaks.motion) return target
    val v by animateFloatAsState(target, spring(dampingRatio = 0.7f, stiffness = 500f), label = label)
    return v
}

/** Rows already shown once (by their list key): a row rises in the first time it appears and simply sits there when scrolled back to. */
private val seenRows: MutableSet<String> = java.util.Collections.newSetFromMap(object : java.util.LinkedHashMap<String, Boolean>(256, .75f, true) {
    override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, Boolean>?) = size > 600
})

/**
 * For rows that arrive after their screen opened (search results as they come in): the first few rise and fade in one after another, the first
 * time each is shown. Off with Animations off.
 */
@Composable
fun Modifier.riseFirstTime(key: String, index: Int): Modifier {
    if (!Tweaks.motion) return this
    val first = remember(key) { synchronized(seenRows) { seenRows.add(key) } }
    if (!first || index > 12) return this
    return riseIn(delayMs = index * 30, key = key, riseDp = 12f)
}

/**
 * The morphing download button (the overhaul, 10 Dec: the upload button that goes drop, fill, tick, "Uploaded" as one thing): while it works
 * a fill in [colour] grows across it (a sliver while it looks, then the share done, easing), and as it finishes the fill sweeps to the end, fades
 * and the button pops with the one spring. At rest (idle, done, failed) nothing is drawn, so the button looks as it always has. [barHeight] and
 * [corner] are the visible button's (a kit button sits in a taller touch box). Drawing and graphics layer only; off with Animations off.
 */
@Composable
fun Modifier.downloadMorph(phase: MorphPhase, done: Int, total: Int, barHeight: androidx.compose.ui.unit.Dp, corner: androidx.compose.ui.unit.Dp,
                           colour: androidx.compose.ui.graphics.Color): Modifier {
    if (!Tweaks.motion) return this
    val look = DownloadMorph.look(phase, done, total)
    val fill = remember { Animatable(if (look.fillAlpha > 0f) look.fill else 0f) }
    val shown = remember { Animatable(look.fillAlpha) }
    val pop = remember { Animatable(1f) }
    val last = remember { arrayOfNulls<MorphPhase>(1) }
    LaunchedEffect(phase, look.fill) {
        val from = last[0]; last[0] = phase
        kotlinx.coroutines.coroutineScope {
            if (DownloadMorph.finishes(from, phase)) {
                launch { pop.snapTo(0.92f); pop.animateTo(1f, moveSpring()) }
                fill.animateTo(1f, tween(Moves.EASE_MS, easing = MoveEase))
                shown.animateTo(0f, tween(Moves.EASE_MS))
                fill.snapTo(0f)
            } else {
                launch { shown.animateTo(look.fillAlpha, tween(if (look.fillAlpha > 0f) 200 else Moves.EXIT_MS)) }
                fill.animateTo(look.fill, tween(Moves.EASE_MS, easing = MoveEase))
            }
        }
    }
    return this
        .graphicsLayer { val k = pop.value; scaleX = k; scaleY = k }
        .drawBehind {
            val a = shown.value; val w = size.width * fill.value
            if (a <= 0.01f || w <= 0f) return@drawBehind
            val h = barHeight.toPx().coerceAtMost(size.height); val top = (size.height - h) / 2f
            val r = corner.toPx().coerceAtMost(h / 2f)
            val clip = androidx.compose.ui.graphics.Path().apply {
                addRoundRect(androidx.compose.ui.geometry.RoundRect(0f, top, size.width, top + h, androidx.compose.ui.geometry.CornerRadius(r)))
            }
            clipPath(clip) { drawRect(colour.copy(alpha = colour.alpha * a), androidx.compose.ui.geometry.Offset(0f, top), androidx.compose.ui.geometry.Size(w, h)) }
        }
}

/** A screen's entrance, shared down to its panels: each panel that shows takes the next place in the stagger ([next]), in the order they are
 *  first laid out (a lazy list lays them out top down). Provided by a screen with [LocalEntrance]; none means no entrance. */
class Entrance(val since: Long) {
    private var n = 0
    fun next(): Int = n++
}

val LocalEntrance = androidx.compose.runtime.staticCompositionLocalOf<Entrance?> { null }

/** A fresh [Entrance] for a screen that has just opened. */
@Composable
fun rememberScreenEntrance(): Entrance { val since = rememberEntrance(); return remember(since) { Entrance(since) } }

/** A panel taking its place in its screen's [LocalEntrance] (nothing without one). */
@Composable
fun Modifier.panelEntrance(): Modifier {
    val e = LocalEntrance.current ?: return this
    val i = remember(e) { e.next() }
    return entranceRise(e.since, i)
}

/** The chosen tab's icon hops (owner's pick 3A, 17 Dec; the web's mv-hop). */
@Composable
fun Modifier.hopsOn(chosen: Boolean): Modifier {
    if (!Lively.on) return bumpOnChange(chosen)
    val a = remember { Animatable(0f) }
    val was = remember { booleanArrayOf(chosen) }
    LaunchedEffect(chosen) { if (chosen && !was[0]) { a.snapTo(0f); a.animateTo(1f, tween(500)) }; was[0] = chosen }
    return this.graphicsLayer { val v = a.value; val up = if (v < .4f) v / .4f else (1f - v) / .6f; translationY = -9f * density * up; val s = 1f + .2f * up; scaleX = s; scaleY = s }
}

/** Two tabs sliding past each other (pick 3A): the page left, and how far along the change is. */
internal class TabSlide {
    class Move(val way: Int, val at: Animatable<Float, androidx.compose.animation.core.AnimationVector1D>)
    private var top: Screen? = null
    private var now = Move(0, Animatable(1f))
    var leaving by androidx.compose.runtime.mutableStateOf<Screen?>(null)
        private set
    private fun tab(s: Screen?) = Tab.entries.indexOfFirst { it.root != null && it.root == s }
    /** Called as the page shows: the change to [to], the same one until the page changes again. */
    fun to(to: Screen, slides: Boolean): Move {
        val from = top
        if (from != to) {
            top = to
            val way = if (slides && from != null) LivelyRules.tabWay(tab(from), tab(to)) else 0
            now = Move(way, Animatable(if (way == 0) 1f else 0f)); leaving = from.takeIf { way != 0 }
        }
        return now
    }
    fun done(m: Move) { if (m === now) leaving = null }
}

/**
 * The graph cards rising onto the visualisers' wall one after another, as the web's viz-in (living-sleeve.css: .5 s, cubic-bezier(.2,1.2,.3,1),
 * 32 ms apart, from 26 px down at 90 % and unseen): found 19 Dec that the phone's cards only appeared.
 */
object VizIn {
    data class Frame(val alpha: Float, val riseDp: Float, val scale: Float)
    private val curve = androidx.compose.animation.core.CubicBezierEasing(.2f, 1.2f, .3f, 1f)
    const val MS = 500
    const val GAP = 32
    fun at(ms: Int, i: Int): Frame {
        val t = ((ms - i * GAP) / MS.toFloat()).coerceIn(0f, 1f)
        if (t <= 0f) return Frame(0f, 26f, .9f)
        if (t >= 1f) return Frame(1f, 0f, 1f)
        val k = curve.transform(t)
        return Frame(t.coerceIn(0f, 1f), 26f * (1f - k), .9f + .1f * k)
    }
}

/** A graph card on the wall: rises in [VizIn] style, the [i]th; nothing moves with Animations off. */
@Composable
fun Modifier.vizIn(i: Int): Modifier {
    if (!Tweaks.motion) return this
    val a = remember { Animatable(0f) }
    LaunchedEffect(Unit) { a.animateTo(((i * VizIn.GAP + VizIn.MS)).toFloat(), tween(i * VizIn.GAP + VizIn.MS, easing = androidx.compose.animation.core.LinearEasing)) }
    return this.graphicsLayer { val f = VizIn.at(a.value.toInt(), i); alpha = f.alpha; translationY = f.riseDp * density; scaleX = f.scale; scaleY = f.scale }
}
