package com.ipodemu.player

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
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
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import kotlinx.coroutines.launch
import com.ipodemu.library.Track

/**
 * Where the [InfinityPair]'s covers sit: one ring round the big cover, the picked place at the top (12 o'clock). Every Quick pick and then every
 * playlist is on it, but only the seven round the top are out; they shrink and fade toward the sides and the rest wait behind the middle (mockup 11,
 * owner 6 Dec: "combine 01 and 03, there's too many covers on 03 but we need that many quick picks"). Pure, unit-tested; the web's flacie.js
 * orbitDial uses the same numbers.
 */
object DialLayout {
    /** The angle between neighbouring covers (radians): three a side reach about 137 degrees from the top. */
    const val STEP = Math.PI * 0.76 / 3
    /** How many places either side of the top a cover is still out (it fades over the last 0.9). */
    const val VISIBLE = 3.3

    /** Cover [k]'s place from the top when the ring has turned to [pos] (cover pos at the top), in -n/2..n/2: the ring loops. */
    fun offset(k: Int, pos: Float, n: Int): Float { var o = ((k - pos) % n + n) % n; if (o >= n / 2f) o -= n; return o }
    /** Its angle: -PI/2 (the top) plus [o] places clockwise. */
    fun angle(o: Float): Double = -Math.PI / 2 + o * STEP
    /** Its size, 1 at the top down to 0.58 at the edge of what shows. */
    fun scale(o: Float): Float { val f = (kotlin.math.abs(o) / VISIBLE.toFloat()).coerceAtMost(1f); return 1f - .42f * f * f }
    /** How much of it shows: whole near the top, fading out past [VISIBLE]. */
    fun alpha(o: Float): Float = ((VISIBLE.toFloat() - kotlin.math.abs(o)) / .9f).coerceIn(0f, 1f)
    /** A full ring (owner, 7 Dec: "make it a full dial", "no hard caps"): [step] between covers, how far either side of the top they show
     *  ([visible]), and the sizes. Every cover goes round it, smaller (not under 36 dp) when more than fit at full size; only past that does the
     *  ring hold fewer than there are, an odd number of places, all filled. The web's orbitDial lay() is the same. */
    data class Ring(val step: Double, val visible: Float, val sizes: Sizes)
    fun ring(side: Float, n: Int, width: Float = side): Ring {
        val half = side / 2
        var cover = (half * .36f).coerceAtMost(118f); var radius = half - cover * .55f - 2f
        val each = (2 * Math.PI * radius / maxOf(n, 1) / 1.1).toFloat()
        if (n > 0 && each < cover) { cover = maxOf(36f, each); radius = half - cover * .55f - 2f }
        // (the big cover leaves 30 dp of the ring's inside under it for the count line)
        val sizes = Sizes(cover, radius, minOf((radius - cover * .62f) * 1.38f, width * .5f, 2 * (radius - cover * .5f - 30f)))
        val fit = maxOf(4, kotlin.math.floor(2 * Math.PI * radius / (cover * 1.1)).toInt())
        if (n <= fit) return Ring(2 * Math.PI / maxOf(n, 4), n + 1f, sizes)
        val k = if (fit % 2 == 1) fit else fit - 1
        return Ring(2 * Math.PI / k, (k - 1) / 2f + .45f, sizes)
    }
    /** Whether the count line (about [labelW] dp wide) fits inside the ring under the big cover, clear of every cover; else it goes under the dial. */
    fun countInside(r: Ring, n: Int, labelW: Float = 150f, labelH: Float = 24f): Boolean {
        val w = labelW / 2 + 4; val y0 = r.sizes.middle / 2 + 6; val y1 = y0 + labelH + 8; val h = r.sizes.cover / 2
        val m = minOf(n, 64) / 2
        for (o in -m..m) {
            if (kotlin.math.abs(o) > r.visible) continue
            val a = -Math.PI / 2 + o * r.step
            val x = (r.sizes.radius * Math.cos(a)).toFloat(); val y = (r.sizes.radius * Math.sin(a)).toFloat()
            if (x + h > -w && x - h < w && y + h > y0 && y - h < y1) return false
        }
        return true
    }
    fun angle(o: Float, step: Double): Double = -Math.PI / 2 + o * step
    /** On a full ring: a little smaller away from the top. */
    fun scale(o: Float, visible: Float): Float { val f = (kotlin.math.abs(o) / visible).coerceAtMost(1f); return 1f - .12f * f * f }
    /** Whole while it has a place on the ring, fading only as it turns past the last one. */
    fun alpha(o: Float, visible: Float): Float = ((visible - kotlin.math.abs(o)) / .3f).coerceIn(0f, 1f)

