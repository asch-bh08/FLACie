package com.ipodemu.player

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.ipodemu.UiState
import kotlinx.coroutines.delay

/** A short message over the bottom of the screen, with an optional action (Undo). One at a time; a newer one replaces the older. */
class Snack(val text: String, val actionLabel: String? = null, val action: (() -> Unit)? = null, val warn: Boolean = false, private val sign: Glyph? = null, val ms: Long? = null) {
    /** Short and with nothing to press: Now Playing's chip or the bar's second line says it, with no pop-up (3s5 A). */
    internal val glyph get() = sign ?: if (warn) Glyph.INFO else Glyph.CHECK
    val quiet get() = actionLabel == null && text.length <= MOST
    /** The bar has three lines for it, some 17 letters each on a narrow phone; a longer one is the pop-up's, where nothing is cut. */
    internal val fitsBar get() = quiet && text.length <= BAR
    internal companion object { const val MOST = 80; const val BAR = 45
        /** How long a warning about the music stays, as on the web: long enough to read while the sound is gone. */
        const val WARN_MS = 8_000L
        /** Whether a message can be seen in the app: it is on the screen and nothing of its own lies over the place ([over]: car mode, another device's remote, listening). */
        fun inApp(seen: Boolean, over: Boolean) = seen && !over
    }
}

@Composable
fun SnackHost(ui: UiState, modifier: Modifier = Modifier, covered: Boolean = false) {
    SeenEffect(ui) { ui.snackSeen = true; try { kotlinx.coroutines.awaitCancellation() } finally { ui.snackSeen = false } }
    val s = ui.snack ?: return
    // short and out of the way: a plain note goes in 2.5 s, one with Undo stays 5 s so there's time to reach it; a tap sends it away (owner, 26 Nov)
    // (longer for who asked Android for more time to read: Settings > Accessibility > Time to take action)
    val a11y = androidx.compose.ui.platform.LocalAccessibilityManager.current; val ms = s.ms ?: Kit.toastMs(s.actionLabel != null)
    LaunchedEffect(s) { if (com.ipodemu.playback.ServerAway.isSaid(s.text)) return@LaunchedEffect; delay(a11y?.calculateRecommendedTimeoutMillis(ms, containsIcons = true, containsText = true, containsControls = s.actionLabel != null) ?: ms); if (ui.snack === s) ui.snack = null }
    // said by the chip or the bar already: read aloud here, not drawn
    if (s.quiet && ui.speakers.fits(s.text.length) && !covered) { Box(modifier.size(1.dp).semantics { liveRegion = LiveRegionMode.Polite; contentDescription = s.text }); return }
    Box(modifier.fillMaxWidth().padding(horizontal = 16.dp), contentAlignment = Alignment.BottomCenter) {
        // slides up with a little spring each time a new message arrives
        androidx.compose.animation.AnimatedVisibility(
            androidx.compose.runtime.remember(s) { androidx.compose.animation.core.MutableTransitionState(false).apply { targetState = true } },
            enter = androidx.compose.animation.slideInVertically(androidx.compose.animation.core.spring(0.7f, 420f)) { it / 2 } + androidx.compose.animation.fadeIn(),
        ) {
        Row(
            Modifier.lively().semantics { liveRegion = LiveRegionMode.Polite }.clip(RoundedCornerShape(14.dp)).background(Kit.surface3).clickable { if (ui.snack === s) ui.snack = null }.padding(start = 16.dp, end = 8.dp, top = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            // the message takes what is left and wraps, so the Undo button always shows whole (it was squeezed to "Und", owner 20 Dec)
            Body(s.text, Modifier.weight(1f, fill = false).padding(vertical = 12.dp), color = if (s.warn) Kit.amber else Color.White, maxLines = 2)
            if (s.actionLabel != null) {
                Body(s.actionLabel, Modifier.lively().clip(RoundedCornerShape(10.dp)).clickable { ui.snack = null; s.action?.invoke() }.padding(horizontal = 12.dp, vertical = 14.dp), weight = FontWeight.ExtraBold, color = LocalScheme.current.accent)
            }
        }
        }
    }
}
