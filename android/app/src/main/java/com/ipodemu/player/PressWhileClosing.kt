package com.ipodemu.player

import android.os.SystemClock
import android.view.MotionEvent
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.IntOffset
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/**
 * A press on the player bar while Now Playing still shrinks into it (24 Dec). The closing player lies over the bar for half a second and took every press there: a tap to open it
 * again, or Pause, did nothing, or met one of the player's own buttons. This lies over it meanwhile, keeps a tap, and gives it to what is under the finger as soon as the player is gone.
 */
@Composable
internal fun PressWhileClosing(closing: () -> Boolean, bar: () -> Rect?) {
    val scope = rememberCoroutineScope()
    var held by remember { mutableStateOf(false) }   // a finger that went down in time is followed until it is up
    val here by remember { derivedStateOf { closing() || held } }
    if (!here) return
    val at = remember { bar() } ?: return
    val view = LocalView.current; val density = LocalDensity.current
    Box(with(density) { Modifier.offset { IntOffset(at.left.toInt(), at.top.toInt()) }.size(at.width.toDp(), at.height.toDp()) }.pointerInput(Unit) {
        awaitEachGesture {
            val down = awaitFirstDown(); down.consume(); held = true
            val up = try { waitForUpOrCancellation()?.also { it.consume() } } finally { held = false }
            if (up == null || (up.position - down.position).getDistance() > viewConfiguration.touchSlop || up.uptimeMillis - down.uptimeMillis >= viewConfiguration.longPressTimeoutMillis) return@awaitEachGesture
            val x = at.left + down.position.x; val y = at.top + down.position.y
            scope.launch {
                snapshotFlow { closing() || held }.first { !it }; withFrameNanos { }; withFrameNanos { }   // (drawn once without the player, so the press meets the bar)
                val t = SystemClock.uptimeMillis()
                for ((what, late) in listOf(MotionEvent.ACTION_DOWN to 0L, MotionEvent.ACTION_UP to 40L)) MotionEvent.obtain(t, t + late, what, x, y, 0).let { view.dispatchTouchEvent(it); it.recycle() }
            }
        }
    })
}
