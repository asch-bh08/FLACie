package com.ipodemu.player

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.basicMarquee
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.animation.core.animateFloat
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.layout.layout
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.constrainHeight
import androidx.compose.ui.unit.constrainWidth
import kotlin.math.ceil
import kotlin.math.roundToInt

/**
 * Text is never cut with "…" (owner, 7 Dec: "…"; before that "SETTI…", "LIBRA…" on a 320 dp phone).
 * A line that doesn't fit first shrinks a little, down to [FLOOR] of its size; one still too long rolls slowly round its box instead
 * (Modifier.basicMarquee, as the mini player's chip does), and only moves while it doesn't fit. Several lines step down to the floor size
 * once, then take the lines they need. A caller with a shorter wording (a song row's artist without its album) hears [onTooLong] first.
 */
object NoCut {
    /** The smallest a line shrinks to (85 % of its size) before it rolls instead: small enough to save most names, not so small it reads as a different style. */
    const val FLOOR = 0.85f

    /** The scale for a line [fullPx] wide in [roomPx] of room: 1 when it fits, a little smaller down to [FLOOR], or null when even that is too wide (it rolls). */
    fun scaleFor(fullPx: Int, roomPx: Int): Float? = when {
        fullPx <= roomPx -> 1f
        fullPx * FLOOR <= roomPx -> roomPx.toFloat() / fullPx
        else -> null
    }

    /**
     * A song row's second line: "Song · Artist · Album" (the kind only in search). [dropAlbum]: the line was too long for the row even a little
     * smaller, so the album goes whole and the artist stays; a song with no artist keeps its album.
     */
    fun songLine(kind: String?, artist: String, album: String, dropAlbum: Boolean = false): String =
        (kind?.let { "$it · " } ?: "") + when {
            artist.isEmpty() -> album
            album.isEmpty() || dropAlbum -> artist
            else -> "$artist · $album"
        }
}

/**
 * One line that is never cut: shrunk in the drawing (a layer's scale, so a list row doesn't compose again for it) or rolled by the marquee.
 * [onTooLong] is called (during layout) when the line would roll. The marquee is only there on a line that rolls (24 Dec, 4i2): each one keeps a layer,
 * records its words into it and starts a coroutine, and nearly every line of a list fits. It sits under the measuring.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun Modifier.noCutLine(words: Any, align: TextAlign, onTooLong: (() -> Unit)? = null): Modifier {
    // (asked again for other words: a song row that dropped its album fits)
    val rolls = remember(words) { mutableStateOf(false) }
    val line = this.layout { m, c ->
        if (!c.hasBoundedWidth) {
            val p = m.measure(c)
            return@layout layout(p.width, p.height) { p.place(0, 0) }
        }
        val full = m.maxIntrinsicWidth(Constraints.Infinity)
        val s = NoCut.scaleFor(full, c.maxWidth)
        if (s == null || s == 1f) {
            if (s == null) { onTooLong?.invoke(); rolls.value = true }
            val p = m.measure(c)
            layout(p.width, p.height) { p.place(0, 0) }
        } else {
            // the words at their full width (so the marquee has nothing to roll), drawn a little smaller to fit
            val p = m.measure(Constraints(0, full, c.minHeight, c.maxHeight))
            val seen = full * s
            val w = c.constrainWidth(ceil(seen).toInt())
            val x = when (align) { TextAlign.Center -> (w - seen) / 2f; TextAlign.End, TextAlign.Right -> w - seen; else -> 0f }
            layout(w, c.constrainHeight(p.height)) {
                p.placeWithLayer(x.roundToInt(), 0) { scaleX = s; scaleY = s; transformOrigin = TransformOrigin(0f, .5f) }
            }
        }
    }
    // rolls only while the words are wider than the box; a long pause at each end so a row isn't always moving
    return if (!rolls.value) line else line.basicMarquee(iterations = Int.MAX_VALUE, initialDelayMillis = 1500, repeatDelayMillis = 2500, velocity = 30.dp)
}

/** [style] a step smaller (the floor size), line height with it. */
internal fun TextStyle.atFloor(): TextStyle = copy(
    fontSize = if (fontSize.isSp) fontSize * NoCut.FLOOR else fontSize,
    lineHeight = if (lineHeight.isSp) lineHeight * NoCut.FLOOR else lineHeight,
)

/**
 * How much smaller the letters must be for the longest broken word to stand on one line ("Previo/us", "Everyo/ne": 3r5); 1 when no word is broken.
 * Big letters give way down to their usual size, usual ones by the one step of [NoCut.FLOOR]: a word longer than that is left broken.
 */
private fun wordFit(r: androidx.compose.ui.text.TextLayoutResult): Float {
    val t = r.layoutInput.text.text; var fit = 1f
    for (i in 0 until r.lineCount - 1) {
        val e = r.getLineEnd(i)
        if (e !in 1 until t.length || !t[e - 1].isLetter() || !t[e].isLetter()) continue
        var a = e - 1; while (a > 0 && !t[a - 1].isWhitespace()) a--
        var z = e; while (z < t.length - 1 && !t[z + 1].isWhitespace()) z++
        if (z - a > 40) continue
        val wide = (a..z).sumOf { r.getBoundingBox(it).width.toDouble() }.toFloat()
        if (wide > 0f) fit = minOf(fit, (r.size.width - 1f) / wide * .98f)
    }
    return fit.coerceIn(.1f, 1f)
}
private fun smallest(fontScale: Float) = minOf(NoCut.FLOOR, 1f / fontScale)

