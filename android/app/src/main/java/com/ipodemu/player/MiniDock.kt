package com.ipodemu.player

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandHorizontally
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.shrinkHorizontally
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.layout.ime
import androidx.compose.animation.core.animateFloat
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.basicMarquee
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.Canvas
import kotlinx.coroutines.launch

/** Where the mini player is (owner, 7 Dec): the bar by default; its ✕ folds it into the song's cover in the middle of the tabs until another song
 *  is picked or the app starts again; Settings can keep it the cover always. */
object MiniDock {
    fun docked(tucked: Boolean, coverOnly: Boolean): Boolean = tucked || coverOnly

    /** Whether the bar is out: a tucked one comes out under Now Playing while that is pulled down, which then lands in it (owner, 16 Dec). */
    fun barShows(tucked: Boolean, coverOnly: Boolean, pulling: Boolean): Boolean = !docked(tucked, coverOnly) || (pulling && !coverOnly)

    /** What a drag on the cover in the tabs does, from how far it went (dp): sideways skips, up brings the bar back. */
    enum class Fling { NONE, NEXT, PREVIOUS, BAR }
    fun fling(dx: Float, dy: Float, skipAt: Float = 36f, upAt: Float = 30f): Fling = when {
        kotlin.math.abs(dx) >= skipAt && kotlin.math.abs(dx) > kotlin.math.abs(dy) -> if (dx < 0) Fling.NEXT else Fling.PREVIOUS
        -dy >= upAt && -dy > kotlin.math.abs(dx) -> Fling.BAR
        else -> Fling.NONE
    }
}

/** The song's cover in the middle of the tab bar, lifted a little, its edge the progress ring as the bar's. Tap: Now Playing. Hold: play / pause.
 *  Swipe sideways: next / previous (the cover follows the finger and spins away). Swipe up: the bar back (not when Settings keeps the cover).
 *  It opens the tabs apart and pops up when the bar folds into it, and sinks back as the bar grows out of it. */
@Composable
fun DockCover(snap: PlayerSnap?, nav: PlayerNav) {
    val last = remember { mutableStateOf<PlayerSnap?>(null) }
    if (snap?.track != null) last.value = snap
    val motion = Tweaks.motion
    AnimatedVisibility(
        snap?.track != null,
        enter = if (motion) expandHorizontally(spring(0.9f, 500f)) + scaleIn(spring(0.45f, 420f), initialScale = 0f) + fadeIn(tween(120)) else fadeIn(tween(1)),
        exit = if (motion) scaleOut(tween(200), targetScale = 0f) + fadeOut(tween(160)) + shrinkHorizontally(tween(240, 120)) else fadeOut(tween(1)),
    ) {
        last.value?.let { s -> s.track?.let { t -> DockCoverFace(s, t, nav) } }
    }
}

