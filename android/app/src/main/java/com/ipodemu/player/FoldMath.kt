package com.ipodemu.player

import kotlin.math.min

/** The numbers of the folding header (4x6, 4n0, drawing K; the web's fold.css and flacie-fold). All in the same unit, dp or px. */
object FoldMath {
    /** The header's height at rest, at least (a long name makes it taller), and the bar it folds into. */
    fun header(width: Float): Float = if (width <= 340f) 272f else 320f
    const val BAR = 64f
    /** Play in the bar, and the name's largest size there (sp). */
    const val BAR_PLAY = 44f; const val BAR_NAME = 20f

    /** How far the header is folded: 0 whole, 1 a bar. [scrolled]: how far the page has gone up; [dist]: what there is to fold. With less motion it is one or the other. */
    fun progress(scrolled: Float, dist: Float, motion: Boolean): Float {
        if (dist <= 0f) return 0f
        val k = (scrolled / dist).coerceIn(0f, 1f)
        return if (motion) k else if (k > .75f) 1f else 0f
    }

    /** The key of the list's last item, which takes the room [rest] says. */
    const val REST = "fold-rest"

    /** What a short list is given at its foot, so that its end is the whole bar: one that scrolled a little, but less than the fold needs, ended with the header
     *  half folded (the web's --fold-rest, 1 Jan). [gone]: how far the list has gone up, null once the header has left it. [end]: where its own last row ends, from
     *  the top of the list, null while that is out of sight: then there is room for the whole fold, so a flick never runs into an end that is about to move.
     *  [room]: how tall the list is. A list that fits its screen gets nothing and stands still. */
    fun rest(gone: Int?, end: Int?, room: Int, dist: Int): Int {
        if (gone == null) return 0
        val range = gone + (end ?: return dist.coerceAtLeast(0)) - room
        return if (range <= 0) 0 else (dist - range).coerceAtLeast(0)
    }

    /** The name's size in the bar, as a part of its size on the cover: never larger than [barSize], and small enough that the name and Play fit
     *  before More and its lines inside the bar. It is scaled, never cut. */
    fun nameScale(size: Float, barSize: Float, words: Float, room: Float, height: Float, bar: Float): Float =
        minOf(1f, barSize / size, if (words > 0f) room / words else 1f, if (height > 0f) (bar - 4f) / height else 1f).coerceAtLeast(0f)

    /** The size of the name on the cover (sp). */
    fun titleSp(chars: Int, width: Float): Float {
        val narrow = width <= 340f
        return if (chars > 34) (if (narrow) 20f else 22f) else if (chars > 22 || narrow) 26f else 30f
    }

    /** How far the lines under the name go down at [k], so the name coming down (by [move] when folded, [height] tall, ending at [scale] of that)
     *  is never drawn over them while they fade; [gap]: the room between the two at rest. */
    fun push(k: Float, move: Float, height: Float, scale: Float, gap: Float): Float = maxOf(0f, k * (move - height * (1f - scale)) - gap)

    /** The shade over the cover as it becomes the bar. */
    fun shade(k: Float): Float = min(k, 1f) * .72f
}
