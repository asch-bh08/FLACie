package com.ipodemu.player

import com.ipodemu.library.DownloadStage
import com.ipodemu.library.offline.KeepStatus

/**
 * The one motion language of both apps (owner, 10 Dec night: "…"):
 * the web's --m-spring (cubic-bezier(.34,1.4,.64,1): overshoots a touch, then settles), --m-ease (cubic-bezier(.2,.8,.2,1)) and quick exits.
 * Plain numbers and rules only, so they are unit-tested (MotionSpecTest); the Compose specs that use them are in Motion.kt.
 */
object Moves {
    /** The spring: a small overshoot, then rest (Compose spring(dampingRatio, stiffness); StiffnessMediumLow is 400). */
    const val SPRING_DAMPING = 0.62f
    const val SPRING_STIFFNESS = 400f
    /** The ease, for things that grow or fill (a progress bar, a width), from the set web and phone share (design/tokens.json, 3r6). */
    const val EASE_MS = KitTokens.MOTION_PAGE_MS
    /** Things that go away go quickly. */
    const val EXIT_MS = KitTokens.MOTION_QUICK_MS

    /** Only the first [STAGGER_CAP] things of a screen come in one after another, 40 ms apart (owner, 13 Dec, motion pick 4A); any after that
     *  come with the last, all within [STAGGER_TOTAL_MS]. */
    const val STAGGER_CAP = 12
    const val STAGGER_TOTAL_MS = 440

    /** When the [index]th row or card of a screen starts coming in (0 at once); none at all with animations off. */
    fun staggerDelay(index: Int, motion: Boolean = true): Int = Cascade.LIST.delay(index, motion)

    /** A duration, or 0 with animations off (the system's Remove animations, battery saver, or the app's own switch: Tweaks.motionOn). */
    fun ms(ms: Int, motion: Boolean): Int = if (motion) ms else 0
}

/** Where a download button is: one button that changes width and colour through these (the upload-button idea: drop, fill, tick, done). */
enum class MorphPhase { IDLE, SEARCHING, PROGRESS, DONE, FAILED }

/** What the button shows in a phase: how much of it is filled ([fill] 0..1) and how strongly ([fillAlpha]; 0 at rest, so a button at rest looks as it always has). */
data class MorphLook(val fill: Float, val fillAlpha: Float)

object DownloadMorph {
    /** A song's download (the server's stages). */
    fun of(stage: DownloadStage?): MorphPhase = when (stage) {
        null -> MorphPhase.IDLE
        DownloadStage.REQUESTED, DownloadStage.SEARCHING -> MorphPhase.SEARCHING
        DownloadStage.DOWNLOADING, DownloadStage.IMPORTING, DownloadStage.SCANNING -> MorphPhase.PROGRESS
        DownloadStage.DONE -> MorphPhase.DONE
        DownloadStage.FAILED -> MorphPhase.FAILED
    }

    /** An album's or a playlist's Save offline button. */
    fun of(kind: KeepStatus.Kind, done: Int): MorphPhase = when (kind) {
        KeepStatus.Kind.BUSY -> if (done > 0) MorphPhase.PROGRESS else MorphPhase.SEARCHING
        KeepStatus.Kind.DONE -> MorphPhase.DONE
        KeepStatus.Kind.FAILED -> MorphPhase.FAILED
        KeepStatus.Kind.NONE, KeepStatus.Kind.UNAVAILABLE -> MorphPhase.IDLE
    }

    /** The fill while it works: a sliver while searching, then the share done (never less than the sliver); at rest none. */
    fun look(phase: MorphPhase, done: Int = 0, total: Int = 0): MorphLook = when (phase) {
        MorphPhase.SEARCHING -> MorphLook(SLIVER, WORKING_ALPHA)
        MorphPhase.PROGRESS -> MorphLook(if (total > 0) (done.toFloat() / total).coerceIn(SLIVER, 1f) else SLIVER, WORKING_ALPHA)
        // done: the fill has run to the end and faded, so the finished button is the plain finished button
        MorphPhase.DONE -> MorphLook(1f, 0f)
        MorphPhase.IDLE, MorphPhase.FAILED -> MorphLook(0f, 0f)
    }