@Composable
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
private fun DockCoverFace(snap: PlayerSnap, t: com.ipodemu.library.Track, nav: PlayerNav) {
    val app = LocalApp.current
    val haptic = androidx.compose.ui.platform.LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    val cols = ThemeColour.bar(nav.pageLook, rememberCoverColours(t.artKey))
    val main = Color(cols.main)
    val pos = rememberPosition(app.player, snap.playing)
    val dx = remember { Animatable(0f) }
    val dy = remember { Animatable(0f) }
    // a small bounce each time the song changes, so a skip is seen
    val bounce = remember { Animatable(1f) }
    androidx.compose.runtime.LaunchedEffect(t.path) { if (Tweaks.motion) { bounce.snapTo(.82f); bounce.animateTo(1f, spring(0.4f, 500f)) } }
    var downAt by remember { mutableStateOf(androidx.compose.ui.geometry.Offset.Zero) }
    val shape = RoundedCornerShape(16.dp)
    val density = androidx.compose.ui.platform.LocalDensity.current.density
    // Now Playing grows out of the docked cover (owner, 13 Dec, motion pick 1B)
    val here = rememberSpot()
    Box(Modifier.width(72.dp).fillMaxSize(), contentAlignment = Alignment.Center) {
        Box(
            Modifier.offset(y = (-16).dp).lively().size(58.dp).spot(here)
                .graphicsLayer {
                    translationX = dx.value; translationY = dy.value.coerceAtMost(0f)
                    rotationZ = dx.value / density / 4f
                    val s = bounce.value; scaleX = s; scaleY = s
                }
                .coverShadow(16.dp, 10.dp).clip(shape).background(Palette.bg)
                .drawWithContent {
                    drawContent()
                    val ring = MiniRing.path(size.width, size.height, 1.5.dp.toPx(), 16.dp.toPx() - 1.5.dp.toPx())
                    drawPath(ring, Color.White.copy(alpha = .18f), style = androidx.compose.ui.graphics.drawscope.Stroke(2.dp.toPx()))
                    val dur = app.player.durationMs; val frac = if (dur > 0) (pos.value.toFloat() / dur).coerceIn(0f, 1f) else 0f
                    if (frac > 0f) {
                        val m = androidx.compose.ui.graphics.PathMeasure().apply { setPath(ring, false) }
                        val played = androidx.compose.ui.graphics.Path().also { m.getSegment(0f, m.length * frac, it, true) }
                        drawPath(played, main, style = androidx.compose.ui.graphics.drawscope.Stroke(3.dp.toPx(), cap = androidx.compose.ui.graphics.StrokeCap.Round))
                    }
                }
                .semantics { contentDescription = "${t.title}. Open Now Playing. Hold to ${if (snap.playing) "pause" else "play"}, swipe sideways to skip" }
                .pointerInput(t.path) {
                    detectDragGestures(
                        onDragStart = { downAt = it },
                        onDragEnd = {
                            val f = MiniDock.fling(dx.value / density, dy.value / density)
                            when (f) {
                                MiniDock.Fling.NEXT, MiniDock.Fling.PREVIOUS -> {
                                    haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                    scope.launch {
                                        if (Tweaks.motion) dx.animateTo(dx.value.let { if (it < 0) -260f * density else 260f * density }, tween(150))
                                        if (f == MiniDock.Fling.NEXT) app.player.next() else app.player.prev()
                                        dx.snapTo(0f)
                                    }
                                }
                                MiniDock.Fling.BAR -> { scope.launch { dx.snapTo(0f) }; if (!app.ui.miniCoverOnly) app.ui.tuckMini(false) }
                                MiniDock.Fling.NONE -> scope.launch { dx.animateTo(0f, spring(0.5f, 500f)) }
                            }
                            scope.launch { dy.animateTo(0f, spring(0.6f, 500f)) }
                        },
                        onDragCancel = { scope.launch { dx.animateTo(0f); dy.animateTo(0f) } },
                    ) { ch, d -> ch.consume(); scope.launch { dx.snapTo(dx.value + d.x); dy.snapTo((dy.value + d.y).coerceIn(-60f * density, 0f)) } }
                }
                .combinedClickable(
                    onClick = { nav.openNowPlayingFrom(here) },
                    onLongClick = { haptic.performHapticFeedback(HapticFeedbackType.LongPress); app.player.toggle() },
                ),
            contentAlignment = Alignment.Center,
        ) {
            ArtImage(t.artKey, Modifier.size(50.dp), thumb = true, corner = 11.dp)
            // paused: the cover dims under a small play mark, so it is clear nothing is playing
            if (!snap.playing) Box(Modifier.size(50.dp).clip(RoundedCornerShape(11.dp)).background(Color(0x88000000)), contentAlignment = Alignment.Center) {
                Box(Modifier.size(24.dp).clip(CircleShape).background(main), contentAlignment = Alignment.Center) {
                    GlyphIcon(Glyph.PLAY, Modifier.size(11.dp), Color(DesignColour.readableOn(main.toArgb())))
                }
            }
        }
    }
}

/** The chip's widths (dp): its most, and under [WORDS] it is just the cover (no word cut off: owner, 7 Dec). */
object ChipFit {
    const val MAX = 150f
    const val MIN = 40f
    const val WORDS = 86f

