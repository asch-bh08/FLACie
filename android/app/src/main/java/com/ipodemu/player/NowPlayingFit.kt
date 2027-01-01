package com.ipodemu.player

import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import kotlin.math.max
import kotlin.math.min

/**
 * How the phone's Now Playing fits its screen with nothing to scroll (owner, 10 Nov: on earlier versions his dad had to scroll down to reach the
 * controls and the graphs). Play / pause, previous / next, the seek (the frame of bars round the cover, the visualiser) are always on screen; when
 * the room is short, in this order:
 *  1. the cover shrinks (down to [MIN_COVER]);
 *  2. the frame's bars get a shorter band ([COMPACT_BAND] instead of 22-36 dp), same bar width and spacing, so the graph keeps its detail;
 *  3. the secondary things step aside: the first-run tip, the big title (smaller, then one line), the format and source chips and the
 *     download line, then previous / play / next step down from their big size, then the Lyrics / More / Info / Add row (words only, then
 *     just More beside the heart, whose sheet then lists Lyrics, Up next and Info).
 * Big by default (owner, 26 Nov: "…"): previous / play / next are car-mode big until the screen is too short.
 * Shuffle and repeat sit either side of the time, so the transport row is just the three and the room left and right of the time is used.
 * A phone on its side puts the cover beside the controls ([Layout.SIDE]); a tablet or an unfolded Fold keeps the player and the side panel
 * ([Layout.WIDE]). All sizes are dp; text is measured as its size in sp times the font scale (Android 14 scales big text less, so this errs safe).
 * Pure Kotlin so it is unit tested (NowPlayingFitTest); LivingSleeve reads the [Plan] in a BoxWithConstraints.
 */
object NowPlayingFit {
    enum class Layout { STACKED, SIDE, WIDE }
    enum class Actions { FULL, COMPACT, MORE_ONLY }

    data class Plan(
        val layout: Layout,
        /** the frame (cover and its bars) as laid out: a square of this side */
        val side: Float,
        /** the band of bars round the cover (the graph's height) */
        val band: Float,
        val compactBand: Boolean,
        val titleSp: Float,
        val titleLines: Int,
        /** the quality's chip and the download line under the artist */
        val chips: Boolean,
        /** the first-run "swipe sideways" tip */
        val tip: Boolean,
        val actions: Actions,
        /** previous / play / next at their big size ([PLAY_H]) or a step down ([PLAY_H_TIGHT]) */
        val bigControls: Boolean,
        /** everything but the frame, top to bottom (in [Layout.SIDE], the taller of the two columns) */
        val fixed: Float,
        val height: Float,
        /** the room kept under the controls for the one-line Up next, which the cover leaves free (3g5 / 3k8) */
        val upNextRoom: Float = 0f,
        /** the quality label alone, without the download line: it stays on a short phone too, as on the web (5b0) */
        val label: Boolean = chips,
    ) {
        val cover: Float get() = side - 2 * band
        /** the controls and the frame are all on screen */
        val fits: Boolean get() = fixed + (if (layout == Layout.SIDE) 0f else side) <= height + .5f && side >= MIN_SIDE
        val actionsHeight: Float get() = when (actions) { Actions.FULL -> SLOT_H; Actions.COMPACT -> 44f; Actions.MORE_ONLY -> 0f }
    }

    const val MIN_COVER = 180f
    const val COMPACT_COVER = 140f
    const val MIN_SIDE = 96f
    const val COMPACT_BAND = 16f
    const val WIDE_MIN_W = 600f
    const val WIDE_MIN_H = 480f

    /** Whether a frame [side] dp wide has a cover in it worth showing, once its two bands are off. */
    fun coverShows(side: Float, compact: Boolean): Boolean = side - 2 * (if (compact) COMPACT_BAND.toFloat() else normalBand(side).toFloat()) >= 24f

    /** The band of bars for a frame of this side, as the frame has always drawn it. */
    fun normalBand(side: Float): Float = if (side < 300f) 18f else if (side < 420f) 24f else 30f   // thinner since 28 Nov: the cover has the room

    /** The gap between the cover and its bars: a compact band keeps the bars as long as it can. */
    fun gap(compact: Boolean): Float = if (compact) 5f else 7f

    private data class Step(val compactBand: Boolean, val tip: Boolean, val titleSp: Float, val titleLines: Int, val chips: Boolean, val actions: Actions, val big: Boolean, val minCover: Float)

