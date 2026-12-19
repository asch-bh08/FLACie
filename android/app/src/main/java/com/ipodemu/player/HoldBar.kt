package com.ipodemu.player

import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntRect
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.basicMarquee
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupPositionProvider
import androidx.compose.ui.window.PopupProperties
import com.ipodemu.playback.RepeatCycle
import kotlinx.coroutines.launch

/**
 * 1z1 (owner, 17 Dec: "My pick: hold the bar, because it stays clean ... yeah hold"; mockup https://claude.ai/artifact/Dj6EFNWQTxo6JF4498SrYa, A):
 * press and hold the player bar and a panel unrolls up out of it, as the song menu unrolls from its button, with three big buttons: Shuffle,
 * Repeat (off, all, one) and Mini player (the bar tucks into the song's chip at the top, as a swipe does). A tap on the bar still opens Now Playing.
 */
object HoldBar {
    data class Tile(val label: String, val sub: String, val on: Boolean)

    fun tiles(shuffle: Boolean, repeat: Int, station: Boolean): List<Tile> = listOf(
        if (station) Tile("Shuffle", "Station's order", false) else Tile("Shuffle", if (shuffle) "On" else "Off", shuffle),
        if (station) Tile("Repeat", "Station's order", false)
        else Tile("Repeat", when (repeat) { RepeatCycle.ALL -> "All"; RepeatCycle.ONE -> "One"; else -> "Off" }, repeat != RepeatCycle.OFF),
        // Stop, not Mini player: dragging the bar already tucks it into the chip (owner, 18 Dec, 2g3: "Change this fold to mini player to stop playing")
        Tile("Stop", "Stop playing", false),
    )
}

/** Holding the song's chip (owner, 18 Dec, 2g3: "do the same mock-up for the now playing chip hold"; 2g7: "not that uneven or round"; 2g9: "smaller"):
 *  one even rounded square grows out of the chip, the song at its top, then Pause, Shuffle, Repeat and Stop, two by two. */
object ChipHold {
    const val WIDTH_DP = 232; const val HEIGHT_DP = 222; const val EDGE_DP = 16; const val BUTTON_DP = 66; const val RADIUS_DP = 26
    fun tiles(playing: Boolean, shuffle: Boolean, repeat: Int, station: Boolean): List<HoldBar.Tile> = listOf(
        HoldBar.Tile(if (playing) "Pause" else "Play", "", false),
        HoldBar.Tile("Shuffle", if (station) "Station's order" else if (shuffle) "On" else "Off", !station && shuffle),
        HoldBar.Tile("Repeat", if (station) "Station's order" else when (repeat) { RepeatCycle.ALL -> "All"; RepeatCycle.ONE -> "One"; else -> "Off" }, !station && repeat != RepeatCycle.OFF),
        HoldBar.Tile("Stop", "Stop playing", false),
    )
}

