package com.ipodemu.player

import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.draw.drawBehind
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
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
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import kotlinx.coroutines.launch
import com.ipodemu.library.Track

/**
 * Where the [InfinityPair]'s covers sit: one ring round the big cover, the picked place at the top (12 o'clock). Every Quick pick and then every
 * playlist is on it, but only the seven round the top are out; they shrink and fade toward the sides and the rest wait behind the middle (mockup 11,
 * owner 6 Dec: "…"). Pure, unit-tested; the web's flacie.js
 * orbitDial uses the same numbers.
 */
object DialLayout {
    /** Where a spin lands: any cover but the one it starts on, and one with something to play: an empty playlist is no surprise, a tap on it did nothing (24 Dec). */
    fun surprise(n: Int, start: Int, plays: (Int) -> Boolean): Int { val any = (0 until n).filter { it != start }.shuffled(); return any.firstOrNull(plays) ?: any.first() }
    /** The angle between neighbouring covers: 40 degrees, two a side of the top. */
    const val STEP = Math.PI * 2 / 9
    /** How many places either side of the top a cover is still out (it fades over the last 0.3). */
    const val VISIBLE = 2.6f

    /** Cover [k]'s place from the top when the arc has turned to [pos] (cover pos at the top), in -n/2..n/2: it loops. */
    fun offset(k: Int, pos: Float, n: Int): Float { var o = ((k - pos) % n + n) % n; if (o >= n / 2f) o -= n; return o }
    /** Its angle: -PI/2 (the top) plus [o] places clockwise. */
    fun angle(o: Float): Double = -Math.PI / 2 + o * STEP
    /** Its size: a little bigger at the top, smaller down the sides. */
    fun scale(o: Float): Float = 1.12f - minOf(3f, kotlin.math.abs(o)) * .16f
    /** How far out a cover shows with [n] of them: with few, one that turns past the end comes in at the other, so it has faded by then. */
    fun visible(n: Int): Float = minOf(VISIBLE, if (n % 2 == 1) n / 2f else n / 2f + .3f)
    fun alpha(o: Float, visible: Float): Float = ((visible - kotlin.math.abs(o)) / .3f).coerceIn(0f, 1f)
    /** The cover at the top. */
    fun index(pos: Float, n: Int): Int = if (n == 0) 0 else ((kotlin.math.round(pos).toInt() % n) + n) % n

    /** The half circle in a box [width] dp wide: a cover, the arc's radius and centre (to the covers' centres), the big cover and its top, the box's
     *  height. The web's orbitDial lay() is the same. */
    data class Arc(val cover: Float, val radius: Float, val cx: Float, val cy: Float, val middle: Float, val middleTop: Float, val height: Float)
    /** The clear space round the big cover: nothing touches it (4b1). */
    const val CLEAR = 10f
    fun arc(width: Float): Arc {
        val cover = (width * .155f).coerceIn(48f, 96f); val radius = width / 2 - cover * .6f
        // (the picked cover at the top is 1.12 of a cover, its middle .62 down)
        val middle = width * .29f; val top = cover * 1.18f + CLEAR
        // the end covers hang as low as the big one's foot: the words under the arc start below both
        val ends = radius * (1f - kotlin.math.cos(2 * STEP).toFloat()) + cover * (.62f + scale(2f) / 2)
        return Arc(cover, radius, width / 2, radius + cover * .62f, middle, top, maxOf(top + middle, ends) + CLEAR)
    }
}

/** One choice on the [InfinityPair]: a quick pick (a song) or a playlist; [rows] are what is in it (its album's songs, or the playlist's). */
data class InfinityItem(val key: String, val artKey: String?, val title: String, val sub: String, val play: () -> Unit, val rows: () -> List<Track>, val open: () -> Unit, val now: Boolean = false,
    /** Shuffle play: the playlist, or for a Quick pick all the picks, in a random order (owner, 8 Dec: "…") */
    val shuffle: () -> Unit = play,
    /** the song a tap on the big cover starts, so its first bytes are fetched on the first tap; null: nothing to fetch (it is in the player already) */
    val first: () -> Track? = { rows().firstOrNull() },
    /** a radio station's name: its drawn picture (or its own, [artKey]) stands in for a cover (4v0) */
    val station: String? = null)

