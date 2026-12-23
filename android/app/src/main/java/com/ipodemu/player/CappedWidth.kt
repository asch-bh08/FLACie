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

/**
 * For a layout that leaves out what does not fit: what it leaves out, to be placed all the same while Compose looks ahead (nothing is drawn there), else
 * nothing. The whole player sits in a shared-transition layout, which lays everything out twice: looking ahead, then for real. What fits can differ between
 * the two (a size learned in between, a size on its way), and something shown for real that was left out ahead stopped the app: "Placement happened before
 * lookahead" (23 Dec: Home when a Fold opens or the screen turns).
 */
@OptIn(androidx.compose.ui.ExperimentalComposeUiApi::class)
internal fun androidx.compose.ui.layout.MeasureScope.leftOut(all: List<androidx.compose.ui.layout.Placeable>, shown: List<androidx.compose.ui.layout.Placeable>): List<androidx.compose.ui.layout.Placeable> =
    if (!isLookingAhead) emptyList() else all.filter { p -> shown.none { it === p } }
