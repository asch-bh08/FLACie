package com.ipodemu.player

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

/**
 * The numbers behind the owner's animation picks (17 Dec: "…"),
 * the same as the web's moves.css and moves.js. Pure, so they are tested without a screen.
 */
object LivelyRules {
    data class Pose(val scale: Float = 1f, val rise: Float = 0f, val tip: Float = 0f, val alpha: Float = 1f)

    /** 11B, how far a button gives: its edges move about the same few dp whatever its width, so a small one gives more. */
    fun amount(px: Float, widthDp: Float): Float = min(.12f, px * 2 / maxOf(widthDp, 24f))
    /**
     * How small a button goes when pressed (3t3): the shared size, an icon alone a little further, web and phone. A thing wider than a button (a row,
     * a card) dips less, so its edges still move only [PRESS_PX].
     */
    fun press(widthDp: Float): Float = if (widthDp <= ICON_W) KitTokens.PRESS_ICON else maxOf(KitTokens.PRESS, 1f - amount(PRESS_PX, widthDp))
    /** Up to this wide a button is only an icon. */
    const val ICON_W = 60f
    const val PRESS_PX = 4f
    /** 2d8 selecting: what becomes chosen starts this small and springs past full size into place (the web's .9 to 1.06 to 1, moves.js). */
    const val PICK_FROM = .9f
    const val PICK_DAMPING = .42f
    const val PICK_STIFFNESS = 520f
    const val HOVER_PX = 2.5f

    /** 7C, a row coming in at the foot of a list, [inAt] of its own heights past the edge: it tips up into place like a record being flicked through. */
    fun rowTip(inAt: Float): Pose {
        val p = (inAt / 1.3f).coerceIn(0f, 1f)
        return Pose(scale = .92f + .08f * p, rise = 44f * (1 - p), tip = if (p >= 1f) 0f else -52f * (1 - p), alpha = (p / .45f).coerceIn(0f, 1f))
    }

    /** 7C, a page's big cover as the page goes up ([dp] scrolled): it shrinks towards the top left. [Pose.rise] is in parts of its own height. */
    fun coverTuck(dp: Float): Pose { val p = ((dp - 40f) / 340f).coerceIn(0f, 1f); return Pose(scale = 1f - .66f * p, rise = .38f * p) }

    /** 9F, a row that scrolls sideways, [left] of its widths from the front edge: at rest every cover is full size and evenly spaced; a cover shrinks
     *  only as it leaves at the front, to 84% (as the web, 2f0: every cover but the first sat at 84% with the row still, so the gaps looked uneven). */
    fun front(left: Float): Float = 1f - .16f * (.08f - left).coerceIn(0f, 1f)

    /** 2B, Home's dial opening ([p] 0 to 1, already eased): from a dot in the middle, spinning round into place. Degrees in [Pose.tip]. */
    fun dialOpen(p: Float): Pose = Pose(scale = .06f + .94f * p, tip = 300f * (1 - p), alpha = (p / .25f).coerceIn(0f, 1f))

    /** Is a part from [top] to [bottom] between the top of the window and the [foot] of the pages (0: not known yet)? */
    fun inSight(top: Float, bottom: Float, foot: Float): Boolean = bottom > 0f && (foot <= 0f || top < foot)

    /** 8F, the waiting dial's turn at [ms]: faster and faster, once round in 1.15 s. */
    fun waitTurn(ms: Long): Float { val t = (ms % WAIT_MS) / WAIT_MS.toFloat(); return 360f * t * t * (1.6f - .6f * t) }
    const val WAIT_MS = 1150L
    /** Where cover [i] of [n] sits on it, from its middle, for a ring of radius [r]. */
    fun waitSpot(i: Int, n: Int, r: Float, turn: Float): Pair<Float, Float> { val a = (i * 360f / n + turn - 90f) * PI.toFloat() / 180f; return cos(a) * r to sin(a) * r }

    /** 3A: which way the pages go between two tabs: 1 = the new one comes from the right. */
    fun tabWay(from: Int, to: Int): Int = if (from < 0 || to < 0 || from == to) 0 else if (to > from) 1 else -1

    /** 5A, spark [i] of nine at [t] (0 to 1), from the button's middle; [w] and [h] are half its size. Gentler than the mockup, as asked. */
    fun spark(i: Int, t: Float, w: Float, h: Float): Pair<Float, Float> {
        val a = i / 9f * 6.283f - 1.571f + (i * 37 % 10) * .04f; val k = 1f + (i % 3) * .16f
        val e = 1f - (1f - t) * (1f - t); val far = .7f + (k * 1.15f - .7f) * e
        return cos(a) * (min(w, 60f) + 12f) * far to sin(a) * (min(h, 60f) + 12f) * far
    }

    /** 10A, gentler: how a cover leans to a finger at [x], [y] (0 to 1 across it): degrees about the flat and the upright axis. */
    fun lean(x: Float, y: Float, big: Boolean): Pair<Float, Float> { val k = if (big) 8f else 14f; return (.5f - y.coerceIn(0f, 1f)) * k to (x.coerceIn(0f, 1f) - .5f) * k }

    /** 4A, a result knocked out by the search, [t] 0 to 1: sideways, down and turning, alternate ones each way. */
    fun knock(i: Int, t: Float, width: Float): Pose { val side = if (i % 2 == 0) 1 else -1; val e = t * t; return Pose(scale = side * min(width * .6f, 520f) * e, rise = 40f * e, tip = side * 14f * e, alpha = 1f - e) }

    /** The chip dragged down ([dy] of the [way] to the foot): how far along the bar is, and whether letting go makes it the bar (a third of the way). */
    fun chipDrag(dy: Float, way: Float): Float = if (way <= 0f) 0f else (dy / way).coerceIn(0f, 1f)
    /** Where the chip is, [back] of the way home from [by]: a finger that catches it there carries it on from there. */
    fun caught(by: androidx.compose.ui.geometry.Offset, back: Float): androidx.compose.ui.geometry.Offset = by * (1f - back)
    /** How fast the finger was going as it let go (px a second): only the moves of its last 100 ms count, so dragged, held still and let go is no throw. */
    fun throwSpeed(moves: List<Pair<Long, Float>>, upAt: Long): Float {
        val last = moves.filter { upAt - it.first <= 100 }
        return if (last.size < 2) 0f else (last.last().second - last.first().second) / (last.last().first - last.first().first).coerceAtLeast(1) * 1000f
    }
    fun chipLands(p: Float, speed: Float): Boolean = p > 1f / 3 || (p > .06f && speed > 1400f)
}