/** The panel, in a window of its own over the page: a dim behind it (a tap there closes it), the panel's foot just above the bar (the popup's anchor: call it inside the bar). */
@Composable
internal fun HoldBarPanel(open: Boolean, snap: PlayerSnap, main: Color, tone: Color, onClose: () -> Unit) {
    val app = LocalApp.current
    val u = remember { Animatable(0f) }
    var shown by remember { mutableStateOf(false) }
    LaunchedEffect(open) {
        if (open) { shown = true; if (Tweaks.motion) u.animateTo(1f, unfoldOpen()) else u.snapTo(1f) }
        else { if (Tweaks.motion) u.animateTo(0f, unfoldClose()) else u.snapTo(0f); shown = false }
    }
    if (!shown) return
    val drag = remember { Animatable(0f) }
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    LaunchedEffect(open) { if (open) drag.snapTo(0f) }
    // the popup fills its window from the top; the bar's top, in the same window, is where the panel's foot goes
    var barTop by remember { mutableStateOf(0) }
    val at = remember {
        object : PopupPositionProvider {
            override fun calculatePosition(anchorBounds: IntRect, windowSize: IntSize, layoutDirection: LayoutDirection, popupContentSize: IntSize): IntOffset {
                barTop = anchorBounds.top; return IntOffset.Zero
            }
        }
    }
    Popup(popupPositionProvider = at, onDismissRequest = onClose, properties = PopupProperties(focusable = true)) {
        val density = LocalDensity.current
        // where this popup's own window starts on the screen: it may begin below the status bar while the bar is measured from the screen's top
        val view = androidx.compose.ui.platform.LocalView.current
        var popTop by remember { mutableStateOf(0) }
        val tiles = HoldBar.tiles(snap.shuffle, snap.repeat, app.stations.on)
        androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxSize().drawBehind { drawRect(Color.Black.copy(alpha = .55f * u.value)) }.pointerInput(Unit) { detectTapGestures { onClose() } }
            .onGloballyPositioned { val xy = IntArray(2); view.getLocationOnScreen(xy); popTop = xy[1] }) {
            val shape = RoundedCornerShape(22.dp)
            // from the popup's foot up to the bar's top, both measured in the popup's own window
            val foot = (maxHeight - with(density) { (barTop - popTop).toDp() }).coerceAtLeast(0.dp) + 8.dp
            Column(
                Modifier.align(Alignment.BottomCenter).fillMaxWidth().padding(start = 12.dp, end = 12.dp, bottom = foot)
                    .unfold("holdbar", u.asState(), up = true)
                    .graphicsLayer { translationY = drag.value }
                    .clip(shape).background(androidx.compose.ui.graphics.Brush.verticalGradient(listOf(tone, Palette.surface))).border(1.dp, Line, shape)
                    .pointerInput(Unit) { detectTapGestures { } }
                    .pointerInput(Unit) {
                        detectVerticalDragGestures(
                            onDragEnd = { scope.launch { if (drag.value > 60.dp.toPx()) onClose() else drag.animateTo(0f) } },
                        ) { ch, d -> ch.consume(); scope.launch { drag.snapTo((drag.value + d).coerceAtLeast(0f)) } }
                    }
                    .padding(12.dp),
            ) {
                KitTxt("Playing", KitStyle.SMALL, ipod = 12f, color = LocalScheme.current.onBgDim, modifier = Modifier.padding(start = 4.dp, bottom = 8.dp))
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    tiles.forEachIndexed { i, tile ->
                        val glyph = when (i) { 0 -> Glyph.SHUFFLE; 1 -> if (snap.repeat == RepeatCycle.ONE) Glyph.REPEAT_ONE else Glyph.REPEAT; else -> Glyph.DOWN }
                        val ink = if (tile.on) Color(DesignColour.readableOn(main.toArgb())) else LocalScheme.current.onBg
                        val tap: () -> Unit = when (i) {
                            0 -> { { app.shuffleTap() } }
                            1 -> { { repeatTap(app) } }
                            // the panel closes and the bar slides away with the song (2g6: a FLACie square, the bar goes)
                            else -> { { onClose(); app.player.clearQueue() } }
                        }
                        Column(
                            Modifier.weight(1f).height(86.dp).cascadeIn(i, "holdbar").clip(RoundedCornerShape(18.dp))
                                .background(if (tile.on) main else Color.White.copy(alpha = .08f))
                                .semantics { contentDescription = "${tile.label}, ${tile.sub}"; role = Role.Button }
                                .clickable(onClick = tap),
                            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
                        ) {
                            // Stop is a filled rounded square, the FLACie stop (2g6: "Make the stop button better and flacie style")
                            if (i == 2) Box(Modifier.size(20.dp).clip(RoundedCornerShape(5.dp)).background(ink)) else GlyphIcon(glyph, Modifier.size(26.dp), ink)
                            KitTxt(tile.label, KitStyle.BODY, ipod = 13f, color = ink, weight = FontWeight.SemiBold, align = TextAlign.Center, modifier = Modifier.padding(top = 6.dp))
                            KitTxt(tile.sub, KitStyle.SMALL, ipod = 11f, color = ink.copy(alpha = .72f), align = TextAlign.Center)
                        }
                    }
                }
            }
        }
    }
}

/**
 * The chip's hold panel ([ChipHold]): it grows out of the chip (scaled up from the chip's corner, one smooth ease), an even rounded square 16 dp from
 * the edges, the song at its top and the four buttons dropping in after it. A tap outside, or a button that ends it (Stop), closes it.
 */
