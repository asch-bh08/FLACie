package com.ipodemu.player

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.add
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** Which question the helper still wants an answer to: only the newest one, and none once it has been shut. Pure, unit-tested. */
class LatestAsk {
    private var n = 0
    fun ask(): Int = ++n
    fun drop() { n++ }
    fun wanted(mine: Int): Boolean = mine == n
}

/** Where each button the DJ helper can point at is on the screen right now (a [helpSpot] name, the same names as the web's data-help). */
object HelpSpots {
    val rects = mutableStateMapOf<String, Rect>()
    /** The button the light is on, and how often it was pressed: a press puts the light and the question box away, they lay over the menu it opened (23 Dec, 3z5). */
    var lit: String? = null
    var presses by androidx.compose.runtime.mutableIntStateOf(0)
}

/** Marks a button the DJ helper can light (owner, 18 Dec, 2g5), by the same name the web gives it. */
fun Modifier.helpSpot(key: String): Modifier = composed {
    androidx.compose.runtime.DisposableEffect(key) { onDispose { HelpSpots.rects.remove(key) } }
    onGloballyPositioned { HelpSpots.rects[key] = it.boundsInWindow() }
        .pointerInput(key) { awaitEachGesture {
            awaitFirstDown(requireUnconsumed = false, pass = androidx.compose.ui.input.pointer.PointerEventPass.Initial)
            if (waitForUpOrCancellation(androidx.compose.ui.input.pointer.PointerEventPass.Initial) != null && HelpSpots.lit == key) HelpSpots.presses++
        } }
}

/** One answer of the DJ helper, as the server's /api/dj/guide gives it (FLACie.Core DjGuide: one list for the web and the phone). */
data class GuideAnswer(val line: String, val page: String?, val spot: String?, val label: String?, val act: String?) {
    companion object {
        fun parse(o: org.json.JSONObject) = GuideAnswer(o.optString("line"), o.optString("page").ifEmpty { null }.takeIf { !o.isNull("page") },
            o.optString("spot").ifEmpty { null }.takeIf { !o.isNull("spot") }, o.optString("label").ifEmpty { null }.takeIf { !o.isNull("label") },
            o.optString("act").ifEmpty { null }.takeIf { !o.isNull("act") })
    }
}

/** Goes to the page an answer names, as the tabs and Library would (pure enough to read: one line a page). */
/** [playing]: Now Playing only opens with a song in it (with nothing playing its label shows where you are instead). */
fun PlayerNav.goToHelp(page: String?, playing: Boolean = true, carOpen: () -> Unit) {
    when (page) {
        null -> {}
        "nowplaying" -> if (playing) nowPlaying = true
        "home" -> selectTab(Tab.HOME)
        "search" -> selectTab(Tab.SEARCH)
        "library" -> selectTab(Tab.LIBRARY)
        "playlists" -> { selectTab(Tab.LIBRARY); push(Screen.Lib(LibKind.PLAYLISTS)) }
        "devices" -> selectTab(Tab.DEVICES)
        "settings" -> selectTab(Tab.SETTINGS)
        "favorites" -> { selectTab(Tab.LIBRARY); push(Screen.Detail(DetailKind.FAVORITES)) }
        "together" -> { selectTab(Tab.LIBRARY); push(Screen.Together()) }
        "radio" -> { nowPlaying = false; push(Screen.Radio) }
        "jam" -> { nowPlaying = false; push(Screen.Jam) }
        "import" -> { nowPlaying = false; push(Screen.Import) }
        "headphones" -> { nowPlaying = false; push(Screen.Headphones) }
        "car" -> { nowPlaying = false; carOpen() }
    }
}

/**
 * The DJ helper (owner, 18 Dec, 2g5: "…"; 2g8: "…"), as the web's: the DJ's headset in a rounded square above the bar; ask how, it says one
 * line, goes to the page, the rest dims and a light glides from the button onto the one you need, with a label. "Do it" only for small things.
 */
/** Where the floating DJ button's top edge is on the screen (window pixels), so a page's own edge furniture (Library's letter rail) can stop
 *  above it: the button sits higher over the mini bar on a wide screen, and a fixed gap let X, Y and Z run under it (fit check, 21 Dec). */
