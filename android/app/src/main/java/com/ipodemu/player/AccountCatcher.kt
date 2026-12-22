package com.ipodemu.player

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.dp

/** A tap on the profile button that came while the pages slid (3t8), as the arriving page's button reads it. Pure, unit-tested. */
object AccountAsk {
    /** Older than this and the page has no such button, or the tap is long past: nothing opens later by itself. */
    const val KEEP_MS = 900L
    fun fresh(askedAt: Long, now: Long): Boolean = askedAt > 0L && now - askedAt in 0L..KEEP_MS
}

/**
 * Holds the profile button's corner while the pages slide past each other (owner, 21 Dec, 3t8: "…"): for that half
 * second the button there belonged to the page on its way out, whose menu went with it, and then nothing was there at all. The tap goes to the arriving
 * page's button instead ([PlayerNav.accountAskAt]). It stays a moment longer than the slide, so a finger already down is not dropped.
 */
@Composable
internal fun AccountCatcher(sliding: Boolean, nav: PlayerNav, modifier: Modifier) {
    var on by remember { mutableStateOf(false) }
    LaunchedEffect(sliding) { if (sliding) on = true else if (on) { kotlinx.coroutines.delay(250); on = false } }
    // Settings has no profile button: its own corner stays its own
    if ((on || sliding) && nav.top != Screen.Settings) Box(modifier.size(72.dp).clearAndSetSemantics { }.sureTap("Account") { nav.accountAskAt = android.os.SystemClock.uptimeMillis() })
}