    /** It pops (and the fill sweeps to the end) only when work finishes in front of you, not when a page opens on something long done. */
    fun finishes(from: MorphPhase?, to: MorphPhase): Boolean = to == MorphPhase.DONE && (from == MorphPhase.SEARCHING || from == MorphPhase.PROGRESS)

    const val SLIVER = 0.06f
    const val WORKING_ALPHA = 0.22f
}

/** The burst round a heart as it is liked: [n] dots thrown out from its middle, evenly round. Pure, so the shape is tested. */
object LikeBurst {
    /** The dots' angles in radians, the first straight up. */
    fun angles(n: Int = 8): List<Double> = List(n) { i -> -Math.PI / 2 + i * 2 * Math.PI / n }
    /** How far out (as a share of the heart's size) and how big each dot is, [t] 0..1 through the burst; nothing is left at the end. */
    fun radius(t: Float): Float = 0.45f + 0.5f * t
    fun dot(t: Float): Float = 0.08f * (1f - t).coerceIn(0f, 1f)
}

/** The open curve of the 13 Dec picks, the mockup's cubic-bezier(.2,1.15,.3,1): quick, a slight overshoot, then rest. */
val OpenEase = androidx.compose.animation.core.CubicBezierEasing(0.2f, 1.15f, 0.3f, 1f)

/**
 * Things coming in one after another: the [index]th waits [startMs] + [stepMs] each, the first [cap] only (the rest come with the last); each rises
 * [riseDp] or slides [slideDp] sideways, from see-through. None wait with animations off.
 */
data class Cascade(val startMs: Int, val stepMs: Int, val cap: Int, val riseDp: Float = 0f, val slideDp: Float = 0f) {
    fun delay(index: Int, motion: Boolean = true): Int = if (!motion) 0 else startMs + index.coerceIn(0, cap - 1) * stepMs

    companion object {
        /** A page's rows as it opens (owner, 13 Dec, motion pick 4A): +14 dp, 40 ms apart, the first 12. */
        val LIST = Cascade(0, 40, 12, riseDp = 14f)
        /** An album page's songs once its cover has flown in (pick 2B): +26 dp, 70 ms apart from 300 ms. */
        val AFTER_FLIGHT = Cascade(300, 70, 12, riseDp = 26f)
        /** A menu's rows close behind its unrolling edge (owner, 16 Dec, pick B): 10 dp from that edge, 22 ms apart, all in by 0.4 s however long the menu
         *  (owner, 15 Dec: it must not open half empty). As the web's m-item. */
        val MENU = Cascade(30, 22, 9, riseDp = 10f)

        /** When a page's rows count from: now on a page opened, none on one come Back to (pick 4A: only on its first appearance). */
        fun since(back: Boolean, now: Long): Long? = if (back) null else now
    }
}

/** A rectangle as plain numbers (pixels), so the flights are unit-tested. */
data class Edges(val left: Float, val top: Float, val right: Float, val bottom: Float) {
    val width get() = right - left
    val height get() = bottom - top
    /** [t] of the way to [to]; past 1 (the curve's overshoot) it goes a little beyond. */
    fun lerp(to: Edges, t: Float) = Edges(left + (to.left - left) * t, top + (to.top - top) * t, right + (to.right - right) * t, bottom + (to.bottom - bottom) * t)
}

/**
 * Now Playing grows out of the mini player that was tapped (owner, 13 Dec, motion pick 1B): its edges go from the bar's to the screen's, the bar's
 * rounded corners squaring off, while the page behind sinks to 92%, dims under a 55% scrim and blurs (Android 12 and up). Closing is the reverse.
 */
object NpReveal {
    const val OPEN_MS = 600
    const val CLOSE_MS = 520
    const val SINK = 0.92f
    const val SCRIM = 0.55f
    const val BLUR_DP = 16f

