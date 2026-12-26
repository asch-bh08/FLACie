package com.ipodemu.player

import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

/*
 * One way for every short message (3s5 A, picked 22 Dec), as the web's Says.razor: the place that is always there, the file chip in Now Playing or the
 * second line of the bar, turns into the message and back again. A message with a button (Undo) or a long one stays a pop-up (SnackHost), and so does any
 * message while neither place is on screen.
 */

/** The places on screen that can say a message, each with how many letters fit there on a narrow phone. */
internal class Speakers {
    private val on = androidx.compose.runtime.mutableStateMapOf<Any, Int>()
    fun fits(letters: Int): Boolean = on.values.any { letters <= it }
    fun set(owner: Any, shown: Boolean, most: Int) { if (shown) on[owner] = most else on.remove(owner) }
}

/** Says that this place can speak while it is on screen. */
@Composable
internal fun SayingSpot(shown: Boolean = true, most: Int = Snack.MOST) {
    val ui = LocalApp.current.ui; val me = remember { Any() }
    DisposableEffect(shown, most) { ui.speakers.set(me, shown, most); onDispose { ui.speakers.set(me, false, most) } }
}

/** Comes up from just below, a fifth of a second; at once with Animations off. */
@Composable
private fun Modifier.saysIn(key: Any): Modifier {
    val at = remember(key) { Animatable(if (Tweaks.motion) 0f else 1f) }
    LaunchedEffect(key) { at.animateTo(1f, androidx.compose.animation.core.tween(KitTokens.MOTION_OPEN_MS, easing = androidx.compose.animation.core.CubicBezierEasing(.2f, .8f, .2f, 1f))) }
    return graphicsLayer { alpha = at.value; translationY = (1 - at.value) * 8.dp.toPx() }
}

/** Now Playing's chip while it says something; [end] is what a tap on a lasting one does ("Back"). */
@Composable
internal fun SaysChip(text: String, glyph: Glyph, bg: Color, fg: Color, end: String? = null, does: String? = null, onClick: (() -> Unit)? = null) =
    Row((if (onClick != null) Modifier.lively() else Modifier).saysIn(text).clip(RoundedCornerShape(Kit.rFormat)).background(bg).let { if (onClick != null) it.clickable(onClickLabel = does, onClick = onClick).heightIn(min = 44.dp) else it }
        .padding(start = 9.dp, end = if (end != null) 6.dp else 10.dp, top = 5.dp, bottom = 5.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        GlyphIcon(glyph, Modifier.size(17.dp), fg)
        KitTxt(text, KitStyle.SMALL, modifier = Modifier.weight(1f, fill = false), ipod = 14f, weight = FontWeight.SemiBold, color = fg, maxLines = 3)
        if (end != null) KitTxt(end, KitStyle.SMALL, modifier = Modifier.clip(RoundedCornerShape(8.dp)).background(fg.copy(alpha = .16f)).padding(horizontal = 10.dp, vertical = 7.dp), ipod = 13f, weight = FontWeight.Bold, color = fg)
    }

/** The bar's second line while it says something; a longer message has the title's line too ([lines]), so nothing of it is cut. */
@Composable
internal fun SaysLine(text: String, glyph: Glyph, colour: Color, modifier: Modifier = Modifier, lines: Int = 1) =
    Row(modifier.saysIn(text), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        GlyphIcon(glyph, Modifier.size(16.dp), colour)
        KitTxt(text, KitStyle.SMALL, modifier = Modifier.weight(1f, fill = false), ipod = 13f, weight = FontWeight.SemiBold, color = colour, maxLines = lines)
    }
