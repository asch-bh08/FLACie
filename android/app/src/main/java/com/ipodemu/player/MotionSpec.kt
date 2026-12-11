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

    /** Only the first [STAGGER_CAP] things of a screen come in one after another, all within [STAGGER_TOTAL_MS]; any after that come with the last. */
    const val STAGGER_CAP = 16
    const val STAGGER_TOTAL_MS = 350
    private const val STEP_MS = STAGGER_TOTAL_MS / (STAGGER_CAP - 1)

    /** When the [index]th row or card of a screen starts coming in (0 at once); none at all with animations off. */
    fun staggerDelay(index: Int, motion: Boolean = true): Int =
        if (!motion || index <= 0) 0 else minOf(index, STAGGER_CAP - 1) * STEP_MS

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
