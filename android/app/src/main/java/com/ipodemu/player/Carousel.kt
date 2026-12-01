package com.ipodemu.player

import androidx.compose.foundation.background
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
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
    // the turn in degrees: cover i sits at i * step + turn, 0 is the middle (level with the display); the third cover starts in the middle
    val first = minOf(2, n - 1)
    val turn = remember(n) { androidx.compose.animation.core.Animatable(-first * step) }
    val chosen by remember(n) { derivedStateOf { kotlin.math.round(-turn.value / step).toInt().coerceIn(0, n - 1) } }
    LaunchedEffect(chosen) { haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove) }
    fun settleTo(k: Int) = scope.launch { turn.animateTo(-k.coerceIn(0, n - 1) * step, androidx.compose.animation.core.spring(dampingRatio = .8f, stiffness = 300f)) }
    val cfg = androidx.compose.ui.platform.LocalConfiguration.current
    val w = cfg.screenWidthDp.dp
    val h = w * .66f
    val radius = w * .30f
    val coverD = w * .15f
    val displayD = w * .52f
    val cur = items[chosen]
    Column(Modifier.fillMaxWidth().semantics { contentDescription = label }) {
        Box(
            Modifier.fillMaxWidth().height(h).pointerInput(n) {
                // a vertical swipe turns the arc: the covers follow the finger
                detectVerticalDragGestures(onDragEnd = { settleTo(chosen) }, onDragCancel = { settleTo(chosen) }) { ch, dy ->
                    ch.consume(); scope.launch { turn.snapTo((turn.value + dy * .35f / density).coerceIn(-(n - 1) * step - 20f, 20f)) }
                }
            },
        ) {
            items.forEachIndexed { i, item ->
                val a = i * step + turn.value
                if (kotlin.math.abs(a) <= 80f) {
                    val rad = Math.toRadians(a.toDouble())
                    val dx = radius * kotlin.math.cos(rad).toFloat()
                    val x = if (right) w - dx - coverD / 2 else dx - coverD / 2
                    val y = h / 2 + radius * kotlin.math.sin(rad).toFloat() - coverD / 2
                    val front = i == chosen
                    // the covers fade towards the ends of the arc
                    val fade = (1f - (kotlin.math.abs(a) - 50f).coerceAtLeast(0f) / 30f).coerceIn(0f, 1f)
                    Box(
                        Modifier.offset(x, y).size(coverD).graphicsLayer { val k = if (front) 1.15f else 1f; scaleX = k; scaleY = k; alpha = fade }
                            .clip(CircleShape).background(sc.card)
                            .then(if (front) Modifier.border(2.dp, sc.accent, CircleShape) else Modifier)
                            .clickable { settleTo(i) }
                            .semantics { contentDescription = "${item.title}, show it" },
                    ) { ArtImage(item.artKey, Modifier.size(coverD), thumb = true, circle = true) }
                }
            }
            // the display beside the half circle: the chosen cover big, its words over its foot, Play
            Box(
                Modifier.align(if (right) Alignment.CenterStart else Alignment.CenterEnd).padding(horizontal = w * .04f).size(displayD).clip(CircleShape).background(sc.card)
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

/** Play as the app draws it beside a shelf or under a carousel: the accent rounded square (owner, 30 Nov: the outlined round play was the only
 *  one of its kind; the web's .orbit-play and Home's "Play all" are the same). */
@Composable
fun AccentPlay(label: String, onClick: () -> Unit) {
    val sc = LocalScheme.current
    Box(Modifier.size(48.dp).clip(RoundedCornerShape(14.dp)).background(sc.accent).clickable(onClick = rememberTick()(onClick)).semantics { contentDescription = label },
        contentAlignment = Alignment.Center) { GlyphIcon(Glyph.PLAY, Modifier.size(22.dp), sc.accent.readableInk()) }
}
