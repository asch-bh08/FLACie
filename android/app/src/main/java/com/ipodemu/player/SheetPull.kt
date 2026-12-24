package com.ipodemu.player

import androidx.compose.animation.core.animate
import androidx.compose.animation.core.spring
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/**
 * A sheet pulled down by the finger, the same for every sheet (3f7, 24 Dec): by its handle, or by its rows once they are at their top. Each had a rule of
 * its own, and by the handle only the distance counted: a quick short flick sprang back, and a pull the system took over left the sheet hanging where it was.
 */
class SheetPull internal constructor(private val density: Float, private val farDp: Float, private val scope: CoroutineScope, private val onClose: () -> Unit) {
    /** How far down it is, px. Read it while drawing, never while composing. */
    var y by mutableFloatStateOf(0f); private set
    private var home: Job? = null
    /** A finger has moved it since it opened: from then on its height is the finger's, not its rows' ([SheetRise]). */
    var touched = false; private set

    /** The finger moves it, also while it is still springing home. */
    fun move(dy: Float) { touched = true; home?.cancel(); y = (y + dy).coerceAtLeast(0f) }
    fun reset() { home?.cancel(); y = 0f; touched = false }
    /** The finger lets go at [speed] px a second (down is more than 0). */
    fun letGo(speed: Float) { if (closes(y / density, speed / density, farDp)) onClose() else home(speed) }
    fun home(speed: Float = 0f) {
        home?.cancel()
        if (!Tweaks.motion) { y = 0f; return }
        if (y > 0f) home = scope.launch { animate(y, 0f, speed, spring(.8f, 500f)) { v, _ -> y = v.coerceAtLeast(0f) } }
    }
    /** What is left of the dim behind it: the page comes back as the sheet goes down. */
    fun dim(): Float = dim(y / density)

    companion object {
        /** Whether a sheet let go closes: which way it is thrown counts first, only then how far it is. */
        fun closes(pulledDp: Float, speedDp: Float, farDp: Float): Boolean = when {
            speedDp < -FLICK_BACK -> false
            speedDp > FLICK -> pulledDp > 8f
            else -> pulledDp > farDp
        }
        /** How fast the finger went, px a second. Android's own measure ([tracked]) needs three moves and says 0 below that: on a busy phone a quick flick
         *  comes as one or two, and the sheet sprang back (24 Dec). Then it is the whole way over the time it took. */
        fun speed(tracked: Float, moves: Int, way: Float, ms: Long): Float = if (moves >= 3) tracked else if (ms <= 0) 0f else way * 1000f / ms
        fun dim(pulledDp: Float): Float = 1f - (pulledDp / 480f).coerceIn(0f, .7f)
        const val FLICK = 700f; const val FLICK_BACK = 250f
    }
}

@Composable
fun rememberSheetPull(onClose: () -> Unit, far: Dp = 120.dp): SheetPull {
    val density = LocalDensity.current.density
    val scope = rememberCoroutineScope()
    val close by rememberUpdatedState(onClose)
    return remember(density, far) { SheetPull(density, far.value, scope) { close() } }
}

/** On what the finger pulls the sheet by. */
fun Modifier.pullToClose(pull: SheetPull): Modifier = pointerInput(pull) {
    // counted from the finger's own way: the sheet moves along under it, so where it is on the handle hardly changes
    val speed = VelocityTracker(); var way = 0f; var moves = 0; var from = 0L; var to = 0L
    detectVerticalDragGestures(
        onDragStart = { speed.resetTracking(); way = 0f; moves = 0 },
        onDragEnd = { pull.letGo(SheetPull.speed(speed.calculateVelocity().y, moves, way, to - from)) },
        onDragCancel = { pull.home() },
    ) { c, dy ->
        c.consume(); if (moves++ == 0) from = c.previousUptimeMillis
        to = c.uptimeMillis; way += dy; speed.addPosition(to, Offset(0f, way)); pull.move(dy)
    }
}