    // each step is tried in turn; the first whose cover is at least its minCover is the plan
    /** From this width the Now Playing 50/50 switch shows (the Fold open, tablets). */
    const val WIDE_TOGGLE_W = 600f
    /** Room for the 50/50 view: not a phone on its side, which is as wide but so low that Play and the artist fell off the screen (24 Dec, 4g9). */
    fun twoColumns(width: Float, height: Float): Boolean = width >= WIDE_TOGGLE_W && height >= WIDE_MIN_H
    /** The switch's state, shared by the top bar and the layout (read from Prefs.npSideBySide at first use). */
    var sideBySide by androidx.compose.runtime.mutableStateOf<Boolean?>(null)
    private val steps = listOf(
        Step(false, true, 52f, 2, true, Actions.FULL, true, MIN_COVER),
        Step(true, true, 52f, 2, true, Actions.FULL, true, COMPACT_COVER),
        Step(true, false, 52f, 2, true, Actions.FULL, true, COMPACT_COVER),
        Step(true, false, 40f, 2, true, Actions.FULL, true, COMPACT_COVER),
        Step(true, false, 32f, 1, true, Actions.FULL, true, COMPACT_COVER),
        Step(true, false, 32f, 1, false, Actions.FULL, true, COMPACT_COVER),
        Step(true, false, 32f, 1, false, Actions.FULL, false, COMPACT_COVER),
        Step(true, false, 28f, 1, false, Actions.COMPACT, false, COMPACT_COVER),
        Step(true, false, 26f, 1, false, Actions.MORE_ONLY, false, 0f),
    )

    /**
     * [width] and [height] are the whole Now Playing screen (it draws under the system bars), [top] the status bar / cutout inset and [bottom]
     * the navigation bar inset.
     */
    fun plan(width: Float, height: Float, fontScale: Float = 1f, top: Float = 24f, bottom: Float = 24f, sideBySide: Boolean = false): Plan {
        val p = planNoLabel(width, height, fontScale, top, bottom, sideBySide)
        if (p.label || p.layout != Layout.STACKED || !p.fits) return p
        // the label is one quiet line now: it takes free room first, then a little of the cover, never more than leaves the cover its least size
        val need = labelHeight(fontScale.coerceAtLeast(.85f)); val side = min(p.side, height - p.fixed - need)
        return if (side - 2 * p.band >= COMPACT_COVER) p.copy(label = true, side = side, fixed = p.fixed + need) else p
    }

    /** The quality label under the artist: its line and the gap over it. */
    fun labelHeight(fs: Float): Float = 4f + max(22f, line(12f, fs))

    private fun planNoLabel(width: Float, height: Float, fontScale: Float, top: Float, bottom: Float, sideBySide: Boolean): Plan {
        val plain = planWith(width, height, fontScale, top, bottom, sideBySide, 0f)
        if (plain.layout != Layout.STACKED || upNextReserve(height) == 0f) return plain
        // room for the one-line Up next only when the cover alone gives it (3g5 / 3k8): never at the cost of the Lyrics row, the big controls,
        // the chips or a title line (a 360 x 640 phone at big text kept its Lyrics row before, and keeps it)
        val kept = planWith(width, height, fontScale, top, bottom, sideBySide, upNextReserve(height))
        val same = kept.fits && kept.actions == plain.actions && kept.bigControls == plain.bigControls && kept.chips == plain.chips &&
            kept.titleLines == plain.titleLines && kept.tip == plain.tip && kept.cover >= MIN_COVER
        return if (same) kept.copy(upNextRoom = upNextReserve(height)) else plain
    }

    private fun planWith(width: Float, height: Float, fontScale: Float, top: Float, bottom: Float, sideBySide: Boolean, reserve: Float): Plan {
        val fs = fontScale.coerceAtLeast(.85f)
        val layout = when {
            // the 50/50 switch on a wide screen (the Fold open), held either way: the stage (cover, title, controls) on one half and Up next / Lyrics /
            // Info on the other, as the web's player (owner, 4 Dec: "…")
            sideBySide && twoColumns(width, height) -> Layout.WIDE
            // a tablet or the Fold open, held upright, is a tall phone: one column, the cover as big as the height allows (owner, 28 Nov: the cover
            // was too small there, held to half the width beside the panel)
            width >= WIDE_MIN_W && height >= WIDE_MIN_H && width > height -> Layout.WIDE
            width > height -> Layout.SIDE
            else -> Layout.STACKED
        }
        var last: Plan? = null
        for (s in steps) {
            val p = when (layout) {
                Layout.WIDE -> wide(width, height, fs, top, bottom, s)
                Layout.SIDE -> side(width, height, fs, top, bottom, s)
                Layout.STACKED -> stacked(width, height, fs, top, bottom, s, reserve)
            }
            last = p
            // on its side the cover is as big as the height allows whatever the right column holds, so only the column has to fit
            if ((layout == Layout.SIDE || p.cover >= s.minCover) && p.fits) return if (layout == Layout.STACKED) bigger(p, width, height, fs, top, bottom, reserve) else p
        }
        // nothing fits (a split-screen sliver): the most compact plan; the player lets only this case scroll, as a last resort
        return last!!
    }

