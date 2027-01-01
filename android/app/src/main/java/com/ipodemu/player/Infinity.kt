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
import androidx.compose.ui.semantics.clearAndSetSemantics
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
    /** The angle between neighbouring covers: 45 degrees, two a side of the top, the outer ones level with the big one's middle. */
    const val STEP = Math.PI / 4
    /** How many places either side of the top a cover is still out (it fades over the last 0.3). */
    const val VISIBLE = 2.6f

    /** Cover [k]'s place from the top when the arc has turned to [pos] (cover pos at the top), in -n/2..n/2: it loops. */
    fun offset(k: Int, pos: Float, n: Int): Float { var o = ((k - pos) % n + n) % n; if (o >= n / 2f) o -= n; return o }
    /** Fuller than a circle: the covers go round the big one's corners. */
    private fun bend(v: Double): Float = (kotlin.math.sign(v) * Math.pow(kotlin.math.abs(v), .55)).toFloat()
    /** Where the middle of a cover [o] places from the top stands; past the second place it drops away under the arc. */
    fun x(a: Arc, o: Float): Float = a.cx + a.rx * bend(kotlin.math.sin(o.coerceIn(-2f, 2f) * STEP).let { if (kotlin.math.abs(it) < 1e-9) 0.0 else it })
    fun y(a: Arc, o: Float): Float = a.cy - a.ry * bend(kotlin.math.cos(o.coerceIn(-2f, 2f) * STEP).let { if (kotlin.math.abs(it) < 1e-9) 0.0 else it }) + far(o) * a.cover * .7f
    private fun far(o: Float) = maxOf(0f, kotlin.math.abs(o) - 2f)
    /** Its size: all the same, smaller only as it turns away past the end. */
    fun scale(o: Float): Float = 1f - minOf(1f, far(o)) * .3f
    /** How far out a cover shows with [n] of them: with few, one that turns past the end comes in at the other, so it has faded by then. */
    fun visible(n: Int): Float = minOf(VISIBLE, if (n % 2 == 1) n / 2f else n / 2f + .3f)
    fun alpha(o: Float, visible: Float): Float = ((visible - kotlin.math.abs(o)) / .3f).coerceIn(0f, 1f)
    /** The cover at the top. */
    fun index(pos: Float, n: Int): Int = if (n == 0) 0 else ((kotlin.math.round(pos).toInt() % n) + n) % n

    /** The half circle in a box [width] dp wide (4v0): the big cover takes half of it, the covers round it .42 of that; [cx], [cy] its middle, [rx], [ry] how far
     *  out the covers' middles go, [height] the box's. The web's orbitDial lay() is the same. */
    data class Arc(val cover: Float, val rx: Float, val ry: Float, val cx: Float, val cy: Float, val middle: Float, val middleTop: Float, val height: Float)
    /** The clear space over the big cover and under it. */
    const val CLEAR = 8f
    fun arc(width: Float): Arc {
        val middle = width * .52f; val cover = middle * .42f; val top = cover + CLEAR + 4f
        return Arc(cover, minOf(width / 2 - cover / 2 - 3f, middle / 2 + cover * .72f), middle / 2 + cover * .5f + CLEAR, width / 2, top + middle / 2, middle, top, top + middle + CLEAR)
    }
}

/** One choice on the [InfinityPair]: a quick pick (a song) or a playlist; [rows] are what is in it (its album's songs, or the playlist's). */
internal data class InfinityItem(val key: String, val artKey: String?, val title: String, val sub: String, val play: () -> Unit, val rows: () -> List<Track>, val open: () -> Unit, val now: Boolean = false,
    /** Shuffle play: the playlist, or for a Quick pick all the picks, in a random order (owner, 8 Dec: "…") */
    val shuffle: () -> Unit = play,
    /** the song a tap on the big cover starts, so its first bytes are fetched on the first tap; null: nothing to fetch (it is in the player already) */
    val first: () -> Track? = { rows().firstOrNull() },
    /** a radio station's name: its drawn picture (or its own, [artKey]) stands in for a cover (4v0) */
    val station: String? = null,
    /** a playlist: the four covers its own page shows (4y6) */
    val four: List<String> = emptyList()) {
    val plays: Boolean get() = now || station != null || first() != null
}