@Composable
internal fun ChipHoldPanel(open: Boolean, snap: PlayerSnap, main: Color, onClose: () -> Unit) {
    val app = LocalApp.current
    val u = remember { Animatable(0f) }
    var shown by remember { mutableStateOf(false) }
    LaunchedEffect(open) {
        if (open) { shown = true; if (Tweaks.motion) u.animateTo(1f, androidx.compose.animation.core.tween(380, easing = androidx.compose.animation.core.FastOutSlowInEasing)) else u.snapTo(1f) }
        else { if (Tweaks.motion) u.animateTo(0f, androidx.compose.animation.core.tween(220)) else u.snapTo(0f); shown = false }
    }
    if (!shown) return
    val t = snap.track ?: return
    Popup(onDismissRequest = onClose, properties = PopupProperties(focusable = true)) {
        val shape = RoundedCornerShape(ChipHold.RADIUS_DP.dp)
        Box(Modifier.fillMaxSize().drawBehind { drawRect(Color.Black.copy(alpha = .45f * u.value)) }.pointerInput(Unit) { detectTapGestures { onClose() } }) {
            Column(
                Modifier.align(Alignment.TopEnd).padding(top = 8.dp, end = ChipHold.EDGE_DP.dp).size(ChipHold.WIDTH_DP.dp, ChipHold.HEIGHT_DP.dp)
                    .graphicsLayer { transformOrigin = androidx.compose.ui.graphics.TransformOrigin(1f, 0f); scaleX = .2f + .8f * u.value; scaleY = .18f + .82f * u.value; alpha = u.value.coerceIn(0f, 1f) }
                    .clip(shape).background(Color(0xF21A1A22)).border(1.5.dp, main.copy(alpha = .7f), shape).pointerInput(Unit) { detectTapGestures { } }
                    .semantics { contentDescription = "Song menu" }.padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    ArtImage(t.artKey, Modifier.size(30.dp), thumb = true, corner = 7.dp)
                    Column(Modifier.weight(1f)) {
                        androidx.compose.foundation.text.BasicText(t.title, Modifier.basicMarqueeIfLong(), style = androidx.compose.ui.text.TextStyle(color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.SemiBold), maxLines = 1, softWrap = false)
                        androidx.compose.foundation.text.BasicText(t.artist, Modifier.basicMarqueeIfLong(), style = androidx.compose.ui.text.TextStyle(color = Color.White.copy(alpha = .65f), fontSize = 11.5.sp), maxLines = 1, softWrap = false)
                    }
                }
                val tiles = ChipHold.tiles(snap.playing, snap.shuffle, snap.repeat, app.stations.on)
                // the two rows share what is left of the square, so it has no empty band at its foot
                for (row in tiles.withIndex().chunked(2)) Row(Modifier.fillMaxWidth().weight(1f), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    for ((i, tile) in row) {
                        val ink = if (tile.on) Color(DesignColour.readableOn(main.toArgb())) else Color.White
                        val tap: () -> Unit = when (i) {
                            0 -> { { app.player.toggle() } }
                            1 -> { { app.shuffleTap() } }
                            2 -> { { repeatTap(app) } }
                            else -> { { onClose(); app.player.clearQueue() } }
                        }
                        Column(
                            Modifier.weight(1f).fillMaxHeight().cascadeIn(i, "chiphold").clip(RoundedCornerShape(18.dp))
                                .background(if (tile.on) main else Color.White.copy(alpha = .08f))
                                .semantics { contentDescription = if (tile.sub.isEmpty()) tile.label else "${tile.label}, ${tile.sub}"; role = Role.Button }.clickable(onClick = tap),
                            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
                        ) {
                            when (i) {
                                0 -> GlyphIcon(if (snap.playing) Glyph.PAUSE else Glyph.PLAY, Modifier.size(22.dp), ink)
                                1 -> GlyphIcon(Glyph.SHUFFLE, Modifier.size(22.dp), ink)
                                2 -> GlyphIcon(if (snap.repeat == RepeatCycle.ONE) Glyph.REPEAT_ONE else Glyph.REPEAT, Modifier.size(22.dp), ink)
                                else -> Box(Modifier.size(17.dp).clip(RoundedCornerShape(4.dp)).background(ink))
                            }
                            KitTxt(tile.label, KitStyle.SMALL, ipod = 12f, color = ink, weight = FontWeight.SemiBold, align = TextAlign.Center, modifier = Modifier.padding(top = 4.dp))
                        }
                    }
                }
            }
        }
    }
}

/** A line that rolls round slowly only when it is wider than its box (never cut off with "..."). */
private fun Modifier.basicMarqueeIfLong(): Modifier = this.basicMarquee(iterations = Int.MAX_VALUE, initialDelayMillis = 1200, velocity = 28.dp)
