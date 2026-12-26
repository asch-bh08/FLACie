package com.ipodemu.player

import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.GraphicsLayerScope
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest
import kotlin.math.roundToInt

/** The sums behind [HomeCover]. Pure, unit-tested. */
object HomeCoverPlan {
    /** How tall the cover is, in dp: the web's orbit.css .home-cover, a little more than square so it is gone under the picked song's name. */
    fun height(widthDp: Float, heightDp: Float): Float = if (widthDp >= 600f) (heightDp * .9f).coerceIn(420f, 900f) else (widthDp * 1.22f).coerceIn(400f, 640f)

    /** The same with the half circle's big cover known: the picture ends a third of the screen's width under that cover's foot ([coverFoot], dp from the page's
     *  top), wherever the layout puts it. On a wide screen the words stand beside the cover, so there the screen's height counts. */
    fun height(widthDp: Float, heightDp: Float, coverFoot: Float?): Float =
        if (coverFoot == null || widthDp >= 600f) height(widthDp, heightDp) else (coverFoot + widthDp * .35f).coerceIn(300f, maxOf(300f, heightDp * .9f))

    /** How tall it is behind the top of a list page (Liked songs, 4e0): the web's .page-cover, gone under the first few songs. */
    fun pageHeight(widthDp: Float, heightDp: Float): Float = if (widthDp >= 600f) (heightDp * .78f).coerceIn(420f, 760f) else (widthDp * 1.12f).coerceIn(380f, 560f)

    /** How much of the picture is left, from its top (0) to its foot (1): the web's mask. It ends at nothing, so there is no line. */
    val FADE = listOf(0f to 1f, .30f to 1f, .46f to .8f, .68f to .4f, .86f to .13f, .985f to 0f, 1f to 0f)

    /** Where the picture itself stops in a layer [height] px tall: on a whole pixel, inside the part where nothing of it is left. */
    fun pictureEnd(height: Float): Float = (kotlin.math.floor(height) - 3f).coerceAtLeast(0f)

    /**
     * Where the picture's top is, in px (0 or less), so that it scrolls away with the page. [hero] and [dial]: where those two list items are now, if on screen. [gap]: how far the
     * dial's item starts under the top one, seen while both were on screen. Null: neither is on screen, so the picture has long gone.
     */
    fun top(hero: Int?, dial: Int?, gap: Int?): Int? = hero ?: if (dial != null && gap != null) dial - gap else null
}

/** Where the half circle's big cover is in Home's list item ([item]): its foot, px from the item's top. The picture hangs on it, so it goes where the layout puts it. */
internal object HomeCoverSpot {
    var item: LayoutCoordinates? = null
    val foot = mutableIntStateOf(0)
    /** How far the dial's item starts under the page's top, from the last time Home was open: forgotten, every opening drew the picture at a guessed height and
     *  laid it out again at the right one a frame later (25 Dec, 4g9). */
    var gap: Int? = null
    fun placed(cover: LayoutCoordinates) {
        val i = item?.takeIf { it.isAttached } ?: return
        if (cover.isAttached) foot.intValue = i.localPositionOf(cover, Offset(0f, cover.size.height.toFloat())).y.roundToInt()
    }
}

/** How long the big cover has to stand still before the picture behind it takes its height from it. */
private const val SETTLE_MS = 300L

/**
 * The cover itself behind the top of Home, fading out into the page's own colour (22 Dec, 3z7), as the web's .home-cover: sharp, edge to edge, up under the
 * status bar, scrolling away with the page. Moving it is one layer's shift: nothing is laid out or composed again while a finger scrolls.
 */