/**
 * Home's half circle (3r4, 22 Dec, mockup E): the covers in an arc over one big cover, five out at a time, the rest waiting off its ends. It holds ONE
 * set, Playlists or Quick picks; the switch above swaps them (a sideways swipe on it does too). A sideways drag anywhere on it slides the covers round,
 * flings, and settles on a cover with a tick for each one it passes; up and down stay the page's scroll. It never moves on its own. A tap on a cover
 * brings it to the middle; one tap on the big cover plays, two spin it to a random one (4b1). The web's Home has the same (OrbitDial.razor).
 */
@Composable
fun InfinityPair(picks: List<InfinityItem>, lists: List<InfinityItem>, onChosen: (String?) -> Unit = {},
                 /** in the middle instead of the half circle's pick: a random pick or the song playing */
                 centre: InfinityItem? = null,
                 /** the middle is playing: a tap pauses it */
                 playing: Boolean = false,
                 /** the cover says what a tap does; not where Play is a button under it (4i0) */
                 sign: Boolean = true,
                 /** the person picked one: a tap, a slide, a Spin or a tab switch (not where it starts) */
                 onPick: (InfinityItem) -> Unit = {},
                 /** the radio's stations, the third tab (4v0); null: no such tab. [radioOn]: it is the one held */
                 radio: List<InfinityItem>? = null, radioOn: Boolean = false, onRadio: (Boolean) -> Unit = {},
                 /** bring this one to the middle (a press on its row under the half circle) */
                 turnTo: String? = null,
                 /** the name, buttons and songs under it; [spins]: there is more than one cover, so two taps on the big one spin it */
                 below: @Composable (cur: InfinityItem, spins: Boolean) -> Unit) {
    if (picks.isEmpty() && lists.isEmpty()) return
    val onRadio2 = radioOn && !radio.isNullOrEmpty()
    val sc = LocalScheme.current
    val view = androidx.compose.ui.platform.LocalView.current
    fun tick() { view.performHapticFeedback(android.view.HapticFeedbackConstants.CLOCK_TICK) }
    fun firm() { view.performHapticFeedback(if (android.os.Build.VERSION.SDK_INT >= 30) android.view.HapticFeedbackConstants.CONFIRM else android.view.HapticFeedbackConstants.VIRTUAL_KEY) }
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    // which set the half circle holds: Playlists first
    var onList by rememberSaveable { mutableStateOf(lists.isNotEmpty()) }
    if (onList && lists.isEmpty()) onList = false
    if (!onList && picks.isEmpty()) onList = true
    val all = if (onRadio2) radio!! else if (onList) lists else picks
    val n = all.size
    val nowAt = all.indexOfFirst { it.now }.coerceAtLeast(0)
    // the pick in each set, by key, so it survives the lists being rebuilt (a new song played, the hour moving on)
    var pickKeyQ by rememberSaveable { mutableStateOf(picks.getOrNull(picks.indexOfFirst { it.now }.coerceAtLeast(0))?.key) }
    var pickKeyL by rememberSaveable { mutableStateOf(lists.firstOrNull()?.key) }
    var pickKeyR by rememberSaveable { mutableStateOf<String?>(null) }
    val pickKey = if (onRadio2) pickKeyR else if (onList) pickKeyL else pickKeyQ
    val pick = all.indexOfFirst { it.key == pickKey }.let { if (it < 0) nowAt else it }
    // where the ring has turned to, in covers: cover pos is at the top; unbounded, wrapped by the count so it loops
    val pos = remember(onList, onRadio2, n) { androidx.compose.animation.core.Animatable(pick.toFloat()) }
    // the ring fading round as the set changes
    val swap = remember { androidx.compose.animation.core.Animatable(1f) }
    val cur = all[pick]
    val mid = centre ?: cur
    LaunchedEffect(mid.key, mid.artKey) { onChosen(mid.artKey) }   // (a live station stays the same one while its songs change)
    val spring = androidx.compose.animation.core.spring<Float>(dampingRatio = .82f, stiffness = 380f)
    // the newest lists: the ring's touch handler lives across recompositions, and Quick picks are rebuilt when the song changes (same count, other songs)
    val allNow = androidx.compose.runtime.rememberUpdatedState(all)
    val onPickNow = androidx.compose.runtime.rememberUpdatedState(onPick)
    fun setPick(k: Int) { val l = allNow.value; if (k !in l.indices) return; if (onRadio2) pickKeyR = l[k].key else if (onList) pickKeyL = l[k].key else pickKeyQ = l[k].key; onPickNow.value(l[k]) }
    fun bring(k: Int) = scope.launch {
        val d = DialLayout.offset(k, pos.value, n)
        pos.animateTo(kotlin.math.round(pos.value + d), spring)
    }
    fun choose(k: Int) { setPick(k); tick(); bring(k) }
    // the three tabs in order: Playlists, Quick picks, Radio
    fun toRadio() { if (!onRadio2 && !radio.isNullOrEmpty()) { firm(); onRadio(true); scope.launch { if (Tweaks.motion) { swap.snapTo(0f); swap.animateTo(1f, androidx.compose.animation.core.tween(600, easing = OutEase)) } else swap.snapTo(1f) } } }
    fun switchTo(list: Boolean) {
        if ((list && lists.isEmpty()) || (!list && picks.isEmpty())) return
        if (onRadio2) onRadio(false) else if (list == onList) return
        firm()
        // the other set turns in from a little to its side; none with animations off
        scope.launch { if (Tweaks.motion) { swap.snapTo(0f); swap.animateTo(1f, androidx.compose.animation.core.tween(600, easing = OutEase)) } else swap.snapTo(1f) }
        onList = list
        // the middle follows the new set's pick (as the web's tab switch)
        val l = if (list) lists else picks
        val key = if (list) pickKeyL else pickKeyQ
        (l.firstOrNull { it.key == key } ?: l.firstOrNull { it.now } ?: l.firstOrNull())?.let { onPickNow.value(it) }
    }
    LaunchedEffect(turnTo) {
        val k = all.indexOfFirst { it.key == turnTo }
        if (k >= 0 && turnTo != pickKeyR) { pickKeyR = turnTo; pos.animateTo(kotlin.math.round(pos.value + DialLayout.offset(k, pos.value, n)), spring) }
    }
    // Spin (owner, 8 Dec: "…"): the ring whirls round two to three
    // times, slowing, and lands on a cover chosen at random (never the one it started on), ticking past each one
    var spinning by remember { mutableStateOf(false) }
    // a finger down while it whirls stops it: that touch only stops, it doesn't play what it stopped on
    val stopped = remember { booleanArrayOf(false) }
    fun spin() {
        if (n < 2 || spinning) return
        val start = DialLayout.index(pos.value, n)
        val to = DialLayout.surprise(n, start) { all[it].now || all[it].first() != null }
        val turns = (2 + (0..1).random()) * n
        val target = kotlin.math.round(pos.value) + turns + DialLayout.offset(to, kotlin.math.round(pos.value), n)
        spinning = true; firm()
        scope.launch {
            try {
                var lt = start
                pos.animateTo(target, androidx.compose.animation.core.tween(1700 + 120 * minOf(n, 10), easing = androidx.compose.animation.core.CubicBezierEasing(.15f, .7f, .2f, 1f))) {
                    val t = DialLayout.index(value, n); if (t != lt) { lt = t; tick() }
                }
                setPick(DialLayout.index(pos.value, n)); firm()
            } finally { spinning = false }
        }
    }
    BoxWithConstraints(Modifier.fillMaxWidth().semantics { contentDescription = if (onRadio2) "Radio stations" else if (onList) "Your playlists" else "Quick picks" }) {
        val side = minOf(maxWidth.value, 440f)
        val arc = remember(side) { DialLayout.arc(side) }
        val out = DialLayout.visible(n)
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
            // the switch: one set or the other; a sideways swipe on it swaps too
            Row(Modifier.pointerInput(onList, onRadio2) {
                var dx = 0f
                detectHorizontalDragGestures(onDragStart = { dx = 0f }, onDragEnd = { if (kotlin.math.abs(dx) > 40.dp.toPx()) { if (dx < 0) { if (onList && picks.isNotEmpty()) switchTo(false) else toRadio() } else { if (onRadio2) switchTo(picks.isEmpty()) else switchTo(true) } } }) { ch, d -> ch.consume(); dx += d }
            }, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (lists.isNotEmpty()) DialChip("Playlists", onList && !onRadio2) { switchTo(true) }
                if (picks.isNotEmpty()) DialChip("Quick picks", !onList && !onRadio2) { switchTo(false) }
                if (radio != null) DialChip("Radio", onRadio2) { toRadio() }
            }
            Box(contentAlignment = Alignment.TopCenter) {
            Box((if (!LocalPageBack.current) Modifier.dialOpens() else Modifier).padding(top = 8.dp).size(side.dp, arc.height.dp).graphicsLayer {
                alpha = .5f + .5f * swap.value
                rotationZ = (1f - swap.value) * (if (onList) -30f else 30f); val k = .8f + .2f * swap.value; scaleX = k; scaleY = k
            }.pointerInput(onList, onRadio2, n, side) {
                val per = arc.cover * 1.15f * density
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
                    val slop = viewConfiguration.touchSlop
                    var turning = false; var p0 = pos.value; var x0 = down.position.x
                    var lastTop = DialLayout.index(pos.value, n)
                    // recent (time, position) for the fling, in covers a second
                    val hist = ArrayDeque<Pair<Long, Float>>()
                    stopped[0] = spinning
                    scope.launch { pos.stop() }
                    var upAt = down.uptimeMillis
                    while (true) {
                        val ev = awaitPointerEvent(PointerEventPass.Initial)
                        val ch = ev.changes.firstOrNull { it.id == down.id } ?: break
                        upAt = ch.uptimeMillis
                        if (!ch.pressed) break
                        val dx = ch.position.x - down.position.x; val dy = ch.position.y - down.position.y
                        if (!turning) {
                            if (kotlin.math.abs(dx) < slop && kotlin.math.abs(dy) < slop) continue
                            if (kotlin.math.abs(dy) > kotlin.math.abs(dx)) break   // the page's scroll
                            // it goes from where it is now, not from where the finger came down: those first pixels were a jump (3o4)
                            turning = true; p0 = pos.value; x0 = ch.position.x
                        }
                        ch.consume()
                        val to = p0 - (ch.position.x - x0) / per
                        scope.launch { pos.snapTo(to) }
                        hist.addLast(ch.uptimeMillis to to); while (hist.size > 6) hist.removeFirst()
                        val top = DialLayout.index(to, n)
                        // the middle follows the cover at the top as it passes, with a tick
                        if (top != lastTop) { lastTop = top; tick(); setPick(top) }
                    }
                    // (stopped between two covers: it settles on the nearest, and that is the pick)
                    if (!turning) { if (pos.value != kotlin.math.round(pos.value)) { setPick(DialLayout.index(pos.value, n)); scope.launch { pos.animateTo(kotlin.math.round(pos.value), spring) } }; return@awaitEachGesture }
                    // only the moves of the last 100 ms count: dragged, held still, then let go, it settles where it is
                    while (hist.isNotEmpty() && upAt - hist.first().first > 100) hist.removeFirst()
                    scope.launch {
                        // the fling: covers a second over the last moments, where it would coast to, rounded to a cover, never more than five covers on
                        val v = if (hist.size >= 2) (hist.last().second - hist.first().second) / ((hist.last().first - hist.first().first).coerceAtLeast(1) / 1000f) else 0f
                        val coast = (v * .2f).coerceIn(-5f, 5f)
                        // never a whole turn or more in one swipe: with a few playlists it came round to the cover it started on
                        val most = (n - 1).coerceAtLeast(0).toFloat()
                        val target = kotlin.math.round((pos.value + coast).coerceIn(p0 - most, p0 + most))
                        var lt = DialLayout.index(pos.value, n)
                        pos.animateTo(target, androidx.compose.animation.core.spring(dampingRatio = .8f, stiffness = 300f), initialVelocity = v) {
                            val t = DialLayout.index(value, n); if (t != lt) { lt = t; tick(); setPick(t) }
                        }
                        setPick(DialLayout.index(pos.value, n)); firm()
                    }
                }
            }) {
                // where each cover stands is read as it is placed and drawn, not here: read here, every cover was composed again at each step of a turn (4l1)
                val shown by remember(pos, n, out) { androidx.compose.runtime.derivedStateOf { (0 until n).filter { DialLayout.alpha(DialLayout.offset(it, pos.value, n), out) > .02f } } }
                for (k in shown) androidx.compose.runtime.key(k) {
                    val d = arc.cover
                    val on = k == pick && centre == null
                    val shape = RoundedCornerShape((d * .2f).dp)
                    val it = all[k]
                    DialCover(it, Modifier.offset {
                            val a = DialLayout.angle(DialLayout.offset(k, pos.value, n))
                            val x = arc.cx + arc.radius * Math.cos(a).toFloat(); val y = arc.cy + arc.radius * Math.sin(a).toFloat()
                            androidx.compose.ui.unit.IntOffset((x - d / 2).dp.roundToPx(), (y - d / 2).dp.roundToPx())
                        }.lively().size(d.dp)
                        .graphicsLayer { val o = DialLayout.offset(k, pos.value, n); val s = DialLayout.scale(o); alpha = DialLayout.alpha(o, out); scaleX = s; scaleY = s }
                        .border(if (on) 3.dp else 1.dp, if (on) sc.accent else Color.White.copy(alpha = .14f), shape).clip(shape)
                        .clickable { choose(k) }
                        .semantics { contentDescription = (if (onList && !onRadio2) "Playlist " else "") + it.title + ", " + it.sub; selected = on; role = Role.Button },
                        corner = (d * .2f).dp, thumb = true)
                }
                // the chosen one, big in the middle, a rounded square; one tap plays it, two spin (its name is under it, never cut on the cover)
                BigCover(mid, playing, arc.middle, Modifier.align(Alignment.TopCenter).offset(y = arc.middleTop.dp), sign = sign,
                    onSpin = if (n > 1) ({ spin() }) else null, stops = { stopped[0].also { stopped[0] = false } })
            }
            }
            below(cur, n > 1)
        }
    }
}