    /** The cover at the top. */
    fun index(pos: Float, n: Int): Int = if (n == 0) 0 else ((kotlin.math.round(pos).toInt() % n) + n) % n

    /** The ring's sizes for a square [side] dp across: a cover, the ring's radius (to the covers' centres), the big cover in the middle. */
    data class Sizes(val cover: Float, val radius: Float, val middle: Float)
    fun sizes(side: Float, width: Float = side): Sizes {
        val half = side / 2
        val cover = (half * .36f).coerceAtMost(118f)
        val radius = half - cover * .55f - 2f
        return Sizes(cover, radius, minOf((radius - cover * .62f) * 1.38f, width * .5f))
    }
}

/** One choice on the [InfinityPair]: a quick pick (a song) or a playlist; [rows] are what is in it (its album's songs, or the playlist's). */
data class InfinityItem(val key: String, val artKey: String?, val title: String, val sub: String, val play: () -> Unit, val rows: () -> List<Track>, val open: () -> Unit, val now: Boolean = false,
    /** Shuffle play: the playlist, or for a Quick pick all the picks, in a random order (owner, 8 Dec: "add a shuffle button") */
    val shuffle: () -> Unit = play)

/**
 * Home's selector, mockup 11, made clearer (owner, 6 Dec: "it shouldn't cycle through the playlists and quick picks itself: stay on Quick picks,
 * then show the playlists when you switch, with a clear signal it changed; better feedback and haptics; clearer labels like the web; the
 * scrolling feels weird"). The ring holds ONE set, Quick picks or Your playlists, all of it round a full ring ([DialLayout.ring]); the switch above swaps the
 * set (the ring fades round to the new one, a firm tick, the name under it says which), and a sideways swipe on the switch does too. A sideways
 * swipe on the ring turns it like a wheel, flings, and settles on a cover with a tick for each one it passes; up and down stay the page's
 * scroll. It never moves on its own. A tap on a cover turns it to the top. The big cover in the middle carries its name and a play button. Under
 * it its first songs. The web's Home has the same dial (OrbitDial.razor).
 */
