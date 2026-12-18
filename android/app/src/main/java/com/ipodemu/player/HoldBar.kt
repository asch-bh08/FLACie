package com.ipodemu.player

import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
        Tile("Mini player", "Tuck away", false),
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
                            else -> { { onClose(); app.ui.tuckMini(true) } }
                        }
                        Column(
                            Modifier.weight(1f).height(86.dp).cascadeIn(i, "holdbar").clip(RoundedCornerShape(18.dp))
                                .background(if (tile.on) main else Color.White.copy(alpha = .08f))
                                .semantics { contentDescription = "${tile.label}, ${tile.sub}"; role = Role.Button }
                                .clickable(onClick = tap),
                            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
                        ) {
                            GlyphIcon(glyph, Modifier.size(26.dp), ink)
                            KitTxt(tile.label, KitStyle.BODY, ipod = 13f, color = ink, weight = FontWeight.SemiBold, align = TextAlign.Center, modifier = Modifier.padding(top = 6.dp))
                            KitTxt(tile.sub, KitStyle.SMALL, ipod = 11f, color = ink.copy(alpha = .72f), align = TextAlign.Center)
                        }
                    }
                }
            }
        }
    }
}