    /** Where Now Playing's edges are [p] of the way open; with no bar on screen it grows from a band [bandPx] tall along the bottom. */
    fun edges(bar: Edges?, screen: Edges, p: Float, bandPx: Float): Edges =
        (bar ?: Edges(screen.left, screen.bottom - bandPx, screen.right, screen.bottom)).lerp(screen, p)
    fun corner(p: Float, fromPx: Float) = fromPx * (1f - p.coerceIn(0f, 1f))
    fun sinkScale(p: Float) = 1f - (1f - SINK) * p.coerceIn(0f, 1f)
    fun scrim(p: Float) = SCRIM * p.coerceIn(0f, 1f)
    /** The blur needs RenderEffect (Android 12, API 31); older phones keep the sink and the scrim. */
    fun blurs(sdk: Int) = sdk >= 31
}

/** A cover flying from where it was tapped to the page it opens (owner, 13 Dec, motion pick 2B). */
object CoverFly {
    const val MS = 650
    /** The small cover growing back into Now Playing's big one: about as long as the pages take to slide (3t4). */
    const val PLAYER_MS = 380
    /** A flight nothing lands within this long is dropped (the page has no cover to land on). */
    const val GIVE_UP_MS = 500L
    /**
     * How much of a playlist's four-cover collage shows over the flying cover at [p] (3c8): none for the first quarter, all by 85%, so the card's one
     * cover is plainly what left and the collage is plainly what lands. On the way home ([back]) the other way round.
     */
    fun mosaicAlpha(p: Float, back: Boolean): Float { val a = ((p - .25f) / .6f).coerceIn(0f, 1f); return if (back) 1f - a else a }
}

/**
 * A menu unrolling from the button that opened it (owner, 16 Dec, pick B, as the web's m-unfold): its edge runs from the button's side to its far end and
 * back as it closes. Upwards for a sheet at the foot of the screen, or when the button is below it.
 */
object Unfold {
    const val OPEN_MS = 380
    const val CLOSE_MS = 200
    const val ROW_MS = 180
    /** A tap this recent opened the menu; an older one (or none: a D-pad) did not. */
    const val FRESH_MS = 700L
    fun fresh(tapAt: Long, now: Long) = tapAt > 0L && now - tapAt in 0..FRESH_MS
    /** What shows of a menu [w] by [h] when it is [u] of the way out. */
    fun window(u: Float, up: Boolean, w: Float, h: Float): Edges = h.times(u.coerceIn(0f, 1f)).let { if (up) Edges(0f, h - it, w, h) else Edges(0f, 0f, w, it) }
    fun up(tapY: Float?, top: Float, h: Float, screenH: Float, foot: Float): Boolean = top + h > screenH - foot || (tapY != null && tapY > top + h / 2)
}

/**
 * Now Playing pulled down by a finger (owner, 16 Dec, 1u3: "…"): it shrinks into the bar little by
 * little; let go past a third of the way (or flicked) it goes on into the bar with a small bounce, sooner and it springs back open. As the web's pull.
 */
object NpPull {
    const val MS = 420
    /** How far into the bar a pull of [dy] is, on a screen [h] tall. */
    fun at(dy: Float, h: Float) = if (h <= 0f) 0f else (dy / (h * .7f)).coerceIn(0f, 1f)
    /** Let go at [p] with the finger going down at [v] px a second: into the bar, or back open. */
    fun goes(p: Float, v: Float) = p > 1f / 3 && v > -1200f || p > .04f && v > 1200f
    /** The let-go's curve: a little past the end, then rest. */
    fun bounce(k: Float): Float { val m = k - 1f; return 1f + 2.2f * m * m * m + 1.2f * m * m }
    /** How much of the player's own ground has come over its words, so what is squashed into the bar is only its colour. */
    fun cover(p: Float) = (p * 1.4f).coerceIn(0f, 1f)
    /** The player itself fades into the bar over the last of the way. */
    fun alpha(p: Float) = (1f - (p - .85f) * 6f).coerceIn(0f, 1f)
}
