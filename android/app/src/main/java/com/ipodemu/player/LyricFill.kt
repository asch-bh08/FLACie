package com.ipodemu.player

import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText

/** The sums of "Word fill" (3t1, 22 Dec), the same as the web's (flacie.js lyricTick, LyricsWords.Split). */
internal object LyricFill {
    /** The words not sung yet, on the line being sung: the web's #ffffff57. */
    const val WAITING = .34f

    // made once, not per line: a pattern held outside Java's own memory costs 64 KB each time it is built (Track.kt: nonAlnum)
    private val nonSpace = Regex("\\S+")

    /** Where each word of [line] stands in it: split at spaces and nothing else, as the server counts them. */
    fun ranges(line: String): List<IntRange> = nonSpace.findAll(line).map { it.range }.toList()

    /** How full word [i] is at [ms], 0 to 1; [w] is start, end, start, end... With [calm] (no motion) a word lights up at once. */
    fun part(w: LongArray, i: Int, ms: Long, calm: Boolean): Float {
        val a = w[2 * i]; val b = w[2 * i + 1]
        return if (ms <= a) 0f else if (calm || ms >= b) 1f else (ms - a).toFloat() / (b - a)
    }
}

/**
 * The line being sung, each word filling with light from its start to its end on the song's own clock ([position], read once a frame while the line shows and the
 * song plays). Only the drawing runs again, never the layout.
 */
@Composable
internal fun WordFillText(text: String, words: LongArray, position: () -> Long, playing: Boolean, style: TextStyle, modifier: Modifier = Modifier) {
    val ranges = remember(text) { LyricFill.ranges(text) }
    var ms by remember(text) { mutableLongStateOf(position()) }
    var drawn by remember(text) { mutableStateOf<TextLayoutResult?>(null) }
    val calm = !Tweaks.motion
    SeenEffect(playing) {
        if (playing) while (true) withFrameNanos { ms = position() }
        else while (true) { ms = position(); kotlinx.coroutines.delay(250) }
    }
    BasicText(text, modifier.drawWithContent {
        drawContent()
        val r = drawn ?: return@drawWithContent
        if (r.layoutInput.text.text != text) return@drawWithContent
        for ((i, at) in ranges.withIndex()) {
            val k = LyricFill.part(words, i, ms, calm)
            if (k <= 0f) break
            // a word longer than the row is on two: each piece fills in turn with the rest of it
            var from = at.first
            while (from <= at.last) {
                val row = r.getLineForOffset(from); val to = minOf(at.last, r.getLineEnd(row) - 1).coerceAtLeast(from)
                val a = r.getBoundingBox(from); val b = r.getBoundingBox(to)
                val box = Rect(minOf(a.left, b.left), r.getLineTop(row), maxOf(a.right, b.right), r.getLineBottom(row))
                if (k >= 1f) clipRect(box.left, box.top, box.right, box.bottom) { drawText(r, color = Color.White) }
                else {
                    // the light's edge is soft, a tenth of the word wide, as the web's
                    val soft = box.width * .22f; val edge = box.left + (box.width + soft) * k
                    clipRect(box.left, box.top, minOf(box.right, edge), box.bottom) {
                        drawText(r, brush = Brush.horizontalGradient(listOf(Color.White, Color.Transparent), startX = edge - soft, endX = edge))
                    }
                }
                from = to + 1
            }
        }
    }, style = style.copy(color = Color.White.copy(alpha = LyricFill.WAITING)), onTextLayout = { drawn = it })
}