/**
 * One tap or two on the same cover, never mixed up (4b1). The first tap is answered at once: the cover gives under the finger (lively) and [onFirst] readies
 * the song; [onTap] follows when no second tap came within the phone's own double tap time (longer when someone set that), [onTwice] when one did. A slide that
 * starts on it is neither. With nothing to do for two taps ([onTwice] null) one tap acts at once. Both are named actions for a screen reader.
 */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
internal fun Modifier.coverTaps(tapName: String, twiceName: String, onFirst: () -> Unit, onTap: () -> Unit, onTwice: (() -> Unit)?): Modifier {
    val src = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
    val first by androidx.compose.runtime.rememberUpdatedState(onFirst)
    LaunchedEffect(src) { src.interactions.collect { if (it is androidx.compose.foundation.interaction.PressInteraction.Release) first() } }
    return this.combinedClickable(interactionSource = src, indication = androidx.compose.foundation.LocalIndication.current, role = Role.Button, onClickLabel = tapName,
        onDoubleClick = onTwice, onClick = onTap)
        .semantics { if (onTwice != null) customActions = listOf(androidx.compose.ui.semantics.CustomAccessibilityAction(tapName) { onTap(); true }, androidx.compose.ui.semantics.CustomAccessibilityAction(twiceName) { onTwice(); true }) }
}

