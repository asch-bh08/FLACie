package com.ipodemu.player

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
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

/** Where each button the DJ helper can point at is on the screen right now (a [helpSpot] name, the same names as the web's data-help). */
object HelpSpots { val rects = mutableStateMapOf<String, Rect>() }

/** Marks a button the DJ helper can light (owner, 18 Dec, 2g5), by the same name the web gives it. */
fun Modifier.helpSpot(key: String): Modifier = composed {
    androidx.compose.runtime.DisposableEffect(key) { onDispose { HelpSpots.rects.remove(key) } }
    onGloballyPositioned { HelpSpots.rects[key] = it.boundsInWindow() }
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
    var btnRect by remember { mutableStateOf<Rect?>(null) }
    var origin by remember { mutableStateOf(Offset.Zero) }
    val where = nav.top to nav.nowPlaying
    var shownAt by remember { mutableStateOf<Any?>(null) }
    // the light goes when the page changes under it (the button it showed was pressed, or Back)
    LaunchedEffect(where) { if (shownAt != null && shownAt != where) { spot = null; target = null; label = null; shownAt = null } }
    LaunchedEffect(spot) {
        val k = spot ?: return@LaunchedEffect
        var r: Rect? = null
        for (i in 0 until 30) { r = HelpSpots.rects[k]; if (r != null) break; delay(100) }
        target = r?.translate(-origin.x, -origin.y)
        delay(450); shownAt = nav.top to nav.nowPlaying
    }

    fun ask() {
        val words = q.trim(); if (words.isEmpty()) return
        scope.launch {
            val a = withContext(Dispatchers.IO) {
                try { GuideAnswer.parse(com.ipodemu.library.FlacieWebClient(app.prefs).guide(words)) } catch (_: Exception) { null }
            } ?: GuideAnswer("I need FLACie Web to answer that: try again when you're online.", null, null, null, null)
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
        if (!nav.nowPlaying || open) Column(Modifier.align(Alignment.BottomEnd).padding(end = 16.dp, bottom = if (barUp) 168.dp else 92.dp), horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(10.dp)) {
            if (open) Column(
                Modifier.widthIn(max = 340.dp).fillMaxWidth(.88f).clip(RoundedCornerShape(18.dp)).background(Color(0xF517171E)).border(1.dp, Kit.glassRim, RoundedCornerShape(18.dp)).padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Box(Modifier.weight(1f).clip(RoundedCornerShape(12.dp)).background(Color(0x66000000)).border(1.dp, Kit.glassRim, RoundedCornerShape(12.dp)).padding(horizontal = 12.dp, vertical = 10.dp)) {
                        if (q.isEmpty()) KitTxt("How do I…", KitStyle.SMALL, ipod = 15f, color = sc.onBgDim)
                        BasicTextField(q, { q = it }, Modifier.fillMaxWidth().semantics { contentDescription = "Ask the DJ how to do something" }, singleLine = true,
                            textStyle = TextStyle(color = sc.onBg, fontSize = 15.sp), cursorBrush = SolidColor(sc.accent),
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
                Modifier.size(52.dp).onGloballyPositioned { btnRect = it.boundsInWindow().translate(-origin.x, -origin.y); DjSpot.top = it.boundsInWindow().top }.clip(RoundedCornerShape(16.dp))
                    .background(if (open) Color(0xFF23232C) else sc.accent.copy(alpha = .22f).compositeOver(Color(0xFF15151C))).border(1.dp, Kit.glassRim, RoundedCornerShape(16.dp))
                    .semantics { contentDescription = if (open) "Close the DJ helper" else "Ask the DJ how" }.lively()
                    .clickable { open = !open; if (!open) { answer = null; doIt = null; spot = null; target = null; label = null } },
                contentAlignment = Alignment.Center,
            ) { GlyphIcon(if (open) Glyph.CLOSE else Glyph.DJ, Modifier.size(24.dp), Color.White) }
        }
    }
}


