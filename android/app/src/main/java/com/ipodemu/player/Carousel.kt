package com.ipodemu.player

import androidx.compose.foundation.background
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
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
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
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
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import kotlin.math.abs

/** One cover in a [CoverCarousel]: what the front shows for it and what playing it does. */
data class CarouselItem(val key: String, val artKey: String?, val title: String, val sub: String, val play: () -> Unit, val open: (() -> Unit)? = null, val now: Boolean = false)

/**
 * The phone's circle selector (owner, 30 Nov, drawn: covers "in a circle", as the web's ring, docs/plan-home-orbits.md): round covers on a ring
 * round a big centre circle that shows the chosen one. A sideways swipe turns the ring and it settles on the nearest cover (a tick each step,
 * item 33); a tap on a ring cover turns it to the front; only the centre (or Play) plays, so a swipe or a stray tap never plays the wrong song.
 */
@Composable
fun CoverCarousel(items: List<CarouselItem>, label: String) {
    if (items.isEmpty()) return
    val sc = LocalScheme.current
    val haptic = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    val n = items.size
    val step = 360f / n
    // the ring's turn in degrees: the cover at the top (angle 0) is the chosen one
    val turn = remember(n) { androidx.compose.animation.core.Animatable(0f) }
    val chosen by remember(n) { derivedStateOf { (((-turn.value / step).let { kotlin.math.round(it).toInt() } % n) + n) % n } }
    LaunchedEffect(chosen) { haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove) }
    fun settle() = scope.launch { turn.animateTo(kotlin.math.round(turn.value / step) * step, androidx.compose.animation.core.spring(dampingRatio = .8f, stiffness = 300f)) }
    fun bring(i: Int) = scope.launch {
        // the shortest way round to put cover i at the top
        val target = -i * step; var d = (target - turn.value) % 360f
        if (d > 180f) d -= 360f; if (d < -180f) d += 360f
        turn.animateTo(turn.value + d, androidx.compose.animation.core.spring(dampingRatio = .85f, stiffness = 260f))
    }
    val screenW = androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp.dp
    val side = minOf(screenW - 32.dp, 380.dp)
    val coverD = side * .2f
    val radius = side / 2 - coverD / 2
    val centreD = side * .42f   // (a clear gap to the ring: the walk found covers touching it at .48)
    val cur = items[chosen]
    Column(Modifier.fillMaxWidth().semantics { contentDescription = label }, horizontalAlignment = Alignment.CenterHorizontally) {
        Box(
            Modifier.size(side).pointerInput(n) {
                // a sideways drag turns the ring: a whole ring for twice the width
                detectHorizontalDragGestures(onDragEnd = { settle() }, onDragCancel = { settle() }) { ch, dx ->
                    ch.consume(); scope.launch { turn.snapTo(turn.value + dx / (size.width * 2f) * 360f) }
                }
            },
            contentAlignment = Alignment.Center,
        ) {
            items.forEachIndexed { i, item ->
                val a = Math.toRadians((i * step + turn.value - 90f).toDouble())
                val pos = androidx.compose.ui.unit.DpOffset(radius * kotlin.math.cos(a).toFloat(), radius * kotlin.math.sin(a).toFloat())
                val front = i == chosen
                Box(
                    Modifier.offset(pos.x, pos.y).size(coverD).graphicsLayer { val k = if (front) 1.18f else 1f; scaleX = k; scaleY = k }
                        .clip(CircleShape).background(sc.card)
                        .then(if (front) Modifier.border(2.dp, sc.accent, CircleShape) else Modifier)
                        .clickable { bring(i) }
                        .semantics { contentDescription = "${item.title}, bring to the front" },
                ) { ArtImage(item.artKey, Modifier.size(coverD), thumb = true, circle = true) }
            }
            // the centre: the chosen cover big, a tap plays it
            Box(Modifier.size(centreD).clip(CircleShape).background(sc.card).clickable { cur.play() }.semantics { contentDescription = "Play ${cur.title}" }) {
                ArtImage(cur.artKey, Modifier.size(centreD), circle = true)
            }
        }
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                KitTxt(cur.title, KitStyle.BODY, ipod = 14f, weight = FontWeight.Bold, maxLines = 1)
                if (cur.sub.isNotEmpty()) KitTxt(cur.sub, KitStyle.SMALL, ipod = 12f, color = sc.onBgDim, maxLines = 1)
            }
            cur.open?.let { open -> IconAction(Glyph.CHEVRON, "Open ${cur.title}", open, size = 48.dp) }
            Spacer(Modifier.width(8.dp))
            AccentPlay("Play ${cur.title}") { cur.play() }
        }
    }
}

/** Play as the app draws it beside a shelf or under a carousel: the accent rounded square (owner, 30 Nov: the outlined round play was the only
 *  one of its kind; the web's .orbit-play and Home's "Play all" are the same). */
@Composable
fun AccentPlay(label: String, onClick: () -> Unit) {
    val sc = LocalScheme.current
    Box(Modifier.size(48.dp).clip(RoundedCornerShape(14.dp)).background(sc.accent).clickable(onClick = rememberTick()(onClick)).semantics { contentDescription = label },
        contentAlignment = Alignment.Center) { GlyphIcon(Glyph.PLAY, Modifier.size(22.dp), sc.accent.readableInk()) }
}