@Composable
internal fun HomeCover(artKey: String?, list: LazyListState) {
    if (Ab.off(2)) return
    val dens = LocalDensity.current; val conf = LocalConfiguration.current
    val bar = WindowInsets.statusBars.getTop(dens)
    // how far the dial's item starts under the page's top, seen while both are on screen (at the top of the page)
    var gap by remember { mutableStateOf(HomeCoverSpot.gap) }
    LaunchedEffect(list) {
        snapshotFlow { list.layoutInfo.visibleItemsInfo.let { seen -> val hero = seen.firstOrNull { it.key == "hero" }; val dial = seen.firstOrNull { it.key == "infinity" }; if (hero != null && dial != null) dial.offset - hero.offset else null } }
            .collect { if (it != null) { gap = it; HomeCoverSpot.gap = it } }
    }
    // the cover's foot once it stands: while the page rises in it is read a little off, again and again, and every time the whole picture was laid out and its
    // layer made anew (25 Dec, 4g9: Home's own work on opening was 147 ms with the picture and 78 without)
    var stands by remember { mutableIntStateOf(HomeCoverSpot.foot.intValue) }
    LaunchedEffect(Unit) { snapshotFlow { HomeCoverSpot.foot.intValue }.collectLatest { if (stands > 0) delay(SETTLE_MS); stands = it } }
    val foot = gap?.let { g -> stands.takeIf { it > 0 }?.let { (g + it) / dens.density } }
    val height = with(dens) { bar.toDp() } + HomeCoverPlan.height(conf.screenWidthDp.toFloat(), conf.screenHeightDp.toFloat(), foot).dp
    val page = Palette.bg
    val shade = remember(page) { Brush.verticalGradient(0f to page.copy(alpha = .62f), .26f to page.copy(alpha = .36f), 1f to page.copy(alpha = .5f)) }
    FadedCover(artKey, height, shade) {
        val seen = list.layoutInfo.visibleItemsInfo
        val hero = seen.firstOrNull { it.key == "hero" }?.offset; val dial = seen.firstOrNull { it.key == "infinity" }?.offset
        // (before the list's first layout the page is at its top)
        val top = if (seen.isEmpty()) 0 else HomeCoverPlan.top(hero, dial, gap)
        translationY = ((top ?: 0) - bar).toFloat(); alpha = if (top == null) 0f else 1f
    }
}

/**
 * A list page's own cover behind its top, as Home's, and its colour running on down the page under the songs (Liked songs and Devices, 23 Dec, 4e0 4e1 4e2; the web's
 * .page-cover). [gone]: how far the page has scrolled, in px, so the picture goes away with it; null once its head is out of sight.
 */
@Composable
internal fun PageCover(artKey: String?, colour: Color, gone: () -> Int?) {
    if (artKey == null) return
    val dens = LocalDensity.current; val conf = LocalConfiguration.current
    val bar = WindowInsets.statusBars.getTop(dens)
    val page = Palette.bg
    val place: GraphicsLayerScope.() -> Unit = {
        val y = gone(); translationY = -(bar + (y ?: 0)).toFloat(); alpha = if (y == null) 0f else 1f
    }
    val glow = remember(colour) { Brush.verticalGradient(0f to colour.copy(alpha = .30f), .6f to colour.copy(alpha = .14f), 1f to colour.copy(alpha = 0f)) }
    Box(Modifier.fillMaxWidth().wrapContentHeight(Alignment.Top, unbounded = true).height((conf.screenHeightDp * 1.3f).dp).graphicsLayer(place).background(glow))
    // (one even shade: the page's words and buttons stand anywhere on it, and read on a white cover too)
    val shade = remember(page) { Brush.verticalGradient(0f to page.copy(alpha = .66f), 1f to page.copy(alpha = .60f)) }
    FadedCover(artKey, with(dens) { bar.toDp() } + HomeCoverPlan.pageHeight(conf.screenWidthDp.toFloat(), conf.screenHeightDp.toFloat()).dp, shade, place)
}

/** The picture itself, edge to edge, going out bit by bit until nothing is left of it; [place] moves its layer. */
@Composable
private fun FadedCover(artKey: String?, height: Dp, shade: Brush, place: GraphicsLayerScope.() -> Unit) {
    val fade = remember { Brush.verticalGradient(*HomeCoverPlan.FADE.map { (at, a) -> at to Color.Black.copy(alpha = a) }.toTypedArray()) }
    Box(Modifier.fillMaxWidth().wrapContentHeight(Alignment.Top, unbounded = true).height(height).graphicsLayer {
        place(); compositingStrategy = CompositingStrategy.Offscreen
    }.drawWithContent {
        // The picture stops a few pixels before the layer does, where the fade has already reached nothing: its very last row escaped the fade and stood
        // there as a hairline, on two emulators (23 Dec).
        val end = HomeCoverPlan.pictureEnd(size.height)
        clipRect(bottom = end) { this@drawWithContent.drawContent(); drawRect(shade) }
        drawRect(fade, blendMode = BlendMode.DstIn)
    }) {
        Crossfade(artKey, animationSpec = tween(if (Tweaks.motion) 700 else 0), label = "homeCover") { k ->
            // a song without a cover, or a station's logo: just the page's colour, never a placeholder this big
            val bmp = if (k == null) null else rememberArt(k, thumb = false, full = true)
            if (bmp != null) ArtImage(k, Modifier.fillMaxSize(), full = true, corner = 0.dp)
        }
    }
}