object DjSpot {
    var top by androidx.compose.runtime.mutableFloatStateOf(Float.NaN)
    /** Room left at the end of a long page so its last rows scroll clear of the DJ helper button (3n2: it covered Settings' "Fetch ahead" switch
     *  and the Devices words): the button's 52 dp and its gap. */
    const val CLEAR_DP = 76

    /** Search was held (4d1): the question box opens, also while the button is hidden or off. */
    var asked by androidx.compose.runtime.mutableStateOf(false)

    /** Buttons of the page the DJ button never lies on (window pixels): on a 320 wide phone with big text it stood on Home's Shuffle (4b1, 23 Dec). */
    val keepClear = androidx.compose.runtime.mutableStateMapOf<String, Rect>()
    /** How far up the button goes from where it rests ([rest]) so it lies on none of [others]: just over the highest one under it, else 0. */
    fun lift(rest: Rect?, others: Collection<Rect>, gap: Float): Float {
        rest ?: return 0f
        val top = others.filter { it.width > 0f && it.height > 0f && it.overlaps(rest) }.minOfOrNull { it.top } ?: return 0f
        return rest.bottom - top + gap
    }

    /** The round Play buttons of a page's rows (window pixels), which scroll past the DJ button's place (4j1). */
    val playButtons = androidx.compose.runtime.mutableStateMapOf<Any, Rect>()
    /**
     * How far sideways the button stands from where it rests ([rest]) to let [others] scroll past (4j1, 24 Dec): the nearer one is, the further, and all the way
     * out of its column before the two are level. It follows from the places alone, so they lie clear of each other at every scroll place, both ways; going up
     * over it and dropping back afterwards crossed it. Minus is to the left. [left]: the button rests at the left, so it goes right.
     */
    fun aside(rest: Rect?, others: Collection<Rect>, gap: Float, left: Boolean): Float {
        rest ?: return 0f
        var most = 0f
        for (o in others) {
            if (o.width <= 0f || o.height <= 0f || o.right + gap <= rest.left || o.left - gap >= rest.right) continue
            val apart = maxOf(o.top - rest.bottom, rest.top - o.bottom)
            val near = ((gap + rest.height - apart) / rest.height).coerceIn(0f, 1f)
            most = maxOf(most, near * near * (3 - 2 * near) * if (left) o.right + gap - rest.left else rest.right - o.left + gap)
        }
        return if (left) most else -most
    }

    // ---- quiet, moved or hidden (3s6, 22 Dec, mockup B; the web's flacie.djBtn) ----
    /** Changes when a choice about the button does, so what draws it reads it again. */
    private var rev by androidx.compose.runtime.mutableIntStateOf(0)
    /** When a page last scrolled (uptime ms): the button goes quiet at once. */
    var scrolledAt by androidx.compose.runtime.mutableLongStateOf(0L)
    val watch = object : androidx.compose.ui.input.nestedscroll.NestedScrollConnection {
        override fun onPreScroll(available: Offset, source: androidx.compose.ui.input.nestedscroll.NestedScrollSource): Offset {
            val now = android.os.SystemClock.uptimeMillis(); if (now - scrolledAt > 200) scrolledAt = now   // (not on every frame of a fling)
            return Offset.Zero
        }
    }
    fun visible(off: Boolean, until: Long, now: Long) = !off && until <= now
    fun shown(p: com.ipodemu.Prefs): Boolean { rev; return visible(p.djOff, p.djHiddenUntil, System.currentTimeMillis()) }
    fun left(p: com.ipodemu.Prefs): Boolean { rev; return p.djLeft }
    fun turn(p: com.ipodemu.Prefs, on: Boolean) { p.djOff = !on; if (on) p.djHiddenUntil = 0L; rev++ }
    fun hideToday(p: com.ipodemu.Prefs) { p.djHiddenUntil = tomorrow(System.currentTimeMillis()); rev++ }
    fun otherSide(p: com.ipodemu.Prefs) { p.djLeft = !p.djLeft; rev++ }
    /** The next midnight here. */
    fun tomorrow(now: Long): Long = java.util.Calendar.getInstance().apply {
        timeInMillis = now; add(java.util.Calendar.DAY_OF_YEAR, 1)
        for (f in listOf(java.util.Calendar.HOUR_OF_DAY, java.util.Calendar.MINUTE, java.util.Calendar.SECOND, java.util.Calendar.MILLISECOND)) set(f, 0)
    }.timeInMillis
}