    /**
     * The header row's split (the web's top bar does the same with flex): beside a search box both shrink as the row narrows, the search box three
     * times as fast (its basis 200, the chip's 140); beside a page's title the title keeps the room it needs and the chip has what is left.
     * [room]: the width the title or search and the chip share; [titleWidth]: the title's one-line width, or null beside a search box.
     * Returns the chip's width.
     */
    fun chipWidth(room: Float, titleWidth: Float?): Float {
        if (titleWidth != null) return (room - titleWidth - 8f).coerceIn(MIN, MAX - 10f)
        val over = (200f + 140f + 8f) - room
        if (over <= 0f) return 140f
        // (the search box keeps at least its magnifier and the What's this song? button, ~100 dp)
        return (140f - over * 140f / (200f * 3f + 140f)).coerceAtMost(room - 100f - 8f).coerceIn(MIN, 140f)
    }
}

/**
 * A page's header with the playing song's chip beside its title or search box (owner, 7 Dec: the bar's ✕ makes the song a chip at the top, on every
 * page; both shrink smoothly; a title wins; nothing cut off). [main] is the title or the search box; the chip shows only while the bar is folded away.
 */
@Composable
fun HeaderWithChip(modifier: Modifier = Modifier, title: Boolean, chip: Boolean = true, main: @Composable () -> Unit) {
    val app = LocalApp.current
    val snap = rememberSnap(app.player, app.prefs)
    val nav = LocalPlayerNav.current
    val on = MiniDock.docked(app.ui.miniTucked, app.ui.miniCoverOnly) && snap.track != null && LocalStyle.current.modern && !LocalHardware.current
    if (!on || !chip) { Box(modifier) { main() }; return }
    val density = androidx.compose.ui.platform.LocalDensity.current
    androidx.compose.ui.layout.SubcomposeLayout(modifier) { c ->
        val room = c.maxWidth.toFloat() / density.density
        val titleW = if (title) subcompose("measure") { main() }.first().maxIntrinsicWidth(c.maxHeight).toFloat() / density.density else null
        val chipW = ChipFit.chipWidth(room, titleW)
        val gap = 8.dp.roundToPx()
        val chipPx = (chipW * density.density).toInt()
        val mainP = subcompose("main") { main() }.first().measure(c.copy(minWidth = 0, maxWidth = (c.maxWidth - chipPx - gap).coerceAtLeast(0)))
        val chipP = subcompose("chip") { HeaderChip(snap, nav) }.first().measure(androidx.compose.ui.unit.Constraints.fixed(chipPx, 40.dp.roundToPx()))
        val h = maxOf(mainP.height, chipP.height)
        layout(c.maxWidth, h) {
            mainP.place(0, (h - mainP.height) / 2)
            chipP.place(c.maxWidth - chipPx, (h - chipP.height) / 2)
        }
    }
}

/**
 * The song as a chip: its cover with the song's progress round it, its name (rolling slowly when it doesn't fit, never cut with "…"), and bars
 * while it plays; under [ChipFit.WORDS] wide, just the cover with the bars on it. Tap: Now Playing; hold: play / pause.
 */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
