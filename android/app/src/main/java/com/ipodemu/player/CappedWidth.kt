package com.ipodemu.player

import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.layout
import androidx.compose.ui.unit.Dp
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * [fraction] of the width there is, never more than [max]. `fillMaxWidth(.7f).widthIn(max = 115.dp)` does not do this: the first has fixed the width already and the
 * second is ignored, so a phone on its side had album covers of nearly the whole height and Play below the screen (23 Dec, 4a6).
 */
internal fun Modifier.cappedWidth(fraction: Float, max: Dp): Modifier = layout { measurable, c ->
    val w = if (c.hasBoundedWidth) min((c.maxWidth * fraction).roundToInt(), max.roundToPx()) else max.roundToPx()
    val p = measurable.measure(c.copy(minWidth = w, maxWidth = w))
    layout(p.width, p.height) { p.place(0, 0) }
}
