package com.ipodemu.fit

import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.text.TextLayoutResult

/**
 * The checks of the phone fit check (owner, 20 Dec, 3g6/3g7: "…"), on the screen reader's tree of one drawn page.
 * Each problem is one line "…", the same shape as the web fit tool's (ipodsync/tools/fit/fit.mjs):
 *   cut-off     words cut short: they run past their own box (an ellipsis, or clipped), or a literal "…"
 *   cut         a button only partly drawn: its box is cut by the box around it (not a list, which scrolls it clear)
 *   outside     a button or words reach past the screen's side, or below its foot outside anything that scrolls
 *   small-tap   a button smaller than 48 x 48 dp (Android's own minimum for a finger)
 *   overlap     two buttons on top of each other (neither inside the other), or two texts of one parent (4t2)
 *   squashed    a button with words squeezed to zero width or height by its neighbours
 *   rolls       a button's word squeezed so it has to scroll sideways (the marquee)
 *   small-tap   a button under 44 dp whose 48 dp touch area runs into another button (Compose stretches it otherwise)
 *   broken      a button's word broken in two, for want of width
 *   under-bar   a button or words under the player bar or the tabs, outside anything that scrolls
 */
@OptIn(androidx.compose.ui.ExperimentalComposeUiApi::class)
object PhoneFit {
    /** 44 dp: the usual finger minimum (Apple's 44 pt, the web's 44 px target size); Android's own guide says 48. */
    const val MIN_TAP_DP = 44f
    var DEBUG = System.getenv("FIT_DEBUG") == "1"

    class Ctx(val page: String, val density: Float, val widthPx: Float, val heightPx: Float)

