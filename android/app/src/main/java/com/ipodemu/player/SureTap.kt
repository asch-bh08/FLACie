package com.ipodemu.player

import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.changedToDownIgnoreConsumed
import androidx.compose.ui.input.pointer.changedToUpIgnoreConsumed
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics

/**
 * A button that takes a tap even while the page round it is still moving (owner, 20 Dec, 3d1: "…"). Library's heading sits in its scrolling list, and a list that is still settling after a flick to the top
 * eats the first tap to stop itself, so the account button needed a second or third. Here a finger that goes down and comes up in about the same
 * place on the button is a tap whatever the list did with it; a finger that moved is still the list's scroll.
 */
object SureTap {
    const val MAX_HOLD_MS = 900L

    /** Pure, unit-tested: [movedPx] from where the finger went down, [heldMs] down to up, [inside] the button when lifted. */
    fun isTap(movedPx: Float, slopPx: Float, heldMs: Long, inside: Boolean): Boolean = inside && movedPx <= slopPx && heldMs <= MAX_HOLD_MS
}

fun Modifier.sureTap(label: String, onTap: () -> Unit): Modifier = composed {
    // the newest action, without starting the touch handling again each time the button is drawn (that could drop a tap half way)
    val tap by rememberUpdatedState(onTap)
    semantics { role = Role.Button; onClick(label) { tap(); true } }
    .pointerInput(Unit) {
        awaitEachGesture {
            // the Initial pass, ignoring what is consumed: the list above sees the touch first and may have taken it to stop its fling
            val first = awaitPointerEvent(PointerEventPass.Initial).changes.firstOrNull() ?: return@awaitEachGesture
            if (!first.changedToDownIgnoreConsumed()) return@awaitEachGesture
            val slop = viewConfiguration.touchSlop * 1.5f
            while (true) {
                val c = awaitPointerEvent(PointerEventPass.Initial).changes.firstOrNull { it.id == first.id } ?: return@awaitEachGesture
                val moved = (c.position - first.position).getDistance()
                if (moved > slop) return@awaitEachGesture
                if (c.changedToUpIgnoreConsumed()) {
                    val inside = c.position.x in 0f..size.width.toFloat() && c.position.y in 0f..size.height.toFloat()
                    if (SureTap.isTap(moved, slop, c.uptimeMillis - first.uptimeMillis, inside)) { c.consume(); tap() }
                    return@awaitEachGesture
                }
            }
        }
    }
}