@Composable
fun InfinityPair(picks: List<InfinityItem>, lists: List<InfinityItem>, onMore: (Track) -> Unit = {}, onChosen: (String?) -> Unit = {},
                 /** given: the songs under the dial are the app's full song row (heart, +, format mark, menu; owner, 13 Dec: "every song list should have these options") */
                 nav: PlayerNav? = null,
                 /** Home's new top (owner, 12 Dec, 0t: "playlists default"): Playlists first and named so, a tab switch spins the ring right round */
                 listsFirst: Boolean = false,
                 /** in the middle instead of the dial's pick: a grid tile or the song playing (owner, 12 Dec: "make the centre of the selector the result") */
                 centre: InfinityItem? = null,
                 /** the person picked on the dial: a tap, a turn, a Spin or a tab switch (not where it starts) */
                 onPick: (InfinityItem) -> Unit = {},
                 /** under the dial instead of its own name, buttons and songs; [spin] turns the dial to a random one (null with one cover) */
                 below: (@Composable (cur: InfinityItem, spin: (() -> Unit)?, spinning: Boolean) -> Unit)? = null) {
    if (picks.isEmpty() && lists.isEmpty()) return
    val sc = LocalScheme.current
    val view = androidx.compose.ui.platform.LocalView.current
    fun tick() { view.performHapticFeedback(android.view.HapticFeedbackConstants.CLOCK_TICK) }
    fun firm() { view.performHapticFeedback(if (android.os.Build.VERSION.SDK_INT >= 30) android.view.HapticFeedbackConstants.CONFIRM else android.view.HapticFeedbackConstants.VIRTUAL_KEY) }
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    // which set the ring holds: Quick picks first (the playlists when there are no picks)
    var onList by rememberSaveable { mutableStateOf(if (listsFirst) lists.isNotEmpty() else picks.isEmpty()) }
    if (onList && lists.isEmpty()) onList = false
    if (!onList && picks.isEmpty()) onList = true
    val all = if (onList) lists else picks
    val n = all.size
    val nowAt = all.indexOfFirst { it.now }.coerceAtLeast(0)
    // the pick in each set, by key, so it survives the lists being rebuilt (a new song played, the hour moving on)
    var pickKeyQ by rememberSaveable { mutableStateOf(picks.getOrNull(picks.indexOfFirst { it.now }.coerceAtLeast(0))?.key) }
    var pickKeyL by rememberSaveable { mutableStateOf(lists.firstOrNull()?.key) }
    val pickKey = if (onList) pickKeyL else pickKeyQ
    val pick = all.indexOfFirst { it.key == pickKey }.let { if (it < 0) nowAt else it }
    // where the ring has turned to, in covers: cover pos is at the top; unbounded, wrapped by the count so it loops
    val pos = remember(onList, n) { androidx.compose.animation.core.Animatable(pick.toFloat()) }
    // the ring fading round as the set changes
    val swap = remember { androidx.compose.animation.core.Animatable(1f) }
    val cur = all[pick]
    val mid = centre ?: cur
    LaunchedEffect(mid.key) { onChosen(mid.artKey) }
    val spring = androidx.compose.animation.core.spring<Float>(dampingRatio = .82f, stiffness = 380f)
    // the newest lists: the ring's touch handler lives across recompositions, and Quick picks are rebuilt when the song changes (same count, other songs)
    val allNow = androidx.compose.runtime.rememberUpdatedState(all)
    val onPickNow = androidx.compose.runtime.rememberUpdatedState(onPick)
    fun setPick(k: Int) { val l = allNow.value; if (k !in l.indices) return; if (onList) pickKeyL = l[k].key else pickKeyQ = l[k].key; onPickNow.value(l[k]) }
    fun bring(k: Int) = scope.launch {
        val d = DialLayout.offset(k, pos.value, n)
        pos.animateTo(kotlin.math.round(pos.value + d), spring)
    }
    fun choose(k: Int) { setPick(k); tick(); bring(k) }
    fun switchTo(list: Boolean) {
        if (list == onList || (list && lists.isEmpty()) || (!list && picks.isEmpty())) return
        firm()
        // Home's big spin (owner, 12 Dec: "a big spin animation"), one way to Quick picks and back the other; none with animations off
        if (listsFirst && !Tweaks.motion) scope.launch { swap.snapTo(1f) }
        else scope.launch { swap.snapTo(0f); swap.animateTo(1f, if (listsFirst) androidx.compose.animation.core.tween(640, easing = androidx.compose.animation.core.FastOutSlowInEasing) else androidx.compose.animation.core.tween(320)) }
        onList = list
        // the middle follows the new set's pick (as the web's tab switch)
        val l = if (list) lists else picks
        val key = if (list) pickKeyL else pickKeyQ
        (l.firstOrNull { it.key == key } ?: l.firstOrNull { it.now } ?: l.firstOrNull())?.let { onPickNow.value(it) }
    }
    // Spin (owner, 8 Dec: "a random button where it spins the wheel and picks a random song or playlist"): the ring whirls round two to three
    // times, slowing, and lands on a cover chosen at random (never the one it started on), ticking past each one
    var spinning by remember { mutableStateOf(false) }
    fun spin() {
        if (n < 2 || spinning) return
        val start = DialLayout.index(pos.value, n)
        val to = (0 until n).filter { it != start }.random()
        val turns = (2 + (0..1).random()) * n
        val target = kotlin.math.round(pos.value) + turns + DialLayout.offset(to, kotlin.math.round(pos.value), n)
        spinning = true; firm()
        scope.launch {
            var lt = start
            pos.animateTo(target, androidx.compose.animation.core.tween(1700 + 120 * minOf(n, 10), easing = androidx.compose.animation.core.CubicBezierEasing(.15f, .7f, .2f, 1f))) {
                val t = DialLayout.index(value, n); if (t != lt) { lt = t; tick() }
            }
            setPick(DialLayout.index(pos.value, n)); firm(); spinning = false
        }
    }
    BoxWithConstraints(Modifier.fillMaxWidth().semantics { contentDescription = if (onList) "Your playlists" else "Quick picks" }) {
        val w = maxWidth.value
        // square, as wide as the screen allows; on the Fold open and a tablet up to 620 dp, so it fills them instead of floating
        val side = minOf(w - 8f, 620f, androidx.compose.ui.platform.LocalConfiguration.current.screenHeightDp * .66f)
        val ring = DialLayout.ring(side, n, w)
        val sz = ring.sizes
        val countIn = DialLayout.countInside(ring, n)
        val c = side / 2
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
            // the switch: one set or the other; a sideways swipe on it swaps too
            Row(Modifier.clip(RoundedCornerShape(50)).background(Color(0x47000000)).padding(3.dp)
                .pointerInput(onList) {
                    var dx = 0f
                    detectHorizontalDragGestures(onDragStart = { dx = 0f }, onDragEnd = {
                        if (listsFirst) { if (kotlin.math.abs(dx) > 40f) switchTo(!onList) } else if (dx < -40f) switchTo(true) else if (dx > 40f) switchTo(false)
                    }) { ch, d -> ch.consume(); dx += d }
                }, horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                if (listsFirst) {
                    if (lists.isNotEmpty()) DialChip("Playlists", onList) { switchTo(true) }
                    if (picks.isNotEmpty()) DialChip("Quick picks", !onList) { switchTo(false) }
                } else {
                    if (picks.isNotEmpty()) DialChip("Quick picks", !onList) { switchTo(false) }
                    if (lists.isNotEmpty()) DialChip("Your playlists", onList) { switchTo(true) }
                }
            }
            Box((if (listsFirst && !LocalPageBack.current) Modifier.dialOpens() else Modifier).size(side.dp).graphicsLayer {
                alpha = .35f + .65f * swap.value
                if (listsFirst) { rotationZ = (1f - swap.value) * (if (onList) 360f else -360f); val k = .72f + .28f * swap.value; scaleX = k; scaleY = k }
                else rotationZ = (1f - swap.value) * -14f
            }.pointerInput(onList, n, side, ring) {   // (the sizes too: the app handles a turn or a fold itself, review 8 Dec)
                // the feel (owner, 7 Dec: "hard to move and no real feedback"): a finger on the ring turns it round with it, like a wheel (the angle it
                // moves through, so going down the side turns it too); anywhere else a sideways swipe turns it. The middle and its words follow the cover
                // at the top as it passes, with a tick; a flick coasts on and settles on a cover. A sideways swipe on the big cover in the middle swaps
                // Quick picks and Your playlists. A mostly up-or-down move that doesn't start on the ring is the page's scroll.
                val per = sz.cover * 1.1f * density
                val cx = c * density; val cy = c * density
                val midR = sz.middle / 2 * density
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
                    val slop = viewConfiguration.touchSlop
                    val r0 = kotlin.math.hypot(down.position.x - cx, down.position.y - cy)
                    val onRing = r0 > midR + 6f && r0 < (sz.radius + sz.cover * .75f) * density
                    val onMiddle = r0 <= midR
                    val a0 = kotlin.math.atan2(down.position.y - cy, down.position.x - cx)
                    var turning = false; var swapping = false; val p0 = pos.value
                    var lastTop = DialLayout.index(pos.value, n)
                    // recent (time, position) for the fling, in covers a second, whichever way it was turned
                    val hist = ArrayDeque<Pair<Long, Float>>()
                    scope.launch { pos.stop() }
                    var total = 0f; var prevA = a0
                    var lastDx = 0f; var upAt = down.uptimeMillis
                    while (true) {
                        val ev = awaitPointerEvent(PointerEventPass.Initial)
                        val ch = ev.changes.firstOrNull { it.id == down.id } ?: break
                        upAt = ch.uptimeMillis
                        if (!ch.pressed) break
                        val dx = ch.position.x - down.position.x; val dy = ch.position.y - down.position.y
                        lastDx = dx
                        if (!turning && !swapping) {
                            if (kotlin.math.abs(dx) < slop && kotlin.math.abs(dy) < slop) continue
                            // a clearly up-or-down move is the page's scroll wherever it starts (owner, 8 Dec: "I can't scroll down the home page now",
                            // the dial fills most of the screen and a finger on its ring turned it); round or sideways turns the ring
                            if (kotlin.math.abs(dy) > kotlin.math.abs(dx) * 1.6f) break
                            if (onMiddle) { if (kotlin.math.abs(dy) > kotlin.math.abs(dx)) break; swapping = true }   // the page's scroll, or a swap
                            else if (!onRing && kotlin.math.abs(dy) > kotlin.math.abs(dx)) break   // the page's scroll
                            else turning = true
                        }
                        ch.consume()
                        if (swapping) continue
                        val to = if (onRing) {
                            // the angle the finger has moved through round the middle, in covers (one step a cover)
                            val a = kotlin.math.atan2(ch.position.y - cy, ch.position.x - cx)
                            var d = a - prevA
                            if (d > Math.PI) d -= (2 * Math.PI).toFloat() else if (d < -Math.PI) d += (2 * Math.PI).toFloat()
                            prevA = a; total += d
                            p0 - total / ring.step.toFloat()
                        } else p0 - dx / per
                        scope.launch { pos.snapTo(to) }
                        hist.addLast(ch.uptimeMillis to to); while (hist.size > 6) hist.removeFirst()
                        val top = DialLayout.index(to, n)
                        // the middle follows the cover at the top as it passes, with a tick
                        if (top != lastTop) { lastTop = top; tick(); setPick(top) }
                    }
                    if (swapping) {
                        val far = 48.dp.toPx()
                        if (lastDx < -far) switchTo(!onList) else if (lastDx > far) switchTo(!onList)
                    } else if (turning) {
                        // only the moves of the last 100 ms count: dragged, held still, then let go, it settles where it is (review, 8 Dec: it coasted
                        // up to five covers on old speed)
                        while (hist.isNotEmpty() && upAt - hist.first().first > 100) hist.removeFirst()
                    }
                    if (!swapping && turning) scope.launch {
                        // the fling: covers a second over the last moments, where it would coast to, rounded to a cover, never more than five covers on
                        val v = if (hist.size >= 2) (hist.last().second - hist.first().second) / ((hist.last().first - hist.first().first).coerceAtLeast(1) / 1000f) else 0f
                        val coast = (v * .2f).coerceIn(-5f, 5f)
                        // never a whole turn or more in one swipe: with a few playlists it came round to the cover it started on (emulator, 6 Dec)
                        val most = (n - 1).coerceAtLeast(0).toFloat()
                        val target = kotlin.math.round((pos.value + coast).coerceIn(p0 - most, p0 + most))
                        var lt = DialLayout.index(pos.value, n)
                        // a snappier settle than before: it lands on the cover like a detent
                        pos.animateTo(target, androidx.compose.animation.core.spring(dampingRatio = .8f, stiffness = 300f), initialVelocity = v) {
                            val t = DialLayout.index(value, n); if (t != lt) { lt = t; tick(); setPick(t) }
                        }
                        setPick(DialLayout.index(pos.value, n)); firm()
                    }
                }
            }) {
                // the ring's band, faint, behind the covers
                Canvas(Modifier.fillMaxSize()) {
                    drawCircle(Color.White.copy(alpha = .06f), sz.radius * density, Offset(c * density, c * density), style = Stroke(sz.cover * 1.05f * density))
                }
                for (k in 0 until n) {
                    val o = DialLayout.offset(k, pos.value, n)
                    val al = DialLayout.alpha(o, ring.visible)
                    if (al <= .02f) continue
                    val a = DialLayout.angle(o, ring.step)
                    // the cover at the top grows a little as it passes (the feedback the owner missed, 7 Dec)
                    val s = DialLayout.scale(o, ring.visible) * (1f + .18f * (1f - (kotlin.math.abs(o) * 2f).coerceAtMost(1f)))
                    val d = sz.cover
                    val x = c + sz.radius * Math.cos(a).toFloat(); val y = c + sz.radius * Math.sin(a).toFloat()
                    val on = k == pick && centre == null
                    val shape = RoundedCornerShape((d * .22f).dp)
                    val it = all[k]
                    ArtImage(it.artKey, Modifier.offset((x - d / 2).dp, (y - d / 2).dp).lively().size(d.dp)
                        .graphicsLayer { alpha = al; scaleX = s; scaleY = s }
                        .border(if (on) 3.dp else 1.dp, if (on) sc.accent else Color.White.copy(alpha = .14f), shape).clip(shape)
                        .clickable { choose(k) }
                        .semantics { contentDescription = (if (k >= picks.size) "Playlist " else "") + it.title + ", " + it.sub; selected = on; role = Role.Button },
                        thumb = true, corner = (d * .22f).dp)
                }
                // the notch over the middle points at the top place
                Canvas(Modifier.align(Alignment.Center).offset(y = (-(sz.middle / 2) - 14f).dp).size(14.dp, 9.dp)) {
                    drawPath(Path().apply { moveTo(size.width / 2, 0f); lineTo(size.width, size.height); lineTo(0f, size.height); close() }, Color(0xFFF4EFE6))
                }
                // where we are, inside the ring under the big cover (owner, 7 Dec: the ring is full, no gap left for it)
                if (countIn) Box(Modifier.align(Alignment.Center).offset(y = (sz.middle / 2 + 18f).dp).clip(RoundedCornerShape(50)).background(Color(0x5C000000)).padding(horizontal = 10.dp, vertical = 3.dp)) {
                    MonoLabel(if (onList) "${if (listsFirst) "Playlists" else "Your playlists"}  ${pick + 1}/${n}" else "Quick picks  ${pick + 1}/${n}", color = sc.onBg.copy(alpha = .85f))
                }
                // the chosen one, big in the middle, a rounded square; a tap plays it
                val centreShape = RoundedCornerShape((sz.middle * .18f).dp)
                Box(Modifier.align(Alignment.Center).lively(sparks = true).size(sz.middle.dp).border(5.dp, Palette.bg, centreShape).border(7.dp, sc.accent, centreShape).clip(centreShape)
                    .clickable(onClick = mid.play).semantics { contentDescription = "Play ${mid.title}"; role = Role.Button }) {
                    ArtImage(mid.artKey, Modifier.fillMaxSize(), corner = (sz.middle * .18f).dp)
                    // its name and a play button on the cover itself, as the web (owner, 6 Dec: "clearer text labels, tiles, play")
                    Row(Modifier.align(Alignment.BottomCenter).fillMaxWidth()
                        .background(androidx.compose.ui.graphics.Brush.verticalGradient(listOf(Color.Transparent, Color(0x99000000), Color(0xD9000000))))
                        .padding(start = 12.dp, end = 10.dp, top = 28.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                        // where its name is written in full under the dial (Home), the cover carries only Play: on it the name was cut ("Late Nig")
                        if (below == null) Column(Modifier.weight(1f)) {
                            KitTxt(mid.title, KitStyle.BODY, ipod = 14f, weight = FontWeight.Bold, maxLines = 1, color = Color(0xFFF4EFE6))
                            if (mid.sub.isNotBlank()) KitTxt(mid.sub, KitStyle.SMALL, ipod = 12f, maxLines = 1, color = Color(0xCCF4EFE6))
                        } else androidx.compose.foundation.layout.Spacer(Modifier.weight(1f))
                        Box(Modifier.size(40.dp).clip(androidx.compose.foundation.shape.CircleShape).background(sc.accent), contentAlignment = Alignment.Center) {
                            GlyphIcon(Glyph.PLAY, Modifier.size(22.dp), tint = Color(0xFF111111))
                        }
                    }
                }
            }
            // no room inside the ring for the count: just under the dial
            if (!countIn) MonoLabel(if (onList) "${if (listsFirst) "Playlists" else "Your playlists"}  ${pick + 1}/${n}" else "Quick picks  ${pick + 1}/${n}", color = sc.onBg.copy(alpha = .75f))
            if (below != null) { below(cur, if (n > 1) ({ spin() }) else null, spinning); return@Column }
            Column(Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 4.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                MonoLabel(if (onList) "Playlist" else if (cur.now) "Playing now" else "Quick pick", color = sc.accent)
                SerifTitle(cur.title, size = 24f, maxLines = 1, align = TextAlign.Center, italicWords = 0)
                KitTxt(cur.sub, KitStyle.SMALL, ipod = 12f, color = sc.onBgDim, maxLines = 1)
            }
            // Play, Shuffle and Spin under it (owner, 8 Dec: "it feels a little bland, add a shuffle button and a random button")
            Row(Modifier.padding(top = 6.dp, bottom = 2.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                DialAction(Glyph.PLAY, "Play", primary = true, onClick = cur.play)
                DialAction(Glyph.SHUFFLE, "Shuffle", onClick = cur.shuffle)
                if (n > 1) DialAction(Glyph.STAR, if (spinning) "Spinning" else "Spin", onClick = { spin() })
            }
            // what is in the chosen one: its first songs, then more on Show more, more each time (3, 6, 12, 24 ...: owner, 8 Dec "exponential,
            // show more, even more, all"); See all opens it; each song has its menu
            val allRows = remember(cur.key) { cur.rows() }
            var shown by rememberSaveable(cur.key) { mutableStateOf(3) }
            val rows = allRows.take(shown)
            // the full rows carry their own side padding; the old compact rows keep the column's
            val pad = if (nav != null) 0.dp else 16.dp
            if (rows.isNotEmpty()) Column(Modifier.fillMaxWidth().padding(horizontal = pad, vertical = 8.dp).animateContentSize()) {
                Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp - pad), verticalAlignment = Alignment.CenterVertically) {
                    MonoLabel((if (onList) "In " else "From the album · ") + (if (onList) cur.title else rows.first().album.ifBlank { cur.title }), Modifier.weight(1f))
                    KitTxt("See all", KitStyle.SMALL, ipod = 12f, color = sc.accent, weight = FontWeight.SemiBold,
                        modifier = Modifier.lively().clip(RoundedCornerShape(10.dp)).clickable(onClick = cur.open).padding(horizontal = 10.dp, vertical = 10.dp).semantics { role = Role.Button })
                }
                val app = LocalApp.current
                val snap = if (nav != null) rememberSnap(app.player, app.prefs) else null
                rows.forEachIndexed { i, t ->
                    if (nav != null && snap != null) TrackRow(t, nav, snap, onPlay = { app.player.play(allRows, i, null, cur.title, from = "home") })
                    else Row(Modifier.lively().fillMaxWidth().heightIn(min = 52.dp).clip(RoundedCornerShape(10.dp)).clickable { app.player.play(allRows, i, null, cur.title, from = "home") }
                        .semantics { contentDescription = "Play ${t.title} by ${t.artist}" }.padding(vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        ArtImage(t.artKey, Modifier.size(40.dp), thumb = true, corner = 9.dp)
                        Column(Modifier.weight(1f)) {
                            KitTxt(t.title, KitStyle.BODY, ipod = 14f, weight = FontWeight.SemiBold, maxLines = 1)
                            KitTxt(t.artist, KitStyle.SMALL, ipod = 12f, color = sc.onBgDim, maxLines = 1)
                        }
                        if (t.durationMs > 0) MonoLabel(timeOf(t.durationMs))
                        IconAction(Glyph.MORE, "More for ${t.title}", { onMore(t) }, size = 44.dp)
                    }
                }
                // more of it, doubling each time; the last step is everything
                if (allRows.size > shown) {
                    val next = (shown * 2).let { if (it >= allRows.size) allRows.size else it }
                    val word = if (next >= allRows.size) "Show all ${allRows.size}" else if (shown <= 3) "Show more" else "Show even more"
                    KitTxt(word, KitStyle.SMALL, ipod = 12f, color = sc.accent, weight = FontWeight.SemiBold,
                        modifier = Modifier.align(Alignment.CenterHorizontally).lively().clip(RoundedCornerShape(12.dp)).clickable { shown = next }
                            .padding(horizontal = 18.dp, vertical = 12.dp).semantics { role = Role.Button })
                }
            }
        }
    }
}