/**
 * Home's half circle (3r4, 22 Dec, mockup E): the covers in an arc over one big cover, five out at a time, the rest waiting off its ends. It holds ONE
 * set, Playlists, Quick picks or Radio; the switch above swaps them (a sideways swipe on it does too). A sideways drag anywhere on it slides the covers round,
 * flings, and settles on a cover with a tick for each one it passes; up and down stay the page's scroll. It never moves on its own. A tap on a cover
 * brings it to the middle; one tap on the big cover plays, two spin it to a random one (4b1). The web's Home has the same (OrbitDial.razor).
 */
@Composable
internal fun InfinityPair(picks: List<InfinityItem>, lists: List<InfinityItem>, stations: List<InfinityItem>,
                 /** the set it holds, which has something in it, and another one asked for */
                 tab: HomeTop.Tab, onTab: (HomeTop.Tab) -> Unit,
                 onChosen: (String?) -> Unit = {},
                 /** in the middle instead of the half circle's pick: a random pick or the song playing */
                 centre: InfinityItem? = null,
                 /** the middle is playing: a tap pauses it (of the half circle's own, the one that is on) */
                 playing: Boolean = false,
                 /** a cover to turn to, chosen elsewhere (a station in the list), and that it was done */
                 turnTo: String? = null, onTurned: () -> Unit = {},
                 /** the person picked one: a tap, a slide, a Spin or a tab switch (not where it starts) */
                 onPick: (InfinityItem) -> Unit = {},
                 /** the name, buttons and songs under it; [spins]: there is more than one cover, so two taps on the big one spin it */
                 below: @Composable (cur: InfinityItem, spins: Boolean) -> Unit) {
    fun setOf(t: HomeTop.Tab) = when (t) { HomeTop.Tab.PLAYLISTS -> lists; HomeTop.Tab.PICKS -> picks; HomeTop.Tab.RADIO -> stations }
    val all = setOf(tab)
    if (all.isEmpty()) return
    val sc = LocalScheme.current
    val view = androidx.compose.ui.platform.LocalView.current
    fun tick() { view.performHapticFeedback(android.view.HapticFeedbackConstants.CLOCK_TICK) }
    fun firm() { view.performHapticFeedback(if (android.os.Build.VERSION.SDK_INT >= 30) android.view.HapticFeedbackConstants.CONFIRM else android.view.HapticFeedbackConstants.VIRTUAL_KEY) }
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    val n = all.size
    val nowAt = all.indexOfFirst { it.now }.coerceAtLeast(0)
    // the pick in each set, by key, so it survives the lists being rebuilt (a new song played, the hour moving on)
    var pickKeyQ by rememberSaveable { mutableStateOf(picks.getOrNull(picks.indexOfFirst { it.now }.coerceAtLeast(0))?.key) }
    var pickKeyL by rememberSaveable { mutableStateOf((lists.firstOrNull { it.now } ?: lists.firstOrNull())?.key) }
    var pickKeyR by rememberSaveable { mutableStateOf(stations.firstOrNull { it.now }?.key) }
    fun keyIn(t: HomeTop.Tab) = when (t) { HomeTop.Tab.PLAYLISTS -> pickKeyL; HomeTop.Tab.PICKS -> pickKeyQ; HomeTop.Tab.RADIO -> pickKeyR }
    val pickKey = keyIn(tab)
    val pick = all.indexOfFirst { it.key == pickKey }.let { if (it < 0) nowAt else it }
    // where the ring has turned to, in covers: cover pos is at the top; unbounded, wrapped by the count so it loops
    val pos = remember(tab, n) { androidx.compose.animation.core.Animatable(pick.toFloat()) }
    // the ring fading round as the set changes
    val swap = remember { androidx.compose.animation.core.Animatable(1f) }
    val cur = all[pick]
    val mid = centre ?: cur
    LaunchedEffect(mid.key, mid.artKey) { onChosen(mid.artKey) }   // (a live station stays the same one while its songs change)
    // one cover has nowhere to turn to (more of them go round without an end): it gives, and springs back
    val give = rememberGive()
    val spring = androidx.compose.animation.core.spring<Float>(dampingRatio = .82f, stiffness = 380f)
    // the newest lists: the ring's touch handler lives across recompositions, and Quick picks are rebuilt when the song changes (same count, other songs)
    val allNow = androidx.compose.runtime.rememberUpdatedState(all)
    val onPickNow = androidx.compose.runtime.rememberUpdatedState(onPick)
    fun setPick(k: Int) { val l = allNow.value; if (k !in l.indices) return; when (tab) { HomeTop.Tab.PLAYLISTS -> pickKeyL = l[k].key; HomeTop.Tab.PICKS -> pickKeyQ = l[k].key; HomeTop.Tab.RADIO -> pickKeyR = l[k].key }; onPickNow.value(l[k]) }
    fun bring(k: Int) = scope.launch {
        val d = DialLayout.offset(k, pos.value, n)
        pos.animateTo(kotlin.math.round(pos.value + d), spring)
    }
    fun choose(k: Int) { setPick(k); tick(); bring(k) }
    if (turnTo != null) LaunchedEffect(turnTo) { val k = all.indexOfFirst { it.key == turnTo }; if (k >= 0) choose(k); onTurned() }
    // which way the new set turns in: the next one from the right
    var from by remember { mutableStateOf(1) }
    fun switchTo(to: HomeTop.Tab, by: Int = to.compareTo(tab)) {
        if (to == tab || setOf(to).isEmpty()) return
        from = if (by < 0) -1 else 1
        firm()
        // the other set turns in from a little to its side; none with animations off
        scope.launch { if (Tweaks.motion) { swap.snapTo(0f); swap.animateTo(1f, androidx.compose.animation.core.tween(600, easing = OutEase)) } else swap.snapTo(1f) }
        onTab(to)
        // the middle follows the new set's pick (as the web's tab switch)
        val l = setOf(to); val key = keyIn(to)
        (l.firstOrNull { it.key == key } ?: l.firstOrNull { it.now } ?: l.firstOrNull())?.let { onPickNow.value(it) }
    }
    // Spin (owner, 8 Dec: "…"): the ring whirls round two to three
    // times, slowing, and lands on a cover chosen at random (never the one it started on), ticking past each one
    var spinning by remember { mutableStateOf(false) }
    // a finger down while it whirls stops it: that touch only stops, it doesn't play what it stopped on
    val stopped = remember { booleanArrayOf(false) }
    fun spin() {
        if (n < 2 || spinning) return
        val start = DialLayout.index(pos.value, n)
        val to = DialLayout.surprise(n, start) { all[it].plays }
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
    BoxWithConstraints(Modifier.fillMaxWidth().semantics { contentDescription = tab.says }) {
        val side = minOf(maxWidth.value, 440f)
        val arc = remember(side) { DialLayout.arc(side) }
        val out = DialLayout.visible(n)
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
            // the switch: one set or another; a sideways swipe on it swaps too, to the left for the next one
            // (on a second line where they do not fit: Radio was squeezed to nothing on a small phone with big letters)
            @OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
            androidx.compose.foundation.layout.FlowRow(Modifier.pointerInput(tab, lists.isEmpty(), picks.isEmpty(), stations.isEmpty()) {
                var dx = 0f
                detectHorizontalDragGestures(onDragStart = { dx = 0f }, onDragEnd = { if (kotlin.math.abs(dx) > 40.dp.toPx()) { val by = if (dx < 0) 1 else -1; switchTo(HomeTop.next(tab, by) { setOf(it).isNotEmpty() }, by) } }) { ch, d -> ch.consume(); dx += d }
            }, horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally)) {
                // (nothing but stations in a new account: a tap on Radio again goes back to what is playing)
                for (t in HomeTop.Tab.entries) if (setOf(t).isNotEmpty()) DialChip(t.word, t == tab) { if (t == tab && lists.isEmpty() && picks.isEmpty()) onTab(HomeTop.Tab.PLAYLISTS) else switchTo(t) }
            }
            Box(contentAlignment = Alignment.TopCenter) {
            Box((if (!LocalPageBack.current) Modifier.dialOpens() else Modifier).padding(top = 8.dp).size(side.dp, arc.height.dp).graphicsLayer {
                alpha = .5f + .5f * swap.value
                rotationZ = (1f - swap.value) * 30f * from; val k = .8f + .2f * swap.value; scaleX = k; scaleY = k
            }.pointerInput(tab, n, side) {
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
                        if (n == 1) { give.pull(ch.position.x - x0); continue }
                        val to = p0 - (ch.position.x - x0) / per
                        scope.launch { pos.snapTo(to) }
                        hist.addLast(ch.uptimeMillis to to); while (hist.size > 6) hist.removeFirst()
                        val top = DialLayout.index(to, n)
                        // the middle follows the cover at the top as it passes, with a tick
                        if (top != lastTop) { lastTop = top; tick(); setPick(top) }
                    }
                    if (n == 1) give.home()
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
                            val o = DialLayout.offset(k, pos.value, n); val x = DialLayout.x(arc, o); val y = DialLayout.y(arc, o)
                            androidx.compose.ui.unit.IntOffset((x - d / 2).dp.roundToPx(), (y - d / 2).dp.roundToPx())
                        }.lively().size(d.dp)
                        .graphicsLayer { val o = DialLayout.offset(k, pos.value, n); val s = DialLayout.scale(o); alpha = DialLayout.alpha(o, out); scaleX = s; scaleY = s; if (n == 1) translationX = give.px }
                        .border(if (on) 3.dp else 1.dp, if (on) sc.accent else Color.White.copy(alpha = .14f), shape).clip(shape)
                        .clickable { choose(k) }
                        .semantics { contentDescription = (when (tab) { HomeTop.Tab.PLAYLISTS -> "Playlist "; HomeTop.Tab.RADIO -> "Station "; else -> "" }) + it.title + ", " + it.sub; selected = on; role = Role.Button },
                        corner = (d * .2f).dp, thumb = true)
                }
                // the chosen one, big in the middle, a rounded square; one tap plays it, two spin (its name is under it, never cut on the cover)
                BigCover(mid, playing && (centre != null || mid.now), arc.middle, Modifier.align(Alignment.TopCenter).offset(y = arc.middleTop.dp),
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
internal fun BigCover(item: InfinityItem, playing: Boolean, side: Float, modifier: Modifier, onSpin: (() -> Unit)? = null, stops: () -> Boolean = { false }) {
    val app = LocalApp.current
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    val round = (side * .15f).dp
    // a station has no pause to come back to: it stops
    val does = if (!playing) "Play" else if (item.station != null) "Stop" else "Pause"
    // (Home's picture behind the top hangs on this cover: HomeCover.kt)
    // (no picture, no shadow: its tile is see-through, and the shadow's inside showed in it as a second, crooked square; 24 Dec, 4i5)
    Box(modifier.onPlaced { HomeCoverSpot.placed(it) }.lively(sparks = true).size(side.dp).coverShadow(round, if (item.artKey == null && item.station == null) 0.dp else 16.dp).clip(RoundedCornerShape(round))
        .semantics { contentDescription = "$does ${item.title}" }
        .coverTaps(does, "Spin to a random one",
            onFirst = { if (!playing) scope.launch(kotlinx.coroutines.Dispatchers.Default) { try { item.first()?.let { app.player.warmStart(it) } } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) { /* the tap fetches it as before */ } } },
            onTap = { if (!stops()) item.play() }, onTwice = onSpin?.let { spin -> { app.prefs.spinKnown = true; spin() } }), contentAlignment = Alignment.BottomEnd) {
        DialCover(item, Modifier.fillMaxSize(), round)
        // in the cover's corner, in the app's colour: the picture stays in sight (4v0; the web's .odial-play-mark is the same)
        val mark = (side * .26f).coerceIn(48f, 64f); val sc = LocalScheme.current
        Box(Modifier.padding((side * .04f).coerceIn(8f, 14f).dp).size(mark.dp).clip(androidx.compose.foundation.shape.CircleShape).background(sc.accent), contentAlignment = Alignment.Center) {
            if (does == "Stop") Box(Modifier.size((mark * .3f).dp).clip(RoundedCornerShape(3.dp)).background(Color(0xFF111111))) else GlyphIcon(if (playing) Glyph.PAUSE else Glyph.PLAY, Modifier.size((mark * .42f).dp), tint = Color(0xFF111111))
        }
    }
}

/** A cover of the half circle: the song's or playlist's own, or a radio station's picture. */
@Composable
internal fun DialCover(item: InfinityItem, modifier: Modifier, corner: androidx.compose.ui.unit.Dp, thumb: Boolean = false) {
    if (item.station != null) StationPictureBox(item.station, modifier, logo = item.artKey.orEmpty(), corner = corner, named = false)
    else ListCover(item.four, item.artKey, modifier, corner, thumb)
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
internal fun DialChip(word: String, on: Boolean, onClick: () -> Unit) {
    val sc = LocalScheme.current
    val shape = RoundedCornerShape(16.dp)
    Box(Modifier.lively().heightIn(min = 44.dp).clip(shape).then(if (on) Modifier.background(sc.onBg.copy(alpha = .14f), shape) else Modifier)
        .clickable(onClick = onClick).semantics { role = Role.Tab; selected = on; contentDescription = word }.padding(horizontal = 16.dp), contentAlignment = Alignment.Center) {
        KitTxt(word, KitStyle.SMALL, ipod = 15f, weight = FontWeight.SemiBold, color = if (on) sc.onBg else sc.onBgDim)
    }
}