/** Plain words, never cut: one line shrinks then rolls; [maxLines] over one wraps, steps down once, then takes the lines it needs. */
@Composable
fun NoCutText(text: String, modifier: Modifier = Modifier, style: TextStyle, maxLines: Int = 1, onTooLong: (() -> Unit)? = null,
              /** a colour that moves, read only where the words are drawn */ colour: androidx.compose.ui.graphics.ColorProducer? = null) {
    if (maxLines == 1) {
        BasicText(text, modifier.noCutLine(text, style.textAlign, onTooLong), style = style, maxLines = 1, softWrap = false, overflow = TextOverflow.Clip, color = colour)
        return
    }
    // (tried again at full size on another screen: a phone unfolded kept the small letters of its narrow side, 24 Dec)
    val room = androidx.compose.ui.platform.LocalConfiguration.current
    var step by remember(text, room.screenWidthDp, room.fontScale) { mutableIntStateOf(0) }
    var whole by remember(text, room.screenWidthDp, room.fontScale) { mutableFloatStateOf(1f) }
    BasicText(
        text, modifier, style = (if (step >= 1) style.atFloor() else style).let { if (whole < 1f) it.copy(fontSize = it.fontSize * whole, lineHeight = if (it.lineHeight.isSp) it.lineHeight * whole else it.lineHeight) else it },
        maxLines = if (step >= 2) Int.MAX_VALUE else maxLines, overflow = TextOverflow.Clip, color = colour,
        onTextLayout = { r ->
            // (again when it was not enough: Android enlarges small letters more than big ones, so half the size is not half the width)
            val least = smallest(room.fontScale); val fit = if (whole > least) wordFit(r) else 1f
            if (fit < 1f) whole = maxOf(least, whole * fit) else if (r.hasVisualOverflow && step < 2) step++
        },
    )
}

/** As [NoCutText], for words with styled parts (a title's italic last word). */
@Composable
fun NoCutText(text: AnnotatedString, modifier: Modifier = Modifier, style: TextStyle, maxLines: Int = 1, onTooLong: (() -> Unit)? = null,
              /** a colour that moves, read only where the words are drawn */ colour: androidx.compose.ui.graphics.ColorProducer? = null) {
    if (maxLines == 1) {
        BasicText(text, modifier.noCutLine(text, style.textAlign, onTooLong), style = style, maxLines = 1, softWrap = false, overflow = TextOverflow.Clip, color = colour)
        return
    }
    // (tried again at full size on another screen: a phone unfolded kept the small letters of its narrow side, 24 Dec)
    val room = androidx.compose.ui.platform.LocalConfiguration.current
    var step by remember(text, room.screenWidthDp, room.fontScale) { mutableIntStateOf(0) }
    var whole by remember(text, room.screenWidthDp, room.fontScale) { mutableFloatStateOf(1f) }
    BasicText(
        text, modifier, style = (if (step >= 1) style.atFloor() else style).let { if (whole < 1f) it.copy(fontSize = it.fontSize * whole, lineHeight = if (it.lineHeight.isSp) it.lineHeight * whole else it.lineHeight) else it },
        maxLines = if (step >= 2) Int.MAX_VALUE else maxLines, overflow = TextOverflow.Clip, color = colour,
        onTextLayout = { r ->
            // (again when it was not enough: Android enlarges small letters more than big ones, so half the size is not half the width)
            val least = smallest(room.fontScale); val fit = if (whole > least) wordFit(r) else 1f
            if (fit < 1f) whole = maxOf(least, whole * fit) else if (r.hasVisualOverflow && step < 2) step++
        },
    )
}

/** Words for a wait ("Finding stations") with three dots that pulse after them, never a "…" (owner: no cut-off look anywhere). As the web's .busy-dots. */
@Composable
fun BusyLine(words: String, color: androidx.compose.ui.graphics.Color = LocalScheme.current.onBg, modifier: Modifier = Modifier, ipod: Float = 13f) {
    val t = androidx.compose.animation.core.rememberInfiniteTransition(label = "busy")
    // (read only where the dots are drawn: read here, the words were composed again in every frame of every wait, 4t4)
    val p = t.animateFloat(0f, 1f, androidx.compose.animation.core.infiniteRepeatable(androidx.compose.animation.core.tween(1200, easing = androidx.compose.animation.core.LinearEasing)), label = "dots")
    androidx.compose.foundation.layout.Row(modifier.busyWords(words), verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
        KitTxt(words.trimEnd('…', '.', ' '), if (ipod >= 16f) KitStyle.BODY else KitStyle.SMALL, ipod = ipod, color = color)
        androidx.compose.foundation.layout.Spacer(Modifier.width(4.dp))
        for (i in 0..2) {
            androidx.compose.foundation.layout.Box(Modifier.padding(horizontal = 1.5.dp).size(3.dp).graphicsLayer {
                // each dot lights up in turn, a fifth of the beat after the one before
                val ph = (p.value - i * .17f + 1f) % 1f
                val k = if (ph < .4f) 1f - kotlin.math.abs(ph - .2f) / .2f else 0f
                alpha = .25f + .75f * k; translationY = -2f * density * k
            }
                .background(color, androidx.compose.foundation.shape.CircleShape))
        }
    }
}

private fun Modifier.busyWords(words: String) = this.then(androidx.compose.ui.Modifier.semantics(mergeDescendants = true) { contentDescription = words.trimEnd('…', '.', ' ') })
