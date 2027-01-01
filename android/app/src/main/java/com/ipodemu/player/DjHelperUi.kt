package com.ipodemu.player

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.navigationBars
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
 * The DJ helper (18 Dec, 2g5, 2g8), as the web's: hold Search and ask how; it says one line, goes to the page, the rest dims and a light glides
 * from the box onto the button you need, with a label. "Do it" only for small things. No button of its own floats over the pages (4k8, 25 Dec).
 */
object DjSpot {
    /** Room under the last row of a long page. */
    const val CLEAR_DP = 24

    /** Search was held (4d1), or Settings' Ask pressed: the question box opens. */
    var asked by androidx.compose.runtime.mutableStateOf(false)
}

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
    var boxRect by remember { mutableStateOf<Rect?>(null) }
    // which question is being waited for: an answer that comes after another question, or after the helper was shut, is dropped
    val asked = remember { LatestAsk() }
    // said once, on the first page that has the Search button: how to reach it
    var tip by remember { mutableStateOf(false) }
    // (not under the sign-in page: Home is drawn behind it already, and the tip was said there, where nobody could see it, and never again; 25 Dec)
    val signedIn = app.ui.loginMode.isNotEmpty()
    LaunchedEffect(nav.nowPlaying, signedIn) {
        if (nav.nowPlaying || !signedIn) { tip = false; return@LaunchedEffect }
        if (app.prefs.djHoldTip) return@LaunchedEffect
        delay(1500); app.prefs.djHoldTip = true; tip = true; delay(9000); tip = false
    }
    val field = remember { androidx.compose.ui.focus.FocusRequester() }
    LaunchedEffect(DjSpot.asked) {
        if (!DjSpot.asked) return@LaunchedEffect
        tip = false; if (!open) { q = ""; answer = null; doIt = null }   // a new question each time, never the last one (4k8)
        open = true
        delay(120); try { field.requestFocus() } catch (_: Exception) { }
        DjSpot.asked = false
    }
    fun shut() { asked.drop(); open = false; answer = null; doIt = null; spot = null; target = null; label = null }
    // Back closes what is open, it does not leave the page under it (4d1)
    androidx.activity.compose.BackHandler(open) { shut() }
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
    val dimmed by remember { androidx.compose.runtime.derivedStateOf { k > 0f } }   // (k itself is read only where it is drawn, 4t4)
    val x = remember { Animatable(0f) }; val y = remember { Animatable(0f) }; val w = remember { Animatable(0f) }; val h = remember { Animatable(0f) }
    LaunchedEffect(target) {
        val to = target ?: return@LaunchedEffect
        val from = boxRect
        if (from != null && w.value == 0f) { x.snapTo(from.left); y.snapTo(from.top); w.snapTo(from.width); h.snapTo(from.height) }
        val spec = tween<Float>(600, easing = FastOutSlowInEasing)
        launch { x.animateTo(to.left, spec) }; launch { y.animateTo(to.top, spec) }; launch { w.animateTo(to.width, spec) }; launch { h.animateTo(to.height, spec) }
    }
    val pad = with(LocalDensity.current) { 8.dp.toPx() }
    Box(Modifier.fillMaxSize().onGloballyPositioned { origin = it.positionInWindow() })
    if (dimmed) Canvas(Modifier.fillMaxSize().graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen; alpha = k }) {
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
        target?.let { t -> if (dimmed && label != null) with(density) {
            Box(Modifier.offset { IntOffset(t.left.toInt(), t.top.toInt()) }.size(t.width.toDp(), t.height.toDp()).semantics { contentDescription = "Shown here: $label" })
        } }
        if (dimmed && label != null) {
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
        // a press outside shuts it, but not while it shows something: that button is pressed as it is
        if (open && spot == null) Box(Modifier.fillMaxSize().clickable(remember { androidx.compose.foundation.interaction.MutableInteractionSource() }, null) { shut() })
        // Search held in the rail at the side: the question box opens beside it, not in the far corner (4d1, 23 Dec; the web's data-at)
        val by = if (open && NavRailRule.useRail(maxWidth.value, maxHeight.value)) HelpSpots.rects["search"]?.translate(-origin.x, -origin.y) else null
        // the open box stands on the keyboard: it stayed at its place above the bar, and on every phone the keyboard lay over it (24 Dec, 4d1)
        val rests = if (barUp) 168.dp else 92.dp
        // the button it lights is never under it: the box goes over it, if there is room (25 Dec: a short phone, More beside the heart). By its top: a
        // distance from the foot loses what the system's bars took already, and the box still lay over the button's upper edge
        val bars = androidx.compose.foundation.layout.WindowInsets.navigationBars
        val over = with(density) { target?.let { t -> boxRect?.let { b -> DjBoxPlace.over(t, b, (maxHeight - rests).toPx(), pad, 16.dp.toPx(), bars.getBottom(density).toFloat()) } } }
        val keys = androidx.compose.foundation.layout.WindowInsets.ime
        val place = if (by != null) with(density) {
            val free = maxHeight - keys.getBottom(density).toDp() - 140.dp   // (140: the box and its cross)
            Modifier.align(Alignment.TopStart).padding(start = by.right.coerceAtLeast(0f).toDp() + 8.dp, end = 16.dp, top = by.top.toDp().coerceAtMost(free).coerceAtLeast(0.dp))
        }
            else if (over != null) Modifier.align(Alignment.TopEnd).padding(horizontal = 16.dp).offset { IntOffset(0, over.toInt()) }
            else Modifier.align(Alignment.BottomEnd).padding(horizontal = 16.dp)
                .windowInsetsPadding(keys.add(androidx.compose.foundation.layout.WindowInsets(bottom = 12.dp)).union(androidx.compose.foundation.layout.WindowInsets(bottom = rests)))
        if (open || tip) Column(place, horizontalAlignment = Alignment.End) {
            // (clear of the letters at a list's right side: it lay over W to Z, 25 Dec)
            if (tip && !open) Column(Modifier.lively().padding(end = 40.dp).widthIn(max = 280.dp).clip(RoundedCornerShape(16.dp)).background(Color(0xFFF4F2F6)).clickable { tip = false }.padding(horizontal = 14.dp, vertical = 12.dp)) {
                KitTxt("Ask your DJ", KitStyle.SMALL, ipod = 14f, weight = FontWeight.Bold, color = Color(0xFF17171E))
                KitTxt("Hold Search and ask it how to do anything in FLACie.", KitStyle.SMALL, ipod = 14f, color = Color(0xFF17171E), maxLines = 4)
            }
            if (open) Column(
                Modifier.widthIn(max = 380.dp).fillMaxWidth().onGloballyPositioned { boxRect = it.boundsInWindow().translate(-origin.x, -origin.y) }.clip(RoundedCornerShape(18.dp)).background(Color(0xF517171E)).border(1.dp, Kit.glassRim, RoundedCornerShape(18.dp)).padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    SerifTitle("Your DJ", Modifier.weight(1f).padding(start = 2.dp), size = 24f, maxLines = 1, italicWords = 1)
                    CloseX({ shut() }, label = "Close the DJ helper")
                }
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
        }
    }
}

/** Where the DJ's box goes when the button it lights would lie under it. Pure, unit-tested. */
object DjBoxPlace {
    /** The box's top so that it ends [gap] above [lit] ([pad]: the ring round it); null: it can stay with its foot at [foot], or there is no room above.
     *  [lower]: the system's bar at the foot; where the page took it off already the box stands that much lower, and it lay over the button (25 Dec, 360 x 500 dp). */
    fun over(lit: Rect, box: Rect, foot: Float, pad: Float, gap: Float, lower: Float = 0f): Float? {
        if (lit.right + pad <= box.left || lit.left - pad >= box.right) return null
        if (lit.top - pad >= foot + lower || lit.bottom + pad <= foot - box.height) return null
        return (lit.top - pad - gap - box.height).takeIf { it >= 0f }
    }
}