    /**
     * An upright phone that is short for its width (a 320 x 640, an S22 with three-button navigation): the first plan that fits left the cover
     * small with empty room either side (owner, 30 Nov: "…"). Where it is clearly short of the width, the title, the chips
     * and the tip step aside further, then the row of Lyrics / Info / More gets shorter, while each step still grows the cover by a real amount, until it
     * fills the width; the play row stays big. A tall phone, whose cover already about fills the width, keeps its plan.
     */
    /** From here up a phone is tall: the cover already has its room, and the first-run tip and the full band keep theirs. */
    const val TALL_H = 820f

    private fun bigger(first: Plan, width: Float, height: Float, fs: Float, top: Float, bottom: Float, reserve: Float = 0f): Plan {
        val full = min(width - 16f, COVER_MAX)
        if (first.side >= full - 40f || height >= TALL_H) return first
        var best = first
        var bestStep = Step(first.compactBand, first.tip, first.titleSp, first.titleLines, first.chips, first.actions, first.bigControls, 0f)
        // the title, the chips and the tip step aside while that grows the cover (the play row as the plan has it)
        for (s in steps.filter { it.big == first.bigControls && it.actions == Actions.FULL }) {
            val p = stacked(width, height, fs, top, bottom, s, reserve)
            if (p.fits && p.cover >= COMPACT_COVER && p.side > best.side + .5f) { best = p; bestStep = s }
            if (best.side >= full - 4f) break
        }
        // then the row of Lyrics / Info / More is the shorter row (owner, 30 Nov: "…"); always, once a
        // phone is this short, so a shorter screen never gets the taller row back
        if (best.actions == Actions.FULL) stacked(width, height, fs, top, bottom, bestStep.copy(actions = Actions.COMPACT), reserve).let { if (it.fits) best = it }
        return best
    }

    // ---- the parts' heights ----

    private fun line(sp: Float, fs: Float, k: Float = 1.35f) = sp * k * fs

    /** Now Playing's row of slots: icons only since 28 Nov, so a step shorter than the kit's big slot (60) and the cover has the room. */
    const val SLOT_H = 52f

    /** The bottom strip on a phone: the row of Lyrics / More / Info / Add, above the gesture bar; at [Actions.MORE_ONLY] no row (More is beside
     *  the heart), only the margin over the gesture bar. */
    fun strip(actions: Actions, bottom: Float): Float =
        (if (actions == Actions.MORE_ONLY) 0f else 6f + (if (actions == Actions.FULL) SLOT_H else 44f)) + max(bottom + 10f, 18f)

    fun tipHeight(fs: Float): Float = 2 * line(13f, fs) + 16f

    /** The title, the artist, the quality's chip on the line under it (3t2) and the download line, beside the 52 dp favourite button.
     *  [chip]: the chip without the download line (a wide screen always shows it). */
    fun titleBlock(width: Float, fs: Float, sp: Float, lines: Int, chips: Boolean, chip: Boolean = chips): Float {
        var col = lines * sp * .98f * fs
        val artist = line(16f, fs)
        col += 8f + artist
        if (chip) col += 8f + line(12f, fs) + 8f
        if (chips) col += 8f + line(13f, fs)
        return max(col, 52f)
    }

    fun timeHeight(fs: Float): Float = 2f + line(15f, fs, 1.4f)

    /** The time's row: the time alone (shuffle and repeat are at the ends of the play row since 28 Nov, "oO0Oo"). */
    fun timeRowHeight(fs: Float): Float = timeHeight(fs)

    fun controlsHeight(width: Float, big: Boolean = true): Float = (if (big) PLAY_H else PLAY_H_TIGHT) * controlsScale(width - 28f, big)