    /** [only]: a menu or pop-up over a page, whose own parts alone count (the page under it stays in the tree). */
    fun check(roots: List<SemanticsNode>, c: Ctx, only: Set<Int>? = null): List<String> {
        val out = LinkedHashSet<String>()
        for (root in roots) {
            val all = ArrayList<SemanticsNode>(); collect(root, all); if (only != null) all.retainAll { it.id in only }
            val shown = all.filter { visible(it) }
            // a button with words squeezed to nothing by its neighbours (the toast's Undo at 0 dp wide, owner 20 Dec, 3j0)
            for (n in all) if (isClickable(n) && text(n) != null && (n.size.width < 2f * c.density || n.size.height < 2f * c.density) && ancestors(n).all { it.size.width >= 2f * c.density && it.size.height >= 2f * c.density })
                out += "squashed | ${c.page} | ${name(n)} is squeezed to nothing (${(n.size.width / c.density).toInt()} x ${(n.size.height / c.density).toInt()} dp)"
            val clickable = shown.filter { isClickable(it) }
            val bars = shown.filter { isBar(it) }.map { it.boundsInRoot }
            for (n in shown) {
                val what = name(n)
                // words cut short
                text(n)?.let { t ->
                    if (only == null && (t.trimEnd().endsWith("…") || t.trimEnd().endsWith("...")))   // (in a menu "Rate…" is a row that opens another one, not a cut word)
                        out += "cut-off | ${c.page} | \"${t.take(40)}\" ends in …"
                    else layout(n)?.let { r ->
                        // wider than its box, an ellipsis, or more than 3 dp taller than its box (a line height a touch under the font's own is not a cut)
                        val tall = r.multiParagraph.height - r.size.height
                        // the widest drawn line against the box (a one-line text is laid out on an endless line, so didOverflowWidth is always true there)
                        val wide = (0 until r.lineCount).maxOfOrNull { r.getLineRight(it) - r.getLineLeft(it) }?.let { it - r.size.width } ?: 0f
                        // words wider than the space they get roll sideways (the marquee) - fine for a long song title, but a
                        // button's word must never need to ("Und" for Undo, owner 20 Dec, 3j0)
                        val rolls = r.size.width - n.size.width
                        // (inside the marquee the words keep their whole width and are cut around them: what is seen of them counts, 26 Dec: "Hum or sin")
                        val seen = n.boundsInRoot.width; val drawn = r.size.width * drawnScale(n).first
                        if (rolls <= 1.5f * c.density && t.length <= 18 && drawn - seen > 2f * c.density && n.boundsInRoot.left >= 0f && n.boundsInRoot.right < c.widthPx - 1f
                            && ancestors(n).take(2).any { isClickable(it) && it.config.getOrNull(SemanticsProperties.Role) == androidx.compose.ui.semantics.Role.Button }
                            && ancestors(n).none { it.config.getOrNull(SemanticsProperties.HorizontalScrollAxisRange) != null })
                            out += "rolls | ${c.page} | \"${t.take(40)}\" is cut by its button (${(seen / c.density).toInt()} of ${(drawn / c.density).toInt()} dp)"
                        // a small caption in capitals under a number never rolls either ("KHZ RAT" on the Info page, 26 Dec)
                        if (t.length <= 12 && t == t.uppercase() && t.any { it.isLetter() } && drawn - seen > 2f * c.density && n.boundsInRoot.left >= 0f && n.boundsInRoot.right < c.widthPx - 1f
                            && ancestors(n).none { isClickable(it) || it.config.getOrNull(SemanticsProperties.HorizontalScrollAxisRange) != null })
                            out += "rolls | ${c.page} | caption \"${t.take(40)}\" is cut (${(seen / c.density).toInt()} of ${(drawn / c.density).toInt()} dp)"
                        if (rolls > 1.5f * c.density && (isClickable(n) || ancestors(n).take(2).any { isClickable(it) }))
                            out += "rolls | ${c.page} | \"${t.take(40)}\" is squeezed and has to scroll (${(n.size.width / c.density).toInt()} of ${(r.size.width / c.density).toInt()} dp)"
                        // a button's word broken in two ("playlis/t" at the biggest letters, 26 Dec)
                        if (isClickable(n) || ancestors(n).take(2).any { isClickable(it) }) for (i in 0 until r.lineCount - 1) { val e = r.getLineEnd(i); if (e in 1 until t.length && t[e - 1].isLetter() && t[e].isLetter()) out += "broken | ${c.page} | \"${t.take(40)}\" breaks in the middle of a word, ${(n.size.width / c.density).toInt()} dp wide" }
                        if (wide > 1.5f * c.density || (r.lineCount > 0 && r.isLineEllipsized(r.lineCount - 1)) || tall > 3 * c.density)
                            out += "cut-off | ${c.page} | \"${t.take(40)}\" runs past its box" + (if (DEBUG) " [wide ${wide / c.density} ell ${r.lineCount > 0 && r.isLineEllipsized(r.lineCount - 1)} tall ${tall / c.density} box ${r.size} para ${r.multiParagraph.width}x${r.multiParagraph.height}]" else "")
                    }
                }
                // (as it is drawn: a row near the foot of the screen is a little smaller there, round its middle; its moved left edge plus its whole width
                // read as past the side, 25 Dec)
                val (sx, sy) = drawnScale(n)
                val full = Rect(n.positionInRoot.x, n.positionInRoot.y, n.positionInRoot.x + n.size.width * sx, n.positionInRoot.y + n.size.height * sy)
                val scrollsX = ancestors(n).any { it.config.getOrNull(SemanticsProperties.HorizontalScrollAxisRange) != null }
                val scrollsY = ancestors(n).any { it.config.getOrNull(SemanticsProperties.VerticalScrollAxisRange) != null }
                if (what.isNotEmpty() && (isClickable(n) || text(n) != null)) {
                    if (isClickable(n) && !scrollsX && (full.left < -1f || full.right > c.widthPx + 1f)) out += "outside | ${c.page} | $what reaches past the screen's side${where(n, full, c)}"
                    if (isClickable(n) && !scrollsY && full.bottom > c.heightPx + 1f) out += "outside | ${c.page} | $what goes below the screen"
                    if (!scrollsY && !floating(n) && !isBar(n) && ancestors(n).none { isBar(it) } && bars.any { b -> overlapArea(n.boundsInRoot, b) > 0.3f * area(n.boundsInRoot) })
                        out += "under-bar | ${c.page} | $what is under the player bar or the tabs"
                }
                if (isClickable(n)) {
                    if (!scrollsX && !scrollsY && (n.boundsInRoot.width < n.size.width - 2f || n.boundsInRoot.height < n.size.height - 2f)) out += "cut | ${c.page} | $what is only partly drawn"
                    val minPx = MIN_TAP_DP * c.density - 1f
                    // Compose stretches a small button's touch to 48 dp around it by itself, so it only misses taps where that
                    // stretch runs into another button (the neighbour takes them): those are the ones worth fixing
                    if (!isField(n) && !isRailLetter(n) && (n.size.width < minPx || n.size.height < minPx)) {
                        // (40 dp and more is a whole finger already: it only loses taps where the other one lies over the button itself, 26 Dec)
                        val b = n.boundsInRoot; val half = if (n.size.width >= 40f * c.density - 1f && n.size.height >= 40f * c.density - 1f) 0f else 24f * c.density
                        val reach = Rect(minOf(b.left, b.center.x - half), minOf(b.top, b.center.y - half), maxOf(b.right, b.center.x + half), maxOf(b.bottom, b.center.y + half))
                        // (a floating note drawn OVER the button covers it for its few seconds: that is the note's place, not a neighbour taking its taps)
                        val crowd = clickable.firstOrNull { o -> o.id != n.id && !isAncestor(o, n) && !isAncestor(n, o) && overlapArea(reach, o.boundsInRoot) > (4 * c.density) * (4 * c.density)
                            // (and one drawn under it takes nothing from it: the finger meets the upper one first; the signal chip's reach under Shuffle, 26 Dec)
                            && !(half == 0f && clickable.indexOf(o) < clickable.indexOf(n))
                            && !(floating(o) && !floating(n) && overlapArea(b, o.boundsInRoot) > 0f)
                            && !(closes(n) && (closes(o) || scroller(o) != scroller(n))) }   // (a menu's handle: beside its own X, or over rows that scroll away under it)
                        if (crowd != null) out += "small-tap | ${c.page} | $what (${(n.size.width / c.density).toInt()} x ${(n.size.height / c.density).toInt()} dp) next to ${name(crowd)}"
                    }
                }
            }
            val said = shown.filter { text(it) != null && !floating(it) && !rolls(it) && !reaches(it, c.density) }.map { val b = it.boundsInRoot; PhoneSizes.Unit(name(it), it.parent?.id ?: -1, "text", Rect(b.left / c.density, b.top / c.density, b.right / c.density, b.bottom / c.density)) }
            for (o in PhoneSizes.overWords(said)) out += "overlap | ${c.page} | $o"
            for (i in clickable.indices) for (j in i + 1 until clickable.size) {
                val a = clickable[i]; val b = clickable[j]
                if (closes(a) && closes(b)) continue   // (the handle and the X in it do the same)
                if (isAncestor(a, b) || isAncestor(b, a) || isField(a) || isField(b) || floating(a) || floating(b)) continue
                // a floating button over a list (a list's own Back to the top): the list scrolls its rows out from under it
                if (scroller(a) != scroller(b)) continue
                // rows scrolled mostly out of sight at the screen's edge (still settling in): only what is properly on screen can clash
                if (scroller(a) != null && (a.boundsInRoot.height < .5f * a.size.height || b.boundsInRoot.height < .5f * b.size.height)) continue
                val o = overlapArea(a.boundsInRoot, b.boundsInRoot)
                if (o > 0.15f * minOf(area(a.boundsInRoot), area(b.boundsInRoot)) && o > (8 * c.density) * (8 * c.density)) out += "overlap | ${c.page} | ${name(a)} / ${name(b)}"
            }
        }
        return out.toList()
    }

