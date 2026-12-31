package com.ipodemu.player

import androidx.compose.animation.core.animate
import androidx.compose.animation.core.spring
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalDensity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.sign

/** How much something gives when it is dragged past its end (4z7); the web's flacieGive has the same numbers. Lists have Android's own stretch. */
object GiveCurve {
    const val MOST = 14f
    /** How far it moves for [over] past the end: less and less, never as much as [most]. */
    fun at(over: Float, most: Float = MOST): Float = sign(over) * most * (1f - 1f / (abs(over) * .55f / most + 1f))
    /** How far [x] is outside [from]..[to]: less than 0 before the start, 0 inside. */
    fun past(x: Float, from: Float, to: Float): Float = if (x < from) x - from else if (x > to) x - to else 0f
}

/** One control's give: [pull] while the finger is past the end, [home] when it lets go. Read [px] while drawing, never while composing. */
class Give internal constructor(private val density: Float, private val scope: CoroutineScope) {
    var px by mutableFloatStateOf(0f); private set
    private var back: Job? = null

    /** [over] px past the end; [most] in dp. */
    fun pull(over: Float, most: Float = GiveCurve.MOST) = hold(0f, over, most)
    /** The same for what already follows the finger for [free] px of its way. */
    fun hold(free: Float, over: Float, most: Float) { if (!Tweaks.motion) return; back?.cancel(); px = free + GiveCurve.at(over, most * density) }
    fun home() {
        back?.cancel()
        if (!Tweaks.motion) { px = 0f; return }
        if (px != 0f) back = scope.launch { animate(px, 0f, 0f, spring(.65f, 480f)) { v, _ -> px = v } }
    }
}

@Composable
fun rememberGive(): Give {
    val density = LocalDensity.current.density; val scope = rememberCoroutineScope()
    return remember(density) { Give(density, scope) }
}

/**
 * The frame round the cover has its two ends side by side at 12 o'clock: a drag over that seam is past the end and stays there, not at the other end, until
 * it comes back or is half way round. A press right on the seam ([start]) goes either way.
 */
class SeekEnds(start: Float) {
    private val seam = start < .03f || start > .97f
    private var last = start; private var side = 0
    /** How far past the end the finger is, as a part of the whole way round; less than 0: before the start. */
    var over = 0f; private set
    fun to(f: Float): Float {
        if (side != 0) { if (if (side > 0) f > .5f else f < .5f) side = 0 }
        else if (!seam) side = if (last > .75f && f < .25f) 1 else if (last < .25f && f > .75f) -1 else 0
        last = f; over = if (side > 0) f else if (side < 0) f - 1f else 0f
        return if (side > 0) 1f else if (side < 0) 0f else f
    }
}