fun NowChip(snap: PlayerSnap, nav: PlayerNav?, modifier: Modifier = Modifier, body: () -> Float = { 1f }) {
    val app = LocalApp.current
    val t = snap.track ?: return
    val haptic = androidx.compose.ui.platform.LocalHapticFeedback.current
    val cols = ThemeColour.bar(nav?.pageLook, rememberCoverColours(t.artKey))
    val main = Color(cols.main); val tone = Color(cols.tone)
    // (read only where the ring is drawn, so the chip is not composed again four times a second)
    val pos = rememberPosition(app.player, snap.playing)
    // Now Playing grows out of the chip too (owner, 13 Dec, motion pick 1B)
    val here = rememberSpot()
    var chipHeld by remember { mutableStateOf(false) }
    // tapped or held; pulled, it comes along with the finger, and let go a third of the way down (or flung) it is the bar again (owner, 17 Dec, 1x3: "…"; the web's motion.js). Sooner than that it springs back up
    val drag = Modifier.graphicsLayer { alpha = if (ChipPull.from != null && nav != null) 0f else 1f }.pointerInput(Unit) {
        val moves = ArrayDeque<Pair<Long, Float>>()
        detectDragGestures(onDragStart = { moves.clear(); here.rect()?.let { ChipPull.start(it) } }, onDragCancel = { ChipPull.let(false) {} }, onDragEnd = {
            val down = LivelyRules.chipLands(LivelyRules.chipDrag(ChipPull.by.y, ChipPull.way), LivelyRules.throwSpeed(moves, android.os.SystemClock.uptimeMillis()))
            if (down) haptic.performHapticFeedback(HapticFeedbackType.LongPress)
            ChipPull.let(down) { app.ui.tuckMini(false) }
        }) { ch, d -> ch.consume(); ChipPull.by += d; moves.addLast(ch.uptimeMillis to ChipPull.by.y); if (moves.size > 30) moves.removeFirst() }
    }
    androidx.compose.foundation.layout.BoxWithConstraints(modifier.then(drag).lively().height(40.dp)
        .spot(here).clip(RoundedCornerShape(20.dp))
        // ([body]: how much of its own colour and edge it has; the bar that turns into it brings its own shape. Read only where it is drawn)
        // (the colours are mixed once, not at each step of a drag, and what can't be seen is not drawn)
        .drawWithCache { val ground = androidx.compose.ui.graphics.Brush.horizontalGradient(listOf(tone, Palette.surface)); onDrawBehind { val a = body(); if (a > 0f) drawRect(ground, alpha = a) } }
        .drawWithContent { drawContent(); val a = body(); if (a > 0f) drawRoundRect(main, alpha = a, cornerRadius = androidx.compose.ui.geometry.CornerRadius(20.dp.toPx()), style = androidx.compose.ui.graphics.drawscope.Stroke(1.5.dp.toPx())) }
        .semantics {
            contentDescription = "${t.title} by ${t.artist}. Open Now Playing. Hold for the song menu"
            this.customActions = listOf(androidx.compose.ui.semantics.CustomAccessibilityAction("Bring the bar back") { app.ui.tuckMini(false); true })
        }
        .combinedClickable(
            // its cover flies up into Now Playing and back down into the chip when it closes (owner, 8 Dec: "…")
            onClick = { if (nav != null) { here.rect()?.let { nav.npFrom = it }; nav.openFromCover("chip") } else app.ui.requestNowPlaying() },
            // held: its own small menu grows out of it (2g3/2g7/2g9: Pause, Shuffle, Repeat, Stop); it used to pause
            onLongClick = { haptic.performHapticFeedback(HapticFeedbackType.LongPress); chipHeld = true })) {
        ChipHoldPanel(chipHeld, snap, main) { chipHeld = false }
        val words = maxWidth.value >= ChipFit.WORDS
        Row(Modifier.fillMaxSize().padding(start = 4.dp, end = if (words) 10.dp else 4.dp), verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = if (words) Arrangement.spacedBy(7.dp) else Arrangement.Center) {
            Box(Modifier.size(32.dp).drawWithContent {
                drawContent()
                drawArc(Color.White.copy(alpha = .18f), 0f, 360f, false, style = androidx.compose.ui.graphics.drawscope.Stroke(2.dp.toPx()))
                val dur = app.player.durationMs; val frac = if (dur > 0) (pos.value.toFloat() / dur).coerceIn(0f, 1f) else 0f
                if (frac > 0f) drawArc(main, -90f, 360f * frac, false, style = androidx.compose.ui.graphics.drawscope.Stroke(2.5.dp.toPx(), cap = androidx.compose.ui.graphics.StrokeCap.Round))
            }, contentAlignment = Alignment.Center) {
                ArtImage(t.artKey, Modifier.size(26.dp).then(if (nav != null) Modifier.sharedCoverFrom("chip", nav, 13.dp) else Modifier), thumb = true, circle = true)
                if (!words) PlayingBars(snap.playing, main, Modifier.align(Alignment.BottomEnd).size(10.dp))
            }
            if (words) {
                // a name too long for the chip rolls round slowly while the song plays (Modifier.basicMarquee moves only text wider than its box); paused it rests, or the page
                // was drawn forty times a second for nothing (24 Dec)
                androidx.compose.foundation.text.BasicText("${t.title} · ${t.artist}", Modifier.weight(1f).then(if (snap.playing) Modifier.basicMarquee(iterations = Int.MAX_VALUE, initialDelayMillis = 1200, velocity = 28.dp) else Modifier),
                    style = androidx.compose.ui.text.TextStyle(fontFamily = DesignFonts.sans, color = Palette.ink, fontSize = 13.sp, fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold), maxLines = 1, softWrap = false)
                PlayingBars(snap.playing, main, Modifier.size(width = 12.dp, height = 12.dp))
            }
        }
    }
}