/** One of Play, Shuffle and Spin under the dial: a pill, the accent for Play. */
@Composable
internal fun DialAction(g: Glyph, word: String, primary: Boolean = false, onClick: () -> Unit) {
    val sc = LocalScheme.current
    // a little press-in and spring back
    val src = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
    val pressed by src.collectIsPressedAsState()
    val k by androidx.compose.animation.core.animateFloatAsState(if (pressed) .92f else 1f, androidx.compose.animation.core.spring(.45f, 700f), label = "press")
    Row(Modifier.lively(sparks = primary).heightIn(min = 44.dp).clip(RoundedCornerShape(50)).background(if (primary) sc.accent else Color(0x33FFFFFF))
        .clickable(interactionSource = src, indication = androidx.compose.foundation.LocalIndication.current, onClick = onClick)
        .semantics { role = Role.Button; contentDescription = word }.padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        GlyphIcon(g, Modifier.size(18.dp), tint = if (primary) Color(0xFF111111) else Color(0xFFF4EFE6))
        KitTxt(word, KitStyle.SMALL, ipod = 13f, weight = FontWeight.SemiBold, color = if (primary) Color(0xFF111111) else Color(0xFFF4EFE6), maxLines = 1)
    }
}

/** Home's buttons under the dial (owner, 14 Dec, the Home mockup: "build this phone home"): a rounded square with its word under it, all in one row. */
@Composable
internal fun SquareAction(g: Glyph, word: String, primary: Boolean = false, onClick: () -> Unit) {
    val sc = LocalScheme.current
    val src = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
    val pressed by src.collectIsPressedAsState()
    val k by androidx.compose.animation.core.animateFloatAsState(if (pressed) .9f else 1f, androidx.compose.animation.core.spring(.45f, 700f), label = "press")
    Column(Modifier.lively(sparks = primary || g == Glyph.SHUFFLE).width(66.dp).clip(RoundedCornerShape(16.dp))
        .clickable(interactionSource = src, indication = androidx.compose.foundation.LocalIndication.current, onClick = onClick)
        .semantics { role = Role.Button; contentDescription = word }.padding(vertical = 2.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(5.dp)) {
        Box(Modifier.size(50.dp).clip(RoundedCornerShape(16.dp)).background(if (primary) sc.accent else Color(0x26FFFFFF)), contentAlignment = Alignment.Center) {
            GlyphIcon(g, Modifier.size(20.dp), tint = if (primary) Color(0xFF111111) else Color(0xFFF4EFE6))
        }
        KitTxt(word, KitStyle.SMALL, ipod = 11.5f, weight = FontWeight.SemiBold, color = Color(0xFFF4EFE6), maxLines = 2, align = TextAlign.Center)
    }
}

/** One side of the dial's switch: cream when on (the web's .odial-chips). */
@Composable
private fun DialChip(word: String, on: Boolean, onClick: () -> Unit) {
    val shape = RoundedCornerShape(50)
    Box(Modifier.lively().heightIn(min = 40.dp).clip(shape).then(if (on) Modifier.background(Color(0xFFF4EFE6), shape) else Modifier)
        .clickable(onClick = onClick).semantics { role = Role.Tab; selected = on; contentDescription = word }.padding(horizontal = 16.dp), contentAlignment = Alignment.Center) {
        KitTxt(word, KitStyle.SMALL, ipod = 13f, weight = FontWeight.SemiBold, color = if (on) Color(0xFF1A1714) else Color(0xC7F4EFE6))
    }
}

private fun timeOf(ms: Long): String { val s = ms / 1000; return "${s / 60}:${(s % 60).toString().padStart(2, '0')}" }
