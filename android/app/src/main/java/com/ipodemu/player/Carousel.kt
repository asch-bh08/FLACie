package com.ipodemu.player

import androidx.compose.foundation.background
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.snapping.rememberSnapFlingBehavior
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.animation.core.animateFloat
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import kotlin.math.abs

/** One cover in a [CoverCarousel]: what the front shows for it and what playing it does. */
data class CarouselItem(val key: String, val artKey: String?, val title: String, val sub: String, val play: () -> Unit, val open: (() -> Unit)? = null, val now: Boolean = false)

/**
 * The phone's circle selector as the owner drew it (1 Dec): a half circle of round covers on one edge of the screen (Quick picks on the left,
 * the playlists on the right) and, beside it, a big round display of the chosen one with its name and Play. A swipe up or down turns the
 * covers round the arc and it settles on one (a tick each step, item 33); the cover nearest the display is the chosen one; a tap on another
 * cover turns it to the middle. Only Play (or a tap on the display) plays, so a swipe or a stray tap never plays the wrong song.
 * The web's OrbitPair at phone width is the same.
 */
@Composable
fun CoverCarousel(items: List<CarouselItem>, label: String, right: Boolean = false) {
    if (items.isEmpty()) return
    val sc = LocalScheme.current
    val haptic = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    val n = items.size
    val step = 34f   // degrees between covers on the arc
    // the turn in degrees: cover i sits at i * step + turn, 0 is the middle (level with the display). It LOOPS (owner, 2 Dec: "…"): the turn is unbounded and each cover's angle is wrapped onto the arc, so turning past the last cover brings the first round again
    val first = minOf(2, n - 1)
    val turn = remember(n) { androidx.compose.animation.core.Animatable(-first * step) }
    fun wrap(k: Int) = ((k % n) + n) % n
    val chosen by remember(n) { derivedStateOf { wrap(kotlin.math.round(-turn.value / step).toInt()) } }
    LaunchedEffect(chosen) { haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove) }
    fun settle() = scope.launch { turn.animateTo(kotlin.math.round(turn.value / step) * step, androidx.compose.animation.core.spring(dampingRatio = .8f, stiffness = 300f)) }
    // a cover tapped on the arc: turned the short way round to the middle
    fun bring(i: Int) = scope.launch {
        val now = -turn.value / step; var d = (i - now) % n; if (d > n / 2f) d -= n; if (d < -n / 2f) d += n
        turn.animateTo(-(now + d).let { kotlin.math.round(it) } * step, androidx.compose.animation.core.spring(dampingRatio = .8f, stiffness = 300f))
    }
    // life while nobody touches it (owner: "…"): a slow sway of a few degrees
    // stepped 15 times a second, and only while it can be seen with motion on (an infinite transition redrew Home 60 times a second for ever,
    // even under Now Playing: owner, 16 Dec, "heavy cpu")
    val swayNav = LocalPlayerNav.current
    var sway by remember { mutableStateOf(0f) }
    val t0 = remember { System.nanoTime() }
    SeenEffect(Unit) {   // (not at all with the screen off or in another app: it looked twice a second there, 3y8)
        while (true) {
            val resting = !Tweaks.ambient || swayNav?.nowPlaying == true
            if (!resting) sway = 3f * kotlin.math.sin((System.nanoTime() - t0) / 1e9 * Math.PI / 4).toFloat()
            kotlinx.coroutines.delay(if (resting) 400 else 66)
        }
    }
    var held by remember { mutableStateOf(false) }
    // sized from its own room, not the screen (an unfolded Fold laid Home out wider and half the covers fell outside)
    androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxWidth().semantics { contentDescription = label }) {
    val w = maxWidth
    val h = w * .66f
    val radius = w * .30f
    val coverD = w * .15f
    val displayD = w * .52f
    val cur = items[chosen]
    Column(Modifier.fillMaxWidth()) {
        Box(
            Modifier.fillMaxWidth().height(h).pointerInput(n) {
                // a SIDEWAYS swipe turns the arc; up and down are the page's (owner: "…")
                detectHorizontalDragGestures(onDragStart = { held = true }, onDragEnd = { held = false; settle() }, onDragCancel = { held = false; settle() }) { ch, dx ->
                    ch.consume(); scope.launch { turn.snapTo(turn.value + (if (right) -dx else dx) * .35f / density) }
                }
            },
        ) {
            // each cover's angle, wrapped onto -180..180 so the arc loops, read where it is placed and drawn: read here, all of them were composed again
            // 15 times a second for the sway alone (4l1)
            fun angle(i: Int): Float {
                var a = (i * step + turn.value) % (n * step); if (a > n * step / 2) a -= n * step; if (a < -n * step / 2) a += n * step
                return a + if (held || turn.isRunning) 0f else sway
            }
            val shown by remember(turn, n) { derivedStateOf { (0 until n).filter { abs(angle(it)) <= 80f } } }
            for (i in shown) androidx.compose.runtime.key(i) {
                val item = items[i]
                run {
                    val front = i == chosen
                    Box(
                        Modifier.offset {
                            val rad = Math.toRadians(angle(i).toDouble()); val dx = radius * kotlin.math.cos(rad).toFloat()
                            val x = if (right) w - dx - coverD / 2 else dx - coverD / 2
                            val y = h / 2 + radius * kotlin.math.sin(rad).toFloat() - coverD / 2
                            androidx.compose.ui.unit.IntOffset(x.roundToPx(), y.roundToPx())
                        }.lively().size(coverD).graphicsLayer { val k = if (front) 1.15f else 1f; scaleX = k; scaleY = k; alpha = (1f - (abs(angle(i)) - 50f).coerceAtLeast(0f) / 30f).coerceIn(0f, 1f) }
                            .clip(CircleShape).background(sc.card)
                            .then(if (front) Modifier.border(2.dp, sc.accent, CircleShape) else Modifier)
                            .clickable { if (front) item.play() else bring(i) }
                            .semantics { contentDescription = if (front) "Play ${item.title}" else "${item.title}, show it" },
                        contentAlignment = Alignment.Center,
                    ) {
                        ArtImage(item.artKey, Modifier.size(coverD), thumb = true, circle = true)
                        // the picked cover plays from the arc too (owner: "…")
                        if (front) Box(Modifier.size(coverD * .5f).clip(CircleShape).background(androidx.compose.ui.graphics.Color(0x99000000)), contentAlignment = Alignment.Center) {
                            GlyphIcon(Glyph.PLAY, Modifier.size(coverD * .26f), androidx.compose.ui.graphics.Color.White)
                        }
                    }
                }
            }
            // the display beside the half circle: the chosen cover big, its words over its foot, Play
            Box(
                Modifier.align(if (right) Alignment.CenterStart else Alignment.CenterEnd).lively().padding(horizontal = w * .04f).size(displayD).clip(CircleShape).background(sc.card)
                    .clickable { cur.play() }.semantics { contentDescription = "Play ${cur.title}" },
            ) {
                ArtImage(cur.artKey, Modifier.size(displayD), circle = true)
                Box(Modifier.fillMaxSize().background(androidx.compose.ui.graphics.Brush.verticalGradient(0.35f to androidx.compose.ui.graphics.Color.Transparent, 0.75f to androidx.compose.ui.graphics.Color(0xCC000000))))
                Column(Modifier.align(Alignment.BottomCenter).padding(bottom = displayD * .12f, start = displayD * .14f, end = displayD * .14f), horizontalAlignment = Alignment.CenterHorizontally) {
                    KitTxt(cur.title, KitStyle.BODY, ipod = 15f, weight = FontWeight.Bold, maxLines = 1, color = androidx.compose.ui.graphics.Color.White, align = TextAlign.Center)
                    if (cur.sub.isNotEmpty()) KitTxt(cur.sub, KitStyle.SMALL, ipod = 12f, maxLines = 1, color = androidx.compose.ui.graphics.Color(0xCCFFFFFF), align = TextAlign.Center)
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        AccentPlay("Play ${cur.title}") { cur.play() }
                        cur.open?.let { open -> IconAction(Glyph.CHEVRON, "Open ${cur.title}", open, size = 44.dp, tint = androidx.compose.ui.graphics.Color.White) }
                    }
                }
            }
        }
    }
    }
}

/** Play as the app draws it beside a shelf or under a carousel: the accent rounded square (owner, 30 Nov: the outlined round play was the only
 *  one of its kind; the web's .orbit-play and Home's "Play all" are the same). */
@Composable
fun AccentPlay(label: String, onClick: () -> Unit) {
    val sc = LocalScheme.current
    Box(Modifier.lively(sparks = true).size(48.dp).clip(RoundedCornerShape(14.dp)).background(sc.accent).clickable(onClick = rememberTick()(onClick)).semantics { contentDescription = label },
        contentAlignment = Alignment.Center) { GlyphIcon(Glyph.PLAY, Modifier.size(22.dp), sc.accent.readableInk()) }
}