    // previous / play / next, big by default (car mode's feel at app scale; the web's .ls-play / .ls-pillbtn are the same), a step down when tight;
    // play is the biggest. Shuffle and repeat are 48 dp rounded squares beside the time
    const val PLAY_W = 112f; const val PLAY_H = 72f; const val PILL_W = 84f; const val PILL_H = 64f
    const val PLAY_W_TIGHT = 88f; const val PLAY_H_TIGHT = 60f; const val PILL_W_TIGHT = 68f; const val PILL_H_TIGHT = 56f
    const val ROUND = 48f
    /** The cover's largest side: an unfolded Fold or a tablet gives it the room (1g-2: it was held to 560 dp, small with space round it). */
    const val COVER_MAX = 760f
    const val GAP = 14f

    /** Previous | play | next with their two gaps, end to end. */
    fun transportW(big: Boolean): Float = if (big) 2 * PILL_W + PLAY_W + 2 * GAP else 2 * PILL_W_TIGHT + PLAY_W_TIGHT + 2 * GAP

    /** How much previous / play / next shrink in a row [room] dp wide: 1 where the three fit, less on a very narrow screen, never under .8. */
    /** On a tall screen the play row and the row of slots grow with the height instead of leaving gaps (owner, 28 Nov): 1 up to 780 dp, rising to
     *  1.25 by 960 dp. Only used where the plan already fits (never on a short or sideways phone). */
    fun heightGrow(screenH: Float): Float = 1f + .25f * ((screenH - 780f) / 180f).coerceIn(0f, 1f)

    /**
     * The room the Up next line would have under the controls, for when it isn't there (repeat one, the queue's end): the play row and the
     * Lyrics / Info / More row grow into it (owner, 6 Dec: "…").
     * [room]: the height measured under the controls as if nothing had grown (the measured gap plus [given] last time), so growing never takes
     * away the room it grew from; 8 dp of it is always left, so the cover never shrinks for it.
     */
    fun freeWithoutUpNext(p: Plan, room: Float): Float =
        if (p.layout != Layout.STACKED || !p.fits) 0f else (room - 8f).coerceIn(0f, 80f)

    /** How much taller previous / play / next get with [free] dp to share (half of it). */
    fun transportTall(free: Float, big: Boolean): Float = (1f + free * .5f / playH(big)).coerceIn(1f, 1.4f)

    /** How much taller the Lyrics / Info / More row gets with [free] dp to share (the other half); [slotH]: its height before growing. */
    fun footGrow(free: Float, slotH: Float = SLOT_H): Float = (1f + free * .5f / slotH).coerceIn(1f, 1.6f)

    /** The height the two rows took for themselves: what [freeWithoutUpNext] adds back next time. */
    fun given(free: Float, big: Boolean, slotH: Float = SLOT_H): Float =
        (transportTall(free, big) - 1f) * playH(big) + (footGrow(free, slotH) - 1f) * slotH

    private fun playH(big: Boolean) = if (big) PLAY_H else PLAY_H_TIGHT

    fun controlsScale(room: Float, big: Boolean = true): Float = (min(room, 520f) / transportW(big)).coerceIn(.8f, 1f)

    private fun gaps(stageH: Float) = if (stageH < 700f) 8f + 10f else 14f + 16f

    private fun frameSide(width: Float, room: Float, cap: Float = 560f) = min(min(width - 16f, room), cap).coerceAtLeast(0f)

    private fun make(layout: Layout, side: Float, s: Step, fixed: Float, height: Float): Plan {
        val band = if (s.compactBand) COMPACT_BAND else normalBand(side)
        return Plan(layout, side, band, s.compactBand, s.titleSp, s.titleLines, s.chips, s.tip, s.actions, s.big, fixed, height)
    }

    /** The one-line Up next (SleeveUpNextPeek slim, about 32-36 dp, and the room over the 28 dp it needs before it shows). */
    const val UPNEXT_SLIM = 44f
    /** What a short phone keeps for that line out of the cover (3g5 / 3k8: an S22 with Samsung's three-button bar and bigger text lost Up next);
     *  a tall phone has the room already and keeps its big cover. */
    fun upNextReserve(height: Float): Float = if (height < TALL_H) UPNEXT_SLIM else 0f

    /** A phone upright: top bar, the frame, the time, the title, the controls; the strip below. */
    private fun stacked(width: Float, height: Float, fs: Float, top: Float, bottom: Float, s: Step, reserve: Float = 0f): Plan {
        val strip = strip(s.actions, bottom) + if (s.tip) tipHeight(fs) else 0f
        val stageH = height - strip
        // (an upright phone draws its title at most PHONE_TITLE sp: SleeveTitle)
        val stage = top + 60f + 4f + timeRowHeight(fs) + gaps(stageH) + titleBlock(width, fs, min(s.titleSp, PHONE_TITLE), s.titleLines, s.chips) + controlsHeight(width, s.big) + 12f + 8f
        val fixed = strip + stage + reserve
        return make(Layout.STACKED, frameSide(width, height - fixed, COVER_MAX), s, fixed, height)
    }

