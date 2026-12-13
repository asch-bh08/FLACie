package com.ipodemu.player

import com.ipodemu.library.DownloadStage
import com.ipodemu.library.offline.KeepStatus

/**
 * The one motion language of both apps (owner, 10 Dec night: "I DON'T WANT JUST TRANSITION I want smooth animations ... every page, menu ..."):
 * the web's --m-spring (cubic-bezier(.34,1.4,.64,1): overshoots a touch, then settles), --m-ease (cubic-bezier(.2,.8,.2,1)) and quick exits.
 * Plain numbers and rules only, so they are unit-tested (MotionSpecTest); the Compose specs that use them are in Motion.kt.
 */
object Moves {
    /** The spring: a small overshoot, then rest (Compose spring(dampingRatio, stiffness); StiffnessMediumLow is 400). */
    const val SPRING_DAMPING = 0.62f
    const val SPRING_STIFFNESS = 400f
    /** The ease, for things that grow or fill (a progress bar, a width): ~320 ms. */
    const val EASE_MS = 320
    /** Things that go away go quickly. */
    const val EXIT_MS = 160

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
        /** A menu's items once it has unfolded (pick 3B): 18 dp sideways, 50 ms apart from 120 ms. */
        val MENU = Cascade(120, 50, 12, slideDp = 18f)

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
    /** A flight nothing lands within this long is dropped (the page has no cover to land on). */
    const val GIVE_UP_MS = 500L
}

/** A menu unfolding from the button that opened it (owner, 13 Dec, motion pick 3B): from 15% at the button to full size, then its items slide in. */
object Unfold {
    const val FROM = 0.15f
    /** A tap this recent opened the menu; an older one (or none: a D-pad) did not, and the menu unfolds from its own bottom middle. */
    const val FRESH_MS = 700L
    fun scale(u: Float) = FROM + (1f - FROM) * u
    fun fresh(tapAt: Long, now: Long) = tapAt > 0L && now - tapAt in 0..FRESH_MS
    /** The transform origin, as fractions of the menu's own size (outside 0..1 when the button is outside it, as a ⋯ above a bottom sheet). */
    fun pivot(tapX: Float?, tapY: Float?, left: Float, top: Float, w: Float, h: Float): Pair<Float, Float> =
        if (tapX == null || tapY == null || w <= 0f || h <= 0f) 0.5f to 1f else (tapX - left) / w to (tapY - top) / h
}
