package com.ipodemu.player

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandHorizontally
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.shrinkHorizontally
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch

/** Where the mini player is (owner, 7 Dec): the bar by default; its ✕ folds it into the song's cover in the middle of the tabs until another song
 *  is picked or the app starts again; Settings can keep it the cover always. */
object MiniDock {
    fun docked(tucked: Boolean, coverOnly: Boolean): Boolean = tucked || coverOnly

    /** What a drag on the cover in the tabs does, from how far it went (dp): sideways skips, up brings the bar back. */
    enum class Fling { NONE, NEXT, PREVIOUS, BAR }
    fun fling(dx: Float, dy: Float, skipAt: Float = 36f, upAt: Float = 30f): Fling = when {
        kotlin.math.abs(dx) >= skipAt && kotlin.math.abs(dx) > kotlin.math.abs(dy) -> if (dx < 0) Fling.NEXT else Fling.PREVIOUS
        -dy >= upAt && -dy > kotlin.math.abs(dx) -> Fling.BAR
        else -> Fling.NONE
    }
}

/** The song's cover in the middle of the tab bar, lifted a little, its edge the progress ring as the bar's. Tap: Now Playing. Hold: play / pause.
 *  Swipe sideways: next / previous (the cover follows the finger and spins away). Swipe up: the bar back (not when Settings keeps the cover).
 *  It opens the tabs apart and pops up when the bar folds into it, and sinks back as the bar grows out of it. */
@Composable
fun DockCover(snap: PlayerSnap?, nav: PlayerNav) {
    val last = remember { mutableStateOf<PlayerSnap?>(null) }
    if (snap?.track != null) last.value = snap
    val motion = Tweaks.motion
    AnimatedVisibility(
        snap?.track != null,
        enter = if (motion) expandHorizontally(spring(0.9f, 500f)) + scaleIn(spring(0.45f, 420f), initialScale = 0f) + fadeIn(tween(120)) else fadeIn(tween(1)),
        exit = if (motion) scaleOut(tween(200), targetScale = 0f) + fadeOut(tween(160)) + shrinkHorizontally(tween(240, 120)) else fadeOut(tween(1)),
    ) {
        last.value?.let { s -> s.track?.let { t -> DockCoverFace(s, t, nav) } }
    }
}

@Composable
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
private fun DockCoverFace(snap: PlayerSnap, t: com.ipodemu.library.Track, nav: PlayerNav) {
    val app = LocalApp.current
    val haptic = androidx.compose.ui.platform.LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    val cols = rememberCoverColours(t.artKey)
    val main = Color(cols.main)
    val pos by rememberPosition(app.player, snap.playing)
    val dur = app.player.durationMs
    val frac = if (dur > 0) (pos.toFloat() / dur).coerceIn(0f, 1f) else 0f
    val dx = remember { Animatable(0f) }
    val dy = remember { Animatable(0f) }
    // a small bounce each time the song changes, so a skip is seen
    val bounce = remember { Animatable(1f) }
    androidx.compose.runtime.LaunchedEffect(t.path) { if (Tweaks.motion) { bounce.snapTo(.82f); bounce.animateTo(1f, spring(0.4f, 500f)) } }
    var downAt by remember { mutableStateOf(androidx.compose.ui.geometry.Offset.Zero) }
    val shape = RoundedCornerShape(16.dp)
    val density = androidx.compose.ui.platform.LocalDensity.current.density
    Box(Modifier.width(72.dp).fillMaxSize(), contentAlignment = Alignment.Center) {
        Box(
            Modifier.offset(y = (-16).dp).size(58.dp)
                .graphicsLayer {
                    translationX = dx.value; translationY = dy.value.coerceAtMost(0f)
                    rotationZ = dx.value / density / 4f
                    val s = bounce.value; scaleX = s; scaleY = s
                }
                .coverShadow(16.dp, 10.dp).clip(shape).background(Palette.bg)
                .drawWithContent {
                    drawContent()
                    val ring = MiniRing.path(size.width, size.height, 1.5.dp.toPx(), 16.dp.toPx() - 1.5.dp.toPx())
                    drawPath(ring, Color.White.copy(alpha = .18f), style = androidx.compose.ui.graphics.drawscope.Stroke(2.dp.toPx()))
                    if (frac > 0f) {
                        val m = androidx.compose.ui.graphics.PathMeasure().apply { setPath(ring, false) }
                        val played = androidx.compose.ui.graphics.Path().also { m.getSegment(0f, m.length * frac, it, true) }
                        drawPath(played, main, style = androidx.compose.ui.graphics.drawscope.Stroke(3.dp.toPx(), cap = androidx.compose.ui.graphics.StrokeCap.Round))
                    }
                }
                .semantics { contentDescription = "${t.title}. Open Now Playing. Hold to ${if (snap.playing) "pause" else "play"}, swipe sideways to skip" }
                .pointerInput(t.path) {
                    detectDragGestures(
                        onDragStart = { downAt = it },
                        onDragEnd = {
                            val f = MiniDock.fling(dx.value / density, dy.value / density)
                            when (f) {
                                MiniDock.Fling.NEXT, MiniDock.Fling.PREVIOUS -> {
                                    haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                    scope.launch {
                                        if (Tweaks.motion) dx.animateTo(dx.value.let { if (it < 0) -260f * density else 260f * density }, tween(150))
                                        if (f == MiniDock.Fling.NEXT) app.player.next() else app.player.prev()
                                        dx.snapTo(0f)
                                    }
                                }
                                MiniDock.Fling.BAR -> { scope.launch { dx.snapTo(0f) }; if (!app.ui.miniCoverOnly) app.ui.tuckMini(false) }
                                MiniDock.Fling.NONE -> scope.launch { dx.animateTo(0f, spring(0.5f, 500f)) }
                            }
                            scope.launch { dy.animateTo(0f, spring(0.6f, 500f)) }
                        },
                        onDragCancel = { scope.launch { dx.animateTo(0f); dy.animateTo(0f) } },
                    ) { ch, d -> ch.consume(); scope.launch { dx.snapTo(dx.value + d.x); dy.snapTo((dy.value + d.y).coerceIn(-60f * density, 0f)) } }
                }
                .combinedClickable(
                    onClick = { nav.coverFrom = null; nav.nowPlaying = true },
                    onLongClick = { haptic.performHapticFeedback(HapticFeedbackType.LongPress); app.player.toggle() },
                ),
            contentAlignment = Alignment.Center,
        ) {
            ArtImage(t.artKey, Modifier.size(50.dp), thumb = true, corner = 11.dp)
            // paused: the cover dims under a small play mark, so it is clear nothing is playing
            if (!snap.playing) Box(Modifier.size(50.dp).clip(RoundedCornerShape(11.dp)).background(Color(0x88000000)), contentAlignment = Alignment.Center) {
                Box(Modifier.size(24.dp).clip(CircleShape).background(main), contentAlignment = Alignment.Center) {
                    GlyphIcon(Glyph.PLAY, Modifier.size(11.dp), Color(DesignColour.readableOn(main.toArgb())))
                }
            }
        }
    }
}