    /** The biggest title an upright phone draws (SleeveTitle caps it there; a tablet has the full 52). */
    const val PHONE_TITLE = 34f

    /** A tablet or an unfolded Fold: the player in the left half (up to 520 dp), its own row of actions, and a margin over the gesture bar. */
    private fun wide(width: Float, height: Float, fs: Float, top: Float, bottom: Float, s: Step): Plan {
        // the stage takes 5/9 of the width in the 50/50 view (the cover and buttons were held to half, leaving empty height under them: owner, 4 Dec)
        val w = min(width * 5f / 9f, 640f)
        val actions = (if (height < 700f) 8f else 14f) + (if (s.actions == Actions.FULL) SLOT_H else 44f)
        // (the foot keeps only the gesture bar's room: the 92 dp held back for a mini player left empty space under the buttons; owner, 4 Dec)
        val fixed = top + 60f + 4f + timeRowHeight(fs) + gaps(height) + titleBlock(w, fs, s.titleSp, s.titleLines, s.chips, chip = true) + controlsHeight(w, s.big) + 12f + actions + max(20f, bottom + 12f)
        return make(Layout.WIDE, frameSide(w, height - fixed), s, fixed, height)
    }

    /**
     * A phone on its side: the frame on the left, as tall as the screen allows (up to 45% of its width); on the right the top bar, title, time,
     * controls and, at its foot, the Lyrics / More / Info / Add row; at [Actions.MORE_ONLY] that row goes and More sits beside the heart.
     * The frame's size does not depend on the right column, so its band is compact only when the cover itself is short.
     */
    private fun side(width: Float, height: Float, fs: Float, top: Float, bottom: Float, s: Step): Plan {
        val side = frameSide(width * .45f + 16f, height - top - 8f)
        val colW = width - side - 24f
        val more = s.actions == Actions.MORE_ONLY
        val time = timeRowHeight(fs)
        val foot = if (more) max(bottom, 8f) else strip(s.actions, bottom)
        val right = 60f + titleBlock(colW, fs, s.titleSp, s.titleLines, s.chips) + 8f + time + 8f + controlsHeight(colW, s.big) + 8f + foot
        val compact = side - 2 * normalBand(side) < MIN_COVER
        return make(Layout.SIDE, side, s.copy(compactBand = compact), top + right, height)
    }

    /**
     * The Song info graph's height in a panel [panelH] tall: as before (a third of it, 150 to 230 dp, 280 for Hi-Res) when the whole graph card fits,
     * else as much as leaves its tabs, its name and the graph on screen together, not under 96 dp. The graph draws the same bins at any height.
     */
    fun infoGraphHeight(panelH: Float, fontScale: Float = 1f, hiRes: Boolean = false): Float {
        val hi = if (hiRes) 280f else 230f
        val want = (panelH * .34f).coerceIn(150f, hi)
        // the card's padding, the tabs, the gaps and the title row (serif 28 sp or the 44 dp full-screen button)
        val overhead = 28f + 48f + 10f + max(44f, 28f * 1.3f * fontScale) + 10f
        return if (want + overhead <= panelH) want else (panelH - overhead).coerceIn(96f, want)
    }
}

/** Now Playing's row of quiet actions: Lyrics, Info and More (owner, 28 Nov). Shuffle and Repeat are at the ends of the play row, the smallest
 *  there, previous / next bigger, play the biggest ("oO0Oo"); Add to playlist is in More's sheet. Pure, unit-tested. */
object NowPlayingSlots {
    /** [panelTabs]: the wide view's panel is beside it with its own Lyrics / Visualisers / Info tabs, so only More is left (owner, 21 Dec, 3l0:
     *  "…"). */
    fun of(actions: NowPlayingFit.Actions, panelTabs: Boolean = false): List<String> =
        if (actions == NowPlayingFit.Actions.MORE_ONLY || panelTabs) listOf("more") else listOf("lyrics", "viz", "info", "more")   // owner, 28 Nov: Info back as a button; 10 Dec: the visualisers their own

    /** Never since 28 Nov ("oO0Oo"): shuffle and repeat are at the ends of the play row. */
    fun togglesBesideTime(actions: NowPlayingFit.Actions): Boolean = false
}