    // a list builds its next row ahead, below what shows, without placing it: it is not drawn, and its reported place is stale (it showed as the
    // row under the last one on screen sitting on top of it, 21 Dec), so a row and everything in it count only once placed
    // and what the app hides from screen readers on purpose (clearAndSetSemantics: the pages and tabs under the full player) is covered, not shown:
    // the unmerged tree still lists it (the Fold open's covered tab bar showed as cut and under Now Playing's buttons, 21 Dec)
    private fun collect(n: SemanticsNode, into: MutableList<SemanticsNode>) { if (!n.layoutInfo.isPlaced) return; into += n; if (n.config.isClearingSemantics) return; for (k in n.children) collect(k, into) }
    /** How much smaller or bigger than laid out it is drawn, across and down. */
    private fun drawnScale(n: SemanticsNode): Pair<Float, Float> {
        val c = n.layoutInfo.coordinates; if (!c.isAttached || c.size.width == 0 || c.size.height == 0) return 1f to 1f
        val w = c.size.width.toFloat(); val h = c.size.height.toFloat(); val o = c.localToRoot(androidx.compose.ui.geometry.Offset.Zero)
        return (c.localToRoot(androidx.compose.ui.geometry.Offset(w, 0f)).x - o.x) / w to (c.localToRoot(androidx.compose.ui.geometry.Offset(0f, h)).y - o.y) / h
    }
    private fun ancestors(n: SemanticsNode) = generateSequence(n.parent) { it.parent }
    private fun isAncestor(a: SemanticsNode, b: SemanticsNode) = ancestors(b).any { it.id == a.id }
    private fun visible(n: SemanticsNode) = n.boundsInRoot.width > 1f && n.boundsInRoot.height > 1f &&
        n.config.getOrNull(SemanticsProperties.InvisibleToUser) == null && ancestors(n).none { it.config.getOrNull(SemanticsProperties.InvisibleToUser) != null }
    private fun isClickable(n: SemanticsNode) = n.config.getOrNull(SemanticsActions.OnClick) != null && n.config.getOrNull(SemanticsProperties.Disabled) == null
    private fun text(n: SemanticsNode): String? = n.config.getOrNull(SemanticsProperties.Text)?.joinToString(" ") { it.text }?.takeIf { it.isNotBlank() }
    private fun layout(n: SemanticsNode): TextLayoutResult? {
        val act = n.config.getOrNull(SemanticsActions.GetTextLayoutResult)?.action ?: return null
        val got = ArrayList<TextLayoutResult>(); return if (act(got)) got.firstOrNull() else null
    }
    /** The player bar (it opens Now Playing) and the bottom tabs. */
    private fun isBar(n: SemanticsNode): Boolean {
        val label = n.config.getOrNull(SemanticsActions.OnClick)?.label ?: ""
        return label == "Open Now Playing" || n.config.getOrNull(SemanticsProperties.Role) == androidx.compose.ui.semantics.Role.Tab
    }
    fun name(n: SemanticsNode): String {
        val d = n.config.getOrNull(SemanticsProperties.ContentDescription)?.joinToString(" ")
        val t = text(n) ?: n.children.firstNotNullOfOrNull { text(it) }
        val l = n.config.getOrNull(SemanticsActions.OnClick)?.label
        return (d ?: t ?: l ?: "").replace(Regex("\\s+"), " ").trim().take(50).let { if (it.isEmpty()) "" else "\"$it\"" }
    }
    /** Where it stands and in what: the run's lists need a sign-in, this line does not. The numbers are dp, so the same finding at two widths still reads as two. */
    private fun where(n: SemanticsNode, r: Rect, c: Ctx): String {
        fun dp(v: Float) = (v / c.density).toInt()
        val inside = ancestors(n).map { name(it) }.filter { it.isNotEmpty() && it != name(n) }.distinct().take(3).joinToString(" in ")
        val beside = n.parent?.children.orEmpty().filter { it.id != n.id }.map { name(it) }.filter { it.isNotEmpty() }.take(3).joinToString(", ")
        return " (${dp(r.left)}..${dp(r.right)} of ${dp(c.widthPx)} dp, ${dp(r.top)} down; in ${inside.ifEmpty { "nothing named" }}; beside ${beside.ifEmpty { "nothing named" }})"
    }
    private fun scroller(n: SemanticsNode): Int? = ancestors(n).firstOrNull { it.config.getOrNull(SemanticsProperties.VerticalScrollAxisRange) != null || it.config.getOrNull(SemanticsProperties.HorizontalScrollAxisRange) != null }?.id
    /** The smallest box round [inside] that fills most of the screen: a full-screen view (Now Playing) drawn over the page, which is what is checked there. */
    fun screenOf(inside: SemanticsNode, c: Ctx): SemanticsNode = ancestors(inside).firstOrNull { it.boundsInRoot.width * it.boundsInRoot.height >= 0.85f * c.widthPx * c.heightPx } ?: inside
    /** What is in the menu that lies on top: everything drawn from its close X (or its handle) on; nothing when no menu is open. */
    fun menu(roots: List<SemanticsNode>): List<SemanticsNode> {
        val all = roots.flatMap { all(it) }
        fun last(what: String) = all.indexOfLast { visible(it) && isClickable(it) && name(it) == "\"$what\"" }
        val handle = last("Drag to close")
        val from = if (handle > 0 && name(all[handle - 1]) == "\"Close\"") handle - 1 else maxOf(handle, last("Close"))
        return if (from < 0) emptyList() else all.drop(from)
    }
    private fun closes(n: SemanticsNode) = name(n).let { it == "\"Close\"" || it == "\"Drag to close\"" }
    /** The button whose name begins with [what], the topmost of them. */
    fun button(roots: List<SemanticsNode>, what: String): SemanticsNode? = roots.flatMap { all(it) }.lastOrNull { visible(it) && isClickable(it) && name(it).startsWith("\"$what") }
    /** The buttons of a page as [PhoneSizes] wants them: boxes in dp as laid out, those of one parent with the same role and the same sort of face together. */
    fun units(root: SemanticsNode, density: Float): List<PhoneSizes.Unit> = all(root).filter { visible(it) && isClickable(it) && !isField(it) && !floating(it) && !isRailLetter(it) }.map { n ->
        val p = n.positionInRoot; val words = text(n) != null || n.children.any { text(it) != null }
        PhoneSizes.Unit(name(n), n.parent?.id ?: -1, "${n.config.getOrNull(SemanticsProperties.Role)} $words",
            Rect(p.x / density, p.y / density, (p.x + n.size.width) / density, (p.y + n.size.height) / density))
    }
    fun all(root: SemanticsNode): List<SemanticsNode> { val l = ArrayList<SemanticsNode>(); collect(root, l); return l }
    // a toast (a polite live region) floats over the page on purpose, so only its own fit counts, not what it covers
    private fun floating(n: SemanticsNode) = (sequenceOf(n) + ancestors(n)).any { it.config.getOrNull(SemanticsProperties.LiveRegion) != null }
    /** A name too long for its line that rolls by (NoCut): its box is as long as the name, what is drawn stays inside its place. */
    private fun rolls(n: SemanticsNode) = n.layoutInfo.getModifierInfo().any { it.modifier.javaClass.simpleName.contains("Marquee") }
    /** Words with a tap area taller than they are (fingerTall: the artist's reaches up under the title): the box says nothing of where the letters stand. */
    private fun reaches(n: SemanticsNode, density: Float): Boolean {
        if (!isClickable(n)) return false
        val got = ArrayList<androidx.compose.ui.text.TextLayoutResult>(); n.config.getOrNull(androidx.compose.ui.semantics.SemanticsActions.GetTextLayoutResult)?.action?.invoke(got)
        return n.size.height > (got.firstOrNull()?.size?.height ?: return true) + 8 * density
    }
    private fun isField(n: SemanticsNode) = n.config.getOrNull(SemanticsProperties.EditableText) != null
    /** One letter of an A-Z rail: a column of ten or more one-character buttons side by side in one parent. */
    private fun isRailLetter(n: SemanticsNode): Boolean {
        if ((text(n) ?: n.children.firstNotNullOfOrNull { text(it) })?.length?.let { it > 3 } != false) return false
        val sibs = n.parent?.children ?: return false
        return sibs.count { s -> isClickable(s) && ((text(s) ?: s.children.firstNotNullOfOrNull { text(it) })?.length ?: 9) <= 3 } >= 10
    }
    private fun area(r: Rect) = maxOf(0f, r.width) * maxOf(0f, r.height)
    private fun overlapArea(a: Rect, b: Rect): Float { val i = a.intersect(b); return if (i.width <= 0f || i.height <= 0f) 0f else i.width * i.height }
}
