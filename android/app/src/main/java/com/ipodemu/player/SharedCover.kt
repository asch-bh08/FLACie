package com.ipodemu.player

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * The cover that flies between a small one (the mini player's, the chip's, a row's) and Now Playing's big one, while the player grows out of the bar.
 *
 * It is one picture in a layer over everything ([NpCoverLayer]), placed by how far the player is open, so it keeps time with it and turns round with it half way.
 * It was a SharedTransitionLayout round the whole app until 24 Dec: that lays every page out twice, for a cover that flies now and then, and once stopped the app on
 * Home ("Placement happened before lookahead", as an opened fold changed the size). Nothing in the app may bring such a scope back: NoLookaheadTest.
 */
class CoverTrip {
    /** How far Now Playing is open, 0..1; [pulled]: a finger has it, and then the covers stay where they are. */
    var p by mutableStateOf<State<Float>?>(null)
    var pulled: () -> Boolean = { false }
    /** The page under the player, inside the layer that sinks it: a small cover's place is measured in here, so the sinking does not move it. */
    val page = Spot()
    private val smallAt = mutableStateOf<LayoutCoordinates?>(null); internal var small by smallAt
    internal var smallCorner by mutableStateOf<Dp?>(null)
    private val bigAt = mutableStateOf<LayoutCoordinates?>(null); internal var big by bigAt
    internal var bigCorner by mutableStateOf(22.dp)
    /** The bar goes while the player opens: its cover's last place is kept until the player is open. */
    private val lastAt = mutableStateOf<Rect?>(null); internal var last by lastAt
    internal var ready by mutableStateOf(false)

    /** Read in layers only: the two covers hide in the very frame the flying one shows. */
    fun flying(): Boolean {
        val at = p?.value ?: return false
        return Tweaks.motion && at > 0f && at < 1f && ready && big != null && (small != null || last != null) && !pulled()
    }

    internal fun states(): Set<Any> = setOf(smallAt, bigAt, lastAt)
    internal fun says() = "p=${p?.value} small=${small?.isAttached} last=$last big=${big?.isAttached} ready=$ready pulled=${pulled()} page=${page.coords?.isAttached}"

    internal fun from(): Rect? {
        val pg = page.coords?.takeIf { it.isAttached }; val s = small?.takeIf { it.isAttached }
        if (pg != null && s != null) last = pg.localBoundingBoxOf(s, clipBounds = false)
        return last
    }
}

/** A small cover the player can open from. [id] names it: only the one that opened the player takes part ([PlayerNav.coverFrom]; null = the mini player's). */
@Composable
fun Modifier.sharedCoverFrom(id: String?, nav: PlayerNav, corner: Dp): Modifier {
    if (!Tweaks.motion || nav.coverFrom != id) return this
    val trip = nav.trip; val mine = remember { arrayOfNulls<LayoutCoordinates>(1) }
    DisposableEffect(trip, id) { onDispose { if (trip.small === mine[0]) { trip.from(); trip.small = null } } }
    return this.onPlaced { mine[0] = it; trip.small = it; trip.smallCorner = corner; if (trip.p?.value != 1f) trip.from() }
        .graphicsLayer { alpha = if (trip.flying()) 0f else 1f }
}

/** Now Playing's big cover: where the small one lands, and where it leaves from as the player closes. */
@Composable
fun Modifier.sharedCover(corner: Dp): Modifier {
    val nav = LocalPlayerNav.current
    if (!Tweaks.motion || nav == null) return this
    val trip = nav.trip; val mine = remember { arrayOfNulls<LayoutCoordinates>(1) }
    DisposableEffect(trip) { onDispose { if (trip.big === mine[0]) trip.big = null } }
    return this.onPlaced { mine[0] = it; trip.big = it; trip.bigCorner = corner }.graphicsLayer { alpha = if (trip.flying()) 0f else 1f }
}

/** How round the flying cover is, in its own px: on the way from [r0] to [r1]. The flight swings a little past its end, and a corner under nothing stops the app (25 Dec). */
internal fun flownCorner(r0: Float, r1: Float, at: Float, scale: Float): Float = ((r0 + (r1 - r0) * at) / scale.coerceAtLeast(.01f)).coerceAtLeast(0f)

/** The flying cover itself, over the pages and the player. [moving]: the player is on its way in or out; at rest there is nothing here. */
@Composable
fun NpCoverLayer(trip: CoverTrip, artKey: String?, moving: Boolean) {
    // open: the place the cover left is forgotten; closing asks the bar or the row where it is now
    LaunchedEffect(trip) { snapshotFlow { trip.p?.value == 1f }.collect { if (it) trip.last = null } }
    if (!moving || !Tweaks.motion) return
    val me = remember { Spot() }
    DisposableEffect(trip) { onDispose { trip.ready = false } }
    val density = LocalDensity.current
    Box(Modifier.fillMaxSize().spot(me)) {
        ArtImage(artKey, Modifier.layout { m, _ ->
            val s = trip.big?.size
            val c = m.measure(if (s == null) Constraints.fixed(0, 0) else Constraints.fixed(s.width, s.height))
            layout(c.width, c.height) { c.place(0, 0) }
        }.onPlaced { if (it.size.width > 0) trip.ready = true }.graphicsLayer {
            val o = me.coords?.takeIf { it.isAttached }; val b = trip.big?.takeIf { it.isAttached }; val from = trip.from(); val at = trip.p?.value ?: 0f
            if (!trip.flying() || o == null || b == null || from == null || size.width <= 0f) { alpha = 0f; return@graphicsLayer }
            val to = o.localBoundingBoxOf(b, clipBounds = false)
            val e = Edges(from.left, from.top, from.right, from.bottom).lerp(Edges(to.left, to.top, to.right, to.bottom), at)
            alpha = 1f
            transformOrigin = TransformOrigin(0f, 0f)
            translationX = e.left; translationY = e.top
            scaleX = e.width / size.width; scaleY = e.height / size.height
            // as round as the cover it left, turning into the one it lands on (a round one: half its side)
            val r0 = trip.smallCorner?.let { with(density) { it.toPx() } } ?: 0f; val r1 = with(density) { trip.bigCorner.toPx() }
            shape = RoundedCornerShape(flownCorner(r0, r1, at, scaleX)); clip = true
            shadowElevation = (24.dp.toPx() * at).coerceAtLeast(0f)
        }.testTag("flying cover"), corner = 0.dp, full = true)
    }
}

/** Opens Now Playing from a cover on a page: that cover flies into the big one. */
fun PlayerNav.openFromCover(id: String) { coverFrom = id; nowPlaying = true }