/** On every round Play that can scroll to the edge the floating DJ button rests at: the button makes way for it (4j1). Only one kind told its place at first, and the DJ button lay on the others. */
@Composable
internal fun Modifier.djMakesWay(): Modifier {
    val me = remember { Any() }
    androidx.compose.runtime.DisposableEffect(me) { onDispose { DjSpot.playButtons.remove(me) } }
    return onGloballyPositioned { DjSpot.playButtons[me] = it.boundsInWindow() }
}

/** One of the button's options. */
@Composable
private fun DjOption(word: String, onClick: () -> Unit) {
    Box(Modifier.fillMaxWidth().heightIn(min = 52.dp).clip(RoundedCornerShape(16.dp)).clickable(onClick = onClick).semantics { role = androidx.compose.ui.semantics.Role.Button }.padding(horizontal = 10.dp), contentAlignment = Alignment.CenterStart) {
        KitTxt(word, KitStyle.BODY, ipod = 15f, weight = FontWeight.Medium, color = LocalScheme.current.onBg, maxLines = 2)
    }
}

@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
fun DjHelperLayer(nav: PlayerNav, barUp: Boolean) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    val scope = rememberCoroutineScope()
    var open by remember { mutableStateOf(false) }
    var q by remember { mutableStateOf("") }
    var answer by remember { mutableStateOf<GuideAnswer?>(null) }
    var doIt by remember { mutableStateOf<String?>(null) }
    var spot by remember { mutableStateOf<String?>(null) }
    var label by remember { mutableStateOf<String?>(null) }
    var target by remember { mutableStateOf<Rect?>(null) }
    var btnRect by remember { mutableStateOf<Rect?>(null) }
    var menu by remember { mutableStateOf(false) }
    var bySearch by remember { mutableStateOf(false) }   // opened by holding Search, not by its own button
    LaunchedEffect(open) { if (!open) bySearch = false }
    // which question is being waited for: an answer that comes after another question, or after the helper was shut, is dropped
    val asked = remember { LatestAsk() }
    val shown = DjSpot.shown(app.prefs); val left = DjSpot.left(app.prefs)
    var tip by remember { mutableStateOf(false) }
    LaunchedEffect(shown) { if (!shown) DjSpot.top = Float.NaN else if (!app.prefs.djTipSeen) { app.prefs.djTipSeen = true; tip = true; delay(7000); tip = false } }
    // awake when touched, quiet 2.5 s after that and at once when the page scrolls
    var touched by remember { androidx.compose.runtime.mutableIntStateOf(0) }
    var quiet by remember { mutableStateOf(false) }
    LaunchedEffect(touched, open, menu) { quiet = false; if (!open && !menu) { delay(2500); quiet = true } }
    LaunchedEffect(DjSpot.scrolledAt) { if (DjSpot.scrolledAt > 0L && !open && !menu) quiet = true }
    // where the button rests, and how far it goes up to stay off a button of the page (read through derivedStateOf: a scroll moves those on every frame)
    var rest by remember { mutableStateOf<Rect?>(null) }
    val gap = with(LocalDensity.current) { 8.dp.toPx() }
    val liftTo by remember(gap) { androidx.compose.runtime.derivedStateOf { DjSpot.lift(rest, DjSpot.keepClear.values, gap) } }
    val aside = remember(gap, left) { androidx.compose.runtime.derivedStateOf { DjSpot.aside(rest, DjSpot.playButtons.values, gap, left) } }
    val moved = remember { IntArray(1) }   // what the last layout really shifted it by
    val lift = animateFloatAsState(liftTo, if (Tweaks.motion) tween(220, easing = OutEase) else androidx.compose.animation.core.snap(), label = "djLift")
    val awake by animateFloatAsState(if (quiet) 0f else 1f, if (Tweaks.motion) tween(320, easing = OutEase) else androidx.compose.animation.core.snap(), label = "dj")
    val field = remember { androidx.compose.ui.focus.FocusRequester() }
    LaunchedEffect(DjSpot.asked) {
        if (!DjSpot.asked) return@LaunchedEffect
        menu = false; tip = false; open = true; bySearch = true
        delay(120); try { field.requestFocus() } catch (_: Exception) { }
        DjSpot.asked = false
    }
    // Back closes what is open, it does not leave the page under it (4d1)
    androidx.activity.compose.BackHandler(open || menu) { menu = false; if (open) { open = false; answer = null; doIt = null; spot = null; target = null; label = null } }
    var origin by remember { mutableStateOf(Offset.Zero) }
    val where = nav.top to nav.nowPlaying
    var shownAt by remember { mutableStateOf<Any?>(null) }
    // the light goes when the page changes under it (the button it showed was pressed, or Back)
    LaunchedEffect(where) { if (shownAt != null && shownAt != where) { spot = null; target = null; label = null; shownAt = null } }
    LaunchedEffect(HelpSpots.presses) { if (HelpSpots.lit != null) { open = false; answer = null; doIt = null; spot = null; target = null; label = null; shownAt = null } }
    LaunchedEffect(spot) {
        HelpSpots.lit = spot
        val k = spot ?: return@LaunchedEffect
        var r: Rect? = null
        for (i in 0 until 30) { r = HelpSpots.rects[k]; if (r != null) break; delay(100) }
        target = r?.translate(-origin.x, -origin.y)
        delay(450); shownAt = nav.top to nav.nowPlaying
    }

    fun ask() {
        val words = q.trim(); if (words.isEmpty()) return
        val mine = asked.ask()
        // FLACie Web can take a while on a weak line: something shows at once
        answer = GuideAnswer("Looking…", null, null, null, null); doIt = null
        scope.launch {
            val a = withContext(Dispatchers.IO) {
                try { GuideAnswer.parse(com.ipodemu.library.FlacieWebClient(app.prefs).guide(words)) } catch (_: Exception) { null }
            } ?: GuideAnswer("I need FLACie Web to answer that: try again when you're online.", null, null, null, null)
            if (!asked.wanted(mine)) return@launch
            answer = a; doIt = a.act?.takeIf { it != "open" }
            nav.goToHelp(a.page, playing = app.player.hasQueue) { app.ui.carOpen = true }
            label = a.label; target = null; shownAt = null; spot = a.spot
        }
    }

    // the dimmed page and the light (it lets every touch through: the lit button is pressed as it is)
    val k by animateFloatAsState(if (spot != null) 1f else 0f, tween(400), label = "dim")
    val x = remember { Animatable(0f) }; val y = remember { Animatable(0f) }; val w = remember { Animatable(0f) }; val h = remember { Animatable(0f) }
    LaunchedEffect(target) {
        val to = target ?: return@LaunchedEffect
        val from = btnRect
        if (from != null && w.value == 0f) { x.snapTo(from.left); y.snapTo(from.top); w.snapTo(from.width); h.snapTo(from.height) }
        val spec = tween<Float>(600, easing = FastOutSlowInEasing)
        launch { x.animateTo(to.left, spec) }; launch { y.animateTo(to.top, spec) }; launch { w.animateTo(to.width, spec) }; launch { h.animateTo(to.height, spec) }
    }
    val pad = with(LocalDensity.current) { 8.dp.toPx() }
    Box(Modifier.fillMaxSize().onGloballyPositioned { origin = it.positionInWindow() })
    if (k > 0f) Canvas(Modifier.fillMaxSize().graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen; alpha = k }) {
        drawRect(Color(0xA0000000))
        if (target != null) {
            val tl = Offset(x.value - pad, y.value - pad); val sz = Size(w.value + pad * 2, h.value + pad * 2)
            drawRoundRect(Color.Black, tl, sz, CornerRadius(16.dp.toPx()), blendMode = BlendMode.Clear)
            drawRoundRect(sc.accent, tl, sz, CornerRadius(16.dp.toPx()), style = Stroke(3.dp.toPx()))
        }
    }
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val density = LocalDensity.current
        // the label: under the lit button, or over it near the bottom; in the middle when the button isn't on this screen
        // where the light is, for TalkBack (and the emulator test): "Shown here: New playlist", over the lit button; it takes no touches
        target?.let { t -> if (k > 0f && label != null) with(density) {
            Box(Modifier.offset { IntOffset(t.left.toInt(), t.top.toInt()) }.size(t.width.toDp(), t.height.toDp()).semantics { contentDescription = "Shown here: $label" })
        } }
        if (k > 0f && label != null) {
            val t = target
            val m = Modifier.graphicsLayer { alpha = k }.widthIn(max = 260.dp).clip(RoundedCornerShape(12.dp)).background(sc.accent).padding(horizontal = 12.dp, vertical = 8.dp)
            if (t == null) Box(Modifier.align(Alignment.Center)) { KitTxt(label!!, KitStyle.SMALL, ipod = 15f, weight = FontWeight.Bold, color = Color.White, modifier = m, maxLines = 3) }
            else {
                val maxH = with(density) { maxHeight.toPx() }
                val below = y.value + h.value + pad + with(density) { 56.dp.toPx() } < maxH
                val ly = if (below) y.value + h.value + pad + with(density) { 10.dp.toPx() } else y.value - pad - with(density) { 50.dp.toPx() }
                val lx = x.value.coerceIn(with(density) { 12.dp.toPx() }, (with(density) { maxWidth.toPx() } - with(density) { 272.dp.toPx() }).coerceAtLeast(0f))
                Box(Modifier.offset { IntOffset(lx.toInt(), ly.toInt()) }) { KitTxt(label!!, KitStyle.SMALL, ipod = 15f, weight = FontWeight.Bold, color = Color.White, modifier = m, maxLines = 3) }
            }
        }
        if (menu) Box(Modifier.fillMaxSize().clickable(remember { androidx.compose.foundation.interaction.MutableInteractionSource() }, null) { menu = false })
        // Search held in the rail at the side: the question box opens beside it, not in the far corner (4d1, 23 Dec; the web's data-at)
        val by = if (open && bySearch && NavRailRule.useRail(maxWidth.value, maxHeight.value)) HelpSpots.rects["search"]?.translate(-origin.x, -origin.y) else null
        // the open box stands on the keyboard: it stayed at its place above the bar, and on every phone the keyboard lay over it (24 Dec, 4d1)
        val rests = if (barUp) 168.dp else 92.dp
        val keys = androidx.compose.foundation.layout.WindowInsets.ime
        val place = if (by != null) with(density) {
            val free = maxHeight - keys.getBottom(density).toDp() - 140.dp   // (140: the box and its cross)
            Modifier.align(Alignment.TopStart).padding(start = by.right.coerceAtLeast(0f).toDp() + 8.dp, end = 16.dp, top = by.top.toDp().coerceAtMost(free).coerceAtLeast(0.dp))
        }
            else Modifier.align(if (left) Alignment.BottomStart else Alignment.BottomEnd).padding(horizontal = 16.dp)
                .then(if (open) Modifier.windowInsetsPadding(keys.add(androidx.compose.foundation.layout.WindowInsets(bottom = 12.dp)).union(androidx.compose.foundation.layout.WindowInsets(bottom = rests))) else Modifier.padding(bottom = rests))
                .offset { moved[0] = if (open || menu) 0 else aside.value.toInt(); IntOffset(moved[0], if (open && keys.getBottom(this) > 0) 0 else -lift.value.toInt()) }
        if ((shown && !nav.nowPlaying) || open) Column(place, horizontalAlignment = if (left) Alignment.Start else Alignment.End, verticalArrangement = Arrangement.spacedBy(10.dp)) {
            if (tip && !open && !menu) Column(Modifier.widthIn(max = 250.dp).clip(RoundedCornerShape(16.dp)).background(Color(0xFFF4F2F6)).padding(horizontal = 14.dp, vertical = 12.dp)) {
                KitTxt("This is your DJ", KitStyle.SMALL, ipod = 14f, weight = FontWeight.Bold, color = Color(0xFF17171E))
                KitTxt("Ask it how to do anything in FLACie. Hold it to move or hide it. Holding Search opens it too.", KitStyle.SMALL, ipod = 14f, color = Color(0xFF17171E), maxLines = 5)
            }
            if (menu) Column(Modifier.widthIn(max = 280.dp).fillMaxWidth(.8f).clip(RoundedCornerShape(18.dp)).background(Color(0xF517171E)).border(1.dp, Kit.glassRim, RoundedCornerShape(18.dp)).padding(14.dp)) {
                SerifTitle("Your DJ", Modifier.padding(start = 10.dp, bottom = 6.dp), size = 24f, maxLines = 1, italicWords = 1)
                DjOption("Hide it for now") { menu = false; DjSpot.hideToday(app.prefs); app.ui.say("DJ hidden until tomorrow. Hold Search to ask it", "Undo") { DjSpot.turn(app.prefs, true) } }
                DjOption("Move it to the other side") { menu = false; DjSpot.otherSide(app.prefs) }
                DjOption("What can it do?") { asked.drop(); menu = false; open = true; answer = GuideAnswer("It finds any page or button, changes small settings, and talks between songs.", null, null, null, null) }
                DjOption("Turn it off") { menu = false; DjSpot.turn(app.prefs, false); app.ui.say("DJ button off. Hold Search to ask it, or turn it on in Settings", "Undo") { DjSpot.turn(app.prefs, true) } }
            }
            if (open) Column(
                Modifier.widthIn(max = 340.dp).fillMaxWidth(.88f).clip(RoundedCornerShape(18.dp)).background(Color(0xF517171E)).border(1.dp, Kit.glassRim, RoundedCornerShape(18.dp)).padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Box(Modifier.weight(1f).clip(RoundedCornerShape(12.dp)).background(Color(0x66000000)).border(1.dp, Kit.glassRim, RoundedCornerShape(12.dp)).padding(horizontal = 12.dp, vertical = 10.dp)) {
                        if (q.isEmpty()) KitTxt("How do I…", KitStyle.SMALL, ipod = 15f, color = sc.onBgDim)
                        BasicTextField(q, { q = it }, Modifier.fillMaxWidth().focusRequester(field).semantics { contentDescription = "Ask the DJ how to do something" }, singleLine = true,
                            textStyle = TextStyle(fontFamily = DesignFonts.sans, color = sc.onBg, fontSize = 15.sp), cursorBrush = SolidColor(sc.accent),
                            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search), keyboardActions = KeyboardActions(onSearch = { ask() }))
                    }
                    SmallButton("Show me", { ask() })
                }
                answer?.let { a -> KitTxt(a.line, KitStyle.SMALL, ipod = 15f, color = sc.onBg, maxLines = 6) }
                doIt?.let { act ->
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                        SmallButton("Do it", {
                            doIt = null
                            if (act.startsWith("sleep ")) { act.removePrefix("sleep ").toIntOrNull()?.let { app.player.setSleepTimer(it); answer = answer?.copy(line = "Done: the music stops in $it minutes.") } }
                            else if (act == "listen") { open = false; spot = null; app.ui.recogniseOpen = true }
                        })
                    }
                }
            }
            Box(
                Modifier.size(48.dp).onGloballyPositioned { btnRect = it.boundsInWindow().translate(-origin.x, -origin.y); DjSpot.top = if (left) Float.NaN else it.boundsInWindow().top; rest = it.boundsInWindow().translate(-moved[0].toFloat(), lift.value.toInt().toFloat()) }
                    // (its touch area stays 48 dp while it is drawn small)
                    .pointerInput(Unit) { awaitEachGesture { awaitFirstDown(requireUnconsumed = false, pass = androidx.compose.ui.input.pointer.PointerEventPass.Initial); touched++; tip = false } }
                    .combinedClickable(remember { androidx.compose.foundation.interaction.MutableInteractionSource() }, null, onLongClickLabel = "Move or hide the DJ", onLongClick = { asked.drop(); open = false; menu = true }) {
                        if (menu) menu = false
                        else { open = !open; if (!open) { asked.drop(); answer = null; doIt = null; spot = null; target = null; label = null } }
                    }
                    .semantics { contentDescription = if (open || menu) "Close the DJ helper" else "Ask the DJ how" }
                    .graphicsLayer { val s = .72f + .28f * awake; scaleX = s; scaleY = s; alpha = .38f + .62f * awake }.clip(RoundedCornerShape(16.dp))
                    .background(if (open || menu) Color(0xFF23232C) else sc.accent.copy(alpha = .22f).compositeOver(Color(0xFF15151C))).border(1.dp, Kit.glassRim, RoundedCornerShape(16.dp)),
                contentAlignment = Alignment.Center,
            ) { GlyphIcon(if (open || menu) Glyph.CLOSE else Glyph.DJ, Modifier.size(22.dp), Color.White) }
        }
    }
}


