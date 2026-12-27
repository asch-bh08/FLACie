package com.ipodemu.player

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.AnimationVector1D
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.unit.IntSize

/**
 * Which grounds lie wholly under another one (4l1, 27 Dec). The app's own ground fills the screen, the one round the player bar lies over it, and Home and
 * every page in a cover's colour paint a third over both: at each step of a scroll the whole screen was painted two or three times, all but the last unseen.
 * While nothing moves a ground now paints only what the one over it leaves open. As soon as anything moves (a page sliding or fading in, Back under a finger,
 * Now Playing opening) every ground is whole again, so nothing looks different: GroundsTest compares the pixels in the real app.
 */
class Grounds {
    /** A page's own ground: whose page it is, and how big. */
    class Of(val page: Any?) { var size by mutableStateOf(IntSize.Zero) }
    private val own = mutableStateListOf<Of>()
    fun add(g: Of) { own.add(g) }
    fun remove(g: Of) { own.remove(g) }

    /** The page on screen's way in (1: there), and the slide between two tabs with the page that leaves by it. */
    var way by mutableStateOf<Animatable<Float, AnimationVector1D>?>(null)
    internal var slide by mutableStateOf<TabSlide.Move?>(null)
    internal var tabs: TabSlide? = null
    /** Where the pages are, from the top of the ground round the player bar. */
    var pages by mutableStateOf(IntSize.Zero)
    /** Nothing slides under a finger and Now Playing is closed. */
    var rests by mutableStateOf<State<Boolean>?>(null)
    val still: Boolean get() = rests?.value == true
    /** The box of the pages and the player, in the app's own ground ([whole]); [framed]: the ground round the player bar fills it. */
    private var app by mutableStateOf<Rect?>(null)
    var whole: LayoutCoordinates? = null
    var framed by mutableStateOf(false)
    fun placed(c: LayoutCoordinates) { app = whole?.takeIf { it.isAttached }?.localBoundingBoxOf(c, clipBounds = false) }
    /** How far Now Playing's own ground reaches past that box, up and down (under the bars of Android); null: the player isn't there, or has no such ground. */
    var player by mutableStateOf<Pair<Float, Float>?>(null)
    /** Now Playing is open and stands still. */
    var open by mutableStateOf<State<Boolean>?>(null)
    /** Now Playing lies over everything: the page, its dimming and the grounds under it are not drawn at all until it moves. */
    val playerCovers: Boolean get() = sparing && player != null && open?.value == true
    /** What of the app's own ground lies under the ones over it now. */
    fun overApp(): Rect? {
        val a = app ?: return null; val p = player
        return if (playerCovers && p != null) Rect(a.left, a.top - p.first, a.right, a.bottom + p.second) else if (sparing && framed && still) a else null
    }
    /** The page [top] is in its place and paints all of its ground itself. */
    fun pageCovers(top: Any): Boolean = sparing && way?.value == 1f && slide.let { it == null || it.way == 0 || it.at.value == 1f } && tabs?.leaving == null &&
        pages.height > 0 && own.any { it.page == top && it.size == pages }

    companion object {
        /** What is left of [w] by [h] outside [hole], in bands that don't overlap; the whole when there is no hole. Edges on whole pixels, the hole never bigger than it is. */
        fun open(w: Float, h: Float, hole: Rect?): List<Rect> {
            if (hole == null) return listOf(Rect(0f, 0f, w, h))
            val l = kotlin.math.ceil(hole.left).coerceIn(0f, w); val t = kotlin.math.ceil(hole.top).coerceIn(0f, h)
            val r = kotlin.math.floor(hole.right).coerceIn(0f, w); val b = kotlin.math.floor(hole.bottom).coerceIn(0f, h)
            if (r <= l || b <= t) return listOf(Rect(0f, 0f, w, h))
            return listOf(Rect(0f, 0f, w, t), Rect(0f, t, l, b), Rect(r, t, w, b), Rect(0f, b, w, h)).filter { it.width > 0f && it.height > 0f }
        }
        /** For the test only: false paints every ground whole, as before. */
        internal var sparing by mutableStateOf(true)
        /** For the test only: the pixels of ground painted. */
        internal var painted = 0L
    }
}

/** The page being shown, for the ground it paints itself. */
val LocalGroundOf = staticCompositionLocalOf<Any?> { null }

/** Says that this, a page's outermost box, paints all of itself: the ground under it need not. */
@Composable
fun Modifier.ownGround(): Modifier {
    val grounds = LocalPlayerNav.current?.grounds ?: return this
    val page = LocalGroundOf.current
    val g = remember(page) { Grounds.Of(page) }
    DisposableEffect(g) { grounds.add(g); onDispose { grounds.remove(g) } }
    return this.onSizeChanged { g.size = it }
}

/** Paints [ground] only where [hole] leaves it open: the same pixels there, as it is drawn in the same place. */
internal inline fun DrawScope.paintOpen(hole: Rect?, ground: DrawScope.() -> Unit) {
    for (b in Grounds.open(size.width, size.height, hole)) {
        Grounds.painted += (b.width * b.height).toLong()
        if (hole == null) ground() else clipRect(b.left, b.top, b.right, b.bottom) { ground() }
    }
}