/** The chip being pulled down the page towards where the bar lives. A copy of it is what moves, over everything ([ChipPullLayer]): its header would cut it off. */
internal object ChipPull {
    /** Where the chip sits, while it is pulled. */
    var from by mutableStateOf<androidx.compose.ui.geometry.Rect?>(null); private set
    var by by mutableStateOf(androidx.compose.ui.geometry.Offset.Zero)
    /** Let go: true on its way to being the bar, false on its way home, null still held. */
    var lands by mutableStateOf<Boolean?>(null); private set
    internal var then: () -> Unit = {}
    /** Which pull this is, and how much of its way home the last one has gone (0 to 1). */
    var pull by androidx.compose.runtime.mutableIntStateOf(0); private set
    internal var back = 0f
    /** Caught while it still springs home it goes on from where it is: it kept the spring's place, and came along with only a part of the finger's way (24 Dec). */
    fun start(r: androidx.compose.ui.geometry.Rect) {
        by = if (from != null && lands == false) LivelyRules.caught(by, back) else androidx.compose.ui.geometry.Offset.Zero
        from = r; lands = null; back = 0f; pull++
    }
    fun let(down: Boolean, then: () -> Unit) { if (from == null) return; this.then = then; lands = down }
    fun end() { from = null; lands = null }
    /** From the chip's place down to the bar's, in px. */
    val way: Float get() = ((Lively.foot - (from?.top ?: 0f)) * .9f).coerceAtLeast(200f)
}

/** The copy of the chip under the finger: it grows as it nears the foot; let go there it spreads into the bar, sooner it springs back up. */
@Composable
internal fun ChipPullLayer(snap: PlayerSnap) = OverPage(ChipPull.from != null) { ChipPull.from?.let { PulledChip(it, snap) } }

@Composable
private fun PulledChip(r: androidx.compose.ui.geometry.Rect, snap: PlayerSnap) {
    val d = androidx.compose.ui.platform.LocalDensity.current
    val end = remember(r, ChipPull.pull) { Animatable(0f) }
    androidx.compose.runtime.LaunchedEffect(r, ChipPull.pull, ChipPull.lands) {
        val down = ChipPull.lands ?: return@LaunchedEffect
        if (Tweaks.motion) { if (down) end.animateTo(1f, tween(260)) else end.animateTo(1f, spring(.62f, 380f)) { ChipPull.back = value } }
        if (down) ChipPull.then(); ChipPull.end()
    }
    Box(Modifier.size(with(d) { r.width.toDp() }, with(d) { r.height.toDp() }).graphicsLayer {
        val by = ChipPull.by; val k = end.value; val grown = 1f + LivelyRules.chipDrag(by.y, ChipPull.way) * .25f
        if (ChipPull.lands == true) {
            // into the middle of the foot, spreading to the bar's width as it goes
            val x = (ChipPullTarget.width - r.width) / 2 - r.left
            translationX = r.left + by.x + (x - by.x) * k; translationY = r.top + by.y + (ChipPull.way / .9f - r.height - by.y) * k
            scaleX = grown + (ChipPullTarget.width * .92f / r.width - grown) * k; scaleY = grown + .35f * k; alpha = 1f - k * .6f
        } else { translationX = r.left + by.x * (1f - k); translationY = r.top + by.y * (1f - k); val s = grown + (1f - grown) * k; scaleX = s; scaleY = s }
    }) { NowChip(snap, null, Modifier.fillMaxSize()) }
}
internal object ChipPullTarget { @Volatile var width = 1f }