/** The big cover under the half circle: one tap plays it, or pauses it; two spin the half circle ([onSpin]). [stops]: this touch stopped a spin, so it is no tap. */
@Composable
internal fun BigCover(item: InfinityItem, playing: Boolean, side: Float, modifier: Modifier, sign: Boolean = true, onSpin: (() -> Unit)? = null, stops: () -> Boolean = { false }) {
    val app = LocalApp.current
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    val round = (side * .15f).dp
    // (Home's picture behind the top hangs on this cover: HomeCover.kt)
    // (no picture, no shadow: its tile is see-through, and the shadow's inside showed in it as a second, crooked square; 24 Dec, 4i5)
    Box(modifier.onPlaced { HomeCoverSpot.placed(it) }.lively(sparks = true).size(side.dp).coverShadow(round, if (item.artKey == null) 0.dp else 16.dp).clip(RoundedCornerShape(round))
        .semantics { contentDescription = (if (playing) "Pause " else "Play ") + item.title }
        .coverTaps(if (playing) "Pause" else "Play", "Spin to a random one",
            onFirst = { if (!playing) scope.launch(kotlinx.coroutines.Dispatchers.Default) { try { item.first()?.let { app.player.warmStart(it) } } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) { /* the tap fetches it as before */ } } },
            onTap = { if (!stops()) item.play() }, onTwice = onSpin?.let { spin -> { app.prefs.spinKnown = true; spin() } }), contentAlignment = Alignment.BottomEnd) {
        DialCover(item, Modifier.fillMaxSize(), round)
        // quiet, in the cover's corner: the picture stays the thing you see
        if (sign) Box(Modifier.padding(8.dp).size(30.dp).clip(androidx.compose.foundation.shape.CircleShape).background(Color(0x8C000000)), contentAlignment = Alignment.Center) {
            GlyphIcon(if (playing) Glyph.PAUSE else Glyph.PLAY, Modifier.size(14.dp), tint = Color.White)
        }
    }
}

