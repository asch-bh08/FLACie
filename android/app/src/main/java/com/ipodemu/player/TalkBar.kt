package com.ipodemu.player

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.layoutId
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.constrainWidth
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay

/*
 * The talk bar (4w8), as the web's: docs/mockups/bar-words/k.html. While the mic is talked to, and while the DJ answers, the quality label under the artist
 * opens into the words and closes back into the label. The title, the like button and the cover stay where they are: only the artist's name makes way
 * for the words (4z3, 30 Dec).
 */

private val TalkEase = CubicBezierEasing(.2f, .85f, .2f, 1f)
private const val TALK_MS = 460
private val TalkHigh = 46.dp

/** 0 while nobody talks, 1 with the box open. */
@Composable
private fun talkOpen(): State<Float> = animateFloatAsState(if (DjStatus.now.talkWho.isEmpty()) 0f else 1f, tween(if (Tweaks.motion) TALK_MS else 0, easing = TalkEase), label = "talk")

/** The artist and then the quality label: the box lies over the label, its foot on the label's, and nothing changes size or place for it. */
@Composable
internal fun TalkSlot(accent: Color, artist: @Composable () -> Unit, label: @Composable () -> Unit) {
    val talk = DjStatus.now
    DisposableEffect(Unit) { talk.places++; onDispose { talk.places-- } }
    LaunchedEffect(talk.reply) {
        if (talk.reply.isNotEmpty()) { delay(talk.replyUntil - android.os.SystemClock.elapsedRealtime()); talk.replyDone() }
    }
    val open = talkOpen()
    val there by remember { androidx.compose.runtime.derivedStateOf { open.value > 0f } }
    // the words stay while the box closes
    var who by remember { mutableStateOf("you") }
    var words by remember { mutableStateOf("") }
    if (talk.talkWho.isNotEmpty()) { who = talk.talkWho; words = talk.talkText }
    Layout({
        Column(Modifier.layoutId("artist")) { artist() }
        Column(Modifier.layoutId("label"), verticalArrangement = Arrangement.spacedBy(8.dp)) { label() }
        if (there) TalkBox(who, words, accent, open, Modifier.layoutId("box"))
    }) { ms, c ->
        val loose = c.copy(minHeight = 0)
        val a = ms.first { it.layoutId == "artist" }.measure(loose)
        val l = ms.first { it.layoutId == "label" }.measure(loose)
        val gap = 8.dp.roundToPx()
        val tall = a.height + if (l.height > 0) gap + l.height else 0
        // the box lies over the label and the foot of the artist's line, whose name is gone meanwhile, as on the web
        val t = open.value
        val small = 104.dp.roundToPx(); val low = 24.dp.roundToPx()
        val w = (small + (c.maxWidth - small) * t).toInt().coerceIn(0, c.maxWidth)
        val h = (low + (TalkHigh.roundToPx() - low) * t).toInt()
        val box = ms.firstOrNull { it.layoutId == "box" }?.measure(Constraints.fixed(w, h))
        val wide = c.constrainWidth(maxOf(a.width, l.width))
        layout(wide, tall) { a.placeWithLayer(0, 0) { alpha = 1f - open.value }; l.place(0, a.height + gap); box?.place(0, tall - h) }
    }
}

@Composable
private fun TalkBox(who: String, words: String, accent: Color, open: State<Float>, modifier: Modifier) {
    val ink = Color(0xFF17100A)
    val dj by animateFloatAsState(if (who == "dj") 1f else 0f, tween(if (Tweaks.motion) TALK_MS else 0, easing = TalkEase), label = "talk-who")
    Row(
        modifier.graphicsLayer { alpha = (open.value * 2.3f).coerceAtMost(1f) }.clip(RoundedCornerShape(12.dp)).background(accent)
            .semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite; contentDescription = (if (who == "dj") "DJ: " else "You: ") + words },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(TalkHigh), contentAlignment = Alignment.Center) {
            GlyphIcon(Glyph.MIC, Modifier.size(24.dp).graphicsLayer { alpha = 1f - dj; scaleX = 1f - .6f * dj; scaleY = scaleX; rotationZ = 40f * dj }, ink)
            GlyphIcon(Glyph.DJ, Modifier.size(24.dp).graphicsLayer { alpha = dj; scaleX = .4f + .6f * dj; scaleY = scaleX; rotationZ = -40f * (1f - dj) }, ink)
        }
        Column(Modifier.weight(1f).padding(end = 16.dp)) {
            // (the box keeps its height, so nothing under it moves: with very big text it holds the words alone, and the icon says whose they are)
            if (androidx.compose.ui.platform.LocalDensity.current.fontScale <= 1.35f) KitTxt(if (who == "dj") "DJ" else "You", KitStyle.SMALL, ipod = 13f, color = ink.copy(alpha = .75f), maxLines = 1)
            key(who, if (who == "dj") words else "") { TalkLine(who, words, ink) }   // (each thing the DJ says starts from its first word)
        }
    }
}

/** One line that glides along as it grows, so nothing of it is cut: yours as they are heard, the DJ's one word after another. */
@Composable
private fun TalkLine(who: String, words: String, ink: Color) {
    val all = remember(words) { words.split(' ').filter { it.isNotBlank() } }
    var shown by remember { mutableIntStateOf(0) }
    LaunchedEffect(words) {
        if (who != "dj" || !Tweaks.motion) { shown = all.size; return@LaunchedEffect }
        val step = DjStatus.wordMs(all.size, DjStatus.replyMs(words) - 2500L)
        while (shown < all.size) { shown++; delay(step) }
    }
    val scroll: ScrollState = rememberScrollState()
    LaunchedEffect(scroll.maxValue) { if (Tweaks.motion) scroll.animateScrollTo(scroll.maxValue, tween(320, easing = TalkEase)) else scroll.scrollTo(scroll.maxValue) }
    Row(
        Modifier.graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }.drawWithContent {
            drawContent()
            // a line that has moved fades out at the left, where it leaves
            if (scroll.value > 0) drawRect(Brush.horizontalGradient(0f to Color.Transparent, 1f to Color.Black, endX = 26.dp.toPx()), blendMode = BlendMode.DstIn)
        }.horizontalScroll(scroll, enabled = false),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        all.take(shown.coerceAtMost(all.size)).forEachIndexed { i, word ->
            key(i) {
                val rise = remember { Animatable(if (Tweaks.motion) 0f else 1f) }
                LaunchedEffect(Unit) { rise.animateTo(1f, tween(300, easing = TalkEase)) }
                KitTxt(word, KitStyle.BODY, modifier = Modifier.graphicsLayer { alpha = rise.value; translationY = (1f - rise.value) * 9.dp.toPx() }, ipod = 15f, weight = FontWeight.Bold, color = ink, maxLines = 1)
            }
        }
    }
}