/** The header's chip, telling the pinned one whether it is on screen (scrolled off the top, or gone with its page: the pinned one shows). */
@Composable
private fun HeaderChip(snap: PlayerSnap, nav: PlayerNav?) {
    val app = LocalApp.current
    val top = androidx.compose.foundation.layout.WindowInsets.statusBars.getTop(androidx.compose.ui.platform.LocalDensity.current)
    val me = remember { Any() }
    DisposableEffect(Unit) { onDispose { app.ui.headerChip(me, false) } }
    NowChip(snap, nav, Modifier.fillMaxSize().onGloballyPositioned { co ->
        app.ui.headerChip(me, co.isAttached && co.positionInWindow().y >= top - 2)
    })
}

/** Three bars moving while the song plays, still when paused. */
@Composable
private fun PlayingBars(playing: Boolean, colour: Color, modifier: Modifier) {
    val still = !playing || !Tweaks.motion
    if (still) { StillBars(colour, modifier); return }
    // the bars only tick while they move: a paused song asked for a new frame sixty times a second for nothing
    // 12 steps a second by a timer: an infinite transition here redrew every page 60 times a second while a song played (owner, 16 Dec)
    var k by remember { mutableStateOf(0f) }
    SeenEffect(Unit) { val t0 = System.nanoTime(); while (true) { k = ((System.nanoTime() - t0) / 1e9f) % 1f; kotlinx.coroutines.delay(83) } }
    Canvas(modifier) {
        val w = size.width / 5f
        for (i in 0 until 3) {
            val ph = (k + i * .33f) % 1f
            val hgt = if (still) .4f else .3f + .7f * kotlin.math.abs(kotlin.math.sin(ph * Math.PI)).toFloat()
            drawRoundRect(colour, topLeft = androidx.compose.ui.geometry.Offset(i * 2 * w, size.height * (1 - hgt)), size = androidx.compose.ui.geometry.Size(w, size.height * hgt),
                cornerRadius = androidx.compose.ui.geometry.CornerRadius(w / 2))
        }
    }
}

/** The three bars at rest (paused, or animations off). */
@Composable
private fun StillBars(colour: Color, modifier: Modifier) {
    Canvas(modifier) {
        val w = size.width / 5f
        for (i in 0 until 3) drawRoundRect(colour, topLeft = androidx.compose.ui.geometry.Offset(i * 2 * w, size.height * .6f), size = androidx.compose.ui.geometry.Size(w, size.height * .4f),
            cornerRadius = androidx.compose.ui.geometry.CornerRadius(w / 2))
    }
}

/** The chip pinned at the top right while no header shows one (scrolled away, or a page without it): just the cover. */
@Composable
fun PinnedChip(snap: PlayerSnap, nav: PlayerNav, modifier: Modifier = Modifier) {
    val app = LocalApp.current
    // (not while typing: the search box is at the top then, and the keyboard is up)
    val typing = androidx.compose.foundation.layout.WindowInsets.ime.getBottom(androidx.compose.ui.platform.LocalDensity.current) > 0
    val show = MiniDock.docked(app.ui.miniTucked, app.ui.miniCoverOnly) && snap.track != null && !nav.nowPlaying && !app.ui.headerChipShown && !typing
    androidx.compose.animation.AnimatedVisibility(show, modifier, enter = scaleIn(spring(0.5f, 500f), initialScale = .4f) + fadeIn(tween(120)), exit = scaleOut(tween(150), targetScale = .4f) + fadeOut(tween(120))) {
        NowChip(snap, nav, Modifier.size(40.dp).coverShadow(20.dp, 8.dp))
    }
}