/** A cover of the half circle: the song's or playlist's own, or a radio station's picture. */
@Composable
private fun DialCover(item: InfinityItem, modifier: Modifier, corner: androidx.compose.ui.unit.Dp, thumb: Boolean = false) {
    if (item.station != null) StationPictureBox(item.station, modifier, logo = item.artKey.orEmpty(), corner = corner)
    else ArtImage(item.artKey, modifier, thumb = thumb, corner = corner)
}

/** A new account has no playlists and no Quick picks yet: only the big cover, with what is playing (or was last) or a first idea from the library. */
@Composable
internal fun LoneCover(item: InfinityItem, playing: Boolean, below: @Composable () -> Unit) {
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val side = minOf(maxWidth.value, 440f); val arc = DialLayout.arc(side)
        Column(Modifier.fillMaxWidth().padding(top = 8.dp), horizontalAlignment = Alignment.CenterHorizontally) { BigCover(item, playing, arc.middle, Modifier); below() }
    }
}

/** One side of the half circle's switch, as the web's .htri-tabs. */
@Composable
private fun DialChip(word: String, on: Boolean, onClick: () -> Unit) {
    val sc = LocalScheme.current
    val shape = RoundedCornerShape(16.dp)
    Box(Modifier.lively().heightIn(min = 44.dp).clip(shape).then(if (on) Modifier.background(sc.onBg.copy(alpha = .14f), shape) else Modifier)
        .clickable(onClick = onClick).semantics { role = Role.Tab; selected = on; contentDescription = word }.padding(horizontal = 16.dp), contentAlignment = Alignment.Center) {
        KitTxt(word, KitStyle.SMALL, ipod = 15f, weight = FontWeight.SemiBold, color = if (on) sc.onBg else sc.onBgDim)
    }
}
