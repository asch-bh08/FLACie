package com.ipodemu.player

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.requiredWidth
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

/*
 * Queue item 0z, option C (owner, 13 Dec: "…"; 12 Dec: "…"): the album, playlist and
 * artist pages on a phone. The square cover fills the top edge to edge and scrolls away with the songs; as it goes a compact bar with a small
 * cover, the name and Play slides in. No card, box or rim round the header or the songs. One button set on every such page.
 */
object FullPage {
    /** The page buttons shown as squares beside Play; the rest go in More (1p1). Share fills the fourth square, the room that sat empty after More
     *  (owner, 18 Dec, 2e4: "…") */
    val ROW_ACTIONS = setOf("Shuffle", "Radio", "Share")
    /** Play: a pill 132 x 48 dp. */
    const val PLAY_W = 132f; const val PLAY_H = 48f
    /** Shuffle, download, share, edit, ⋯: 48 dp rounds. */
    const val ROUND = 48f
    /** The header buttons are FLACie's rounded square, not circles (owner, 13 Dec, 1c0: "…"). */
    const val ROUND_CORNER = 14f
    /** Chips (the DJ, Select, Fetch all): 32 dp high, padded out to a 48 dp tap. */
    const val CHIP_H = 32f
    /** A song row's heart, + and ⋯: a 24 dp icon in a 48 dp tap. */
    const val ROW_ICON = 24f; const val ROW_TAP = 48f
    /** The page's side margin and the gap between buttons. */
    const val SIDE = 16f; const val GAP = 12f
    /** The sticky bar's height and its small cover. */
    const val BAR_H = 64f; const val MINI = 36f
    /** The shortest the cover gets on a short window. */
    const val MIN_COVER = 200f

    class Shape(val w: Float, val h: Float, val tap: Float)
    /** The four shapes, the only ones these pages use (w 0: as wide as its word). */
    val SET: Map<String, Shape> = linkedMapOf(
        "play" to Shape(PLAY_W, PLAY_H, PLAY_H), "round" to Shape(ROUND, ROUND, ROUND), "chip" to Shape(0f, CHIP_H, 48f), "row" to Shape(ROW_ICON, ROW_ICON, ROW_TAP),
    )

    /** How many round buttons fit beside Play in one row at [width] dp (never fewer than two: Shuffle and Download stay out). */
    fun rounds(width: Float): Int = max(2, floor((width - 2 * SIDE - PLAY_W) / (GAP + ROUND)).toInt())

    /** The row's buttons and the ones that go into the ⋯ menu, in order. */
    fun <T> split(wanted: List<T>, width: Float): Pair<List<T>, List<T>> { val n = rounds(width); return wanted.take(n) to wanted.drop(n) }

    /** The page buttons as on the web (owner, 15 Dec, 1j7): the gap between them. */
    const val PAGE_GAP = 6f
    class PageRow(val play: Float, val square: Float)
    /** Play then four squares (Shuffle, Radio, Download, More) with their words under, one row held to the web's 520 px: the squares a little
     *  smaller on a small phone so Play keeps room for its word. */
    fun pageRow(width: Float): PageRow {
        val total = min(width, 552f); val sq = if (width < 360f) 44f else 50f
        return PageRow(total - 2 * SIDE - 4 * (sq + PAGE_GAP), sq)
    }

    /** The cover: square, edge to edge, unless the window is short (then at most 55% of it, so the title and Play are on the first screen). */
    fun coverHeight(width: Float, height: Float): Float = min(width, max(MIN_COVER, height * .55f))

    /** The list pages' cover beside the name (owner, 20 Dec, 3k2 / 3k4: SoundCloud-like, more songs on the first screen): 150 dp, smaller on a narrow
     *  phone so the name keeps 140 dp beside it, never under 96. */
    fun heroCover(width: Float): Float = max(96f, min(150f, width - 2 * SIDE - GAP - 140f))

    /** The name beside the cover: smaller than the old full-width title (42 / 34 sp), held to 40 sp at the biggest font scale. */
    fun heroTitleSp(long: Boolean, fontScale: Float = 1f): Float {
        var sp = if (long) 24f else 30f
        while (sp > 20f && sp * fontScale > 40f) sp -= 2f
        return sp
    }

    /** The header's height: room for the bar's Back and ⋯ over it, the cover row, and the one row of buttons. */
    fun headerHeight(width: Float): Float = BAR_H + heroCover(width) + 16f + ROUND + 16f

    /** The bar comes in once the cover has scrolled up under it. [scrolled]: dp the header has gone up by (its item still first). */
    fun barShown(firstIndex: Int, scrolled: Float, cover: Float): Boolean = firstIndex > 0 || scrolled >= cover - BAR_H

    class CoverMove(val shift: Float, val scale: Float, val alpha: Float)
    /** The cover drifts down slower than the page, grows a little and fades as it scrolls away (the mockup's numbers); still with motion off. */
    fun coverMotion(scrolled: Float, cover: Float, motion: Boolean): CoverMove {
        if (!motion || scrolled <= 0f || cover <= 0f) return CoverMove(0f, 1f, 1f)
        val p = min(scrolled / cover, 1f)
        return CoverMove(scrolled * .45f, 1f + p * .12f, 1f - p * .6f)
    }

    /** The bar's small cover only when the name still has 110 dp per unit of font scale beside back, Play and ⋯. */
    fun barMini(width: Float, fontScale: Float): Boolean = width - 228f >= 110f * fontScale.coerceAtLeast(1f)

    /** A song row keeps its time only while its name still has 120 dp per unit of font scale beside the row's cover (or number), its marks, its
     *  three 48 dp taps and the time itself (about 245 dp fixed and 40 per unit of font scale). */
    fun rowTime(width: Float, fontScale: Float): Boolean { val fs = fontScale.coerceAtLeast(1f); return width - 245f - 40f * fs >= 120f * fs }

    /** A playlist's four stat tiles as one line (owner, 12 Dec: "…"): "…". */
    fun statsLine(songs: Int, ms: Long, artists: Int, hiRes: Int): String {
        val min = (ms / 60_000).toInt()
        val length = if (min >= 60) "${min / 60} h ${min % 60} min" else "$min min"
        return listOfNotNull(
            if (songs == 1) "1 song" else "$songs songs", length,
            if (artists == 1) "1 artist" else "$artists artists",
            if (hiRes > 0) "$hiRes Hi-Res" else null,
        ).joinToString(" · ")
    }
}

/** True on a full page: the songs run edge to edge, their names wrap, and their buttons are the set's row size. */
val LocalFullPage = compositionLocalOf { false }

/** One of the page's round actions; [custom] draws it itself (an album's download button, which shows its progress). */
class PageAction(val label: String, val glyph: Glyph, val on: Boolean = false, val custom: (@Composable () -> Unit)? = null, val onClick: () -> Unit)

/** Play, the set's pill: 132 x 48 dp in the cover's colour, its word beside the icon. */
@Composable
fun PlayPill(fill: Color, ink: Color, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val shape = RoundedCornerShape(FullPage.PLAY_H / 2)
    // the size the page gives wins (outer first): fixed at 132 it pushed More down to 22 dp on a 360 dp phone (fit check, 20 Dec)
    Row(Modifier.lively(sparks = true).then(modifier).size(FullPage.PLAY_W.dp, FullPage.PLAY_H.dp).clip(shape).background(fill).focusRing(shape)
        .semantics(mergeDescendants = true) { role = Role.Button; contentDescription = "Play" }.clickable(onClick = onClick),
        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally), verticalAlignment = Alignment.CenterVertically) {
        GlyphIcon(Glyph.PLAY, Modifier.size(20.dp), ink)
        KitTxt("Play", KitStyle.BODY, ipod = 16f, color = ink, weight = FontWeight.Bold)
    }
}

/** The set's round button: 48 dp, a 24 dp icon; [on] lit in the accent. */
@Composable
fun RoundButton(icon: Glyph, description: String, onClick: () -> Unit, modifier: Modifier = Modifier, on: Boolean = false, fill: Color? = null, ink: Color? = null) {
    val sc = LocalScheme.current
    val shape = RoundedCornerShape(FullPage.ROUND_CORNER.dp)
    Box(modifier.lively().size(FullPage.ROUND.dp).clip(shape).background(fill ?: if (on) sc.accent.copy(alpha = .30f) else sc.onBg.copy(alpha = .12f)).focusRing(shape)
        .semantics { role = Role.Button; contentDescription = description; if (on) stateDescription = "On" }.clickable(onClick = onClick),
        contentAlignment = Alignment.Center) { GlyphIcon(icon, Modifier.size(FullPage.ROW_ICON.dp), ink ?: sc.onBg) }
}

/** A page button as the web's: a tinted rounded square with its icon, the word under it (wraps, never cut); [custom] draws the square itself. */
@Composable
fun PageSquare(icon: Glyph, word: String, size: Float, on: Boolean, custom: (@Composable () -> Unit)?, onClick: () -> Unit) {
    val sc = LocalScheme.current
    Column(Modifier.width(size.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        if (custom != null) Box(Modifier.size(size.dp), contentAlignment = Alignment.Center) { custom() }
        else RoundButton(icon, word, onClick, Modifier.size(size.dp), on = on)
        // the word may reach a little past its square ("Download" broke in two at 390 dp: emulator, 15 Dec)
        KitTxt(word, KitStyle.SMALL, ipod = 11f, modifier = Modifier.requiredWidth((size + 16f).dp), color = sc.onBg.copy(alpha = .8f), weight = FontWeight.SemiBold, maxLines = 2, align = androidx.compose.ui.text.style.TextAlign.Center)
    }
}

/** The set's chip: 32 dp high, as wide as its word (it wraps rather than cut), in a 48 dp tap. */
@Composable
fun PageChip(text: String, on: Boolean, onClick: () -> Unit, icon: Glyph? = null, modifier: Modifier = Modifier) {
    val sc = LocalScheme.current
    val shape = RoundedCornerShape(FullPage.CHIP_H / 2)
    Box(modifier.lively().heightIn(min = 48.dp).semantics(mergeDescendants = true) { role = Role.Button; if (on) stateDescription = "On" }.clickable(onClick = onClick), contentAlignment = Alignment.Center) {
        Row(Modifier.heightIn(min = FullPage.CHIP_H.dp).clip(shape).background(if (on) sc.accent.copy(alpha = .30f) else sc.onBg.copy(alpha = .12f)).padding(horizontal = 14.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
            if (icon != null) GlyphIcon(icon, Modifier.size(16.dp), sc.onBg)
            KitTxt(text, KitStyle.SMALL, ipod = 14f, color = sc.onBg, weight = FontWeight.SemiBold, maxLines = 2)
        }
    }
}

/**
 * The page: the songs' list with the big cover, the name, one facts line and one row of buttons at its head, and the sticky bar over it.
 * [under]: what goes under the name (an album's artist, the facts line, a chip); [after]: under the buttons (an artist's albums).
 * [list] draws the songs with this header and list state (SongList). [more]: the ⋯ menu's own items, after the buttons that did not fit.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun FullPageScaffold(
    art: String?, title: String, kind: String, nav: PlayerNav, since: Long, playFill: Color, playInk: Color, onPlay: () -> Unit,
    actions: List<PageAction>, more: List<SheetItem>, coverMod: Modifier = Modifier, mosaic: List<String> = emptyList(),
    under: @Composable ColumnScope.() -> Unit, after: (@Composable () -> Unit)? = null,
    list: @Composable (header: @Composable () -> Unit, state: LazyListState) -> Unit,
) {
    val sc = LocalScheme.current
    val density = LocalDensity.current
    val cfg = LocalConfiguration.current
    val motion = Tweaks.motion
    BoxWithConstraints(Modifier.fillMaxSize()) {
        // the cover beside the name on the plain page, then one row of buttons (owner, 20 Dec, 3k2 / 3k4: "…"; "…"): about six songs on the first screen of a 390 x 844 phone, not two
        val heroDp = FullPage.heroCover(maxWidth.value)
        val coverDp = heroDp + FullPage.BAR_H   // the sticky bar comes in once the cover row has gone up under it
        val moreItems = actions.drop(3).map { a -> SheetItem(a.label, a.glyph) { a.onClick() } } + more
        val state = rememberLazyListState()
        val header: @Composable () -> Unit = {
            Column {
                // room for the bar's Back and ⋯, which float over the top of the page
                androidx.compose.foundation.layout.Spacer(Modifier.height(FullPage.BAR_H.dp))
                Row(Modifier.fillMaxWidth().padding(horizontal = FullPage.SIDE.dp), horizontalArrangement = Arrangement.spacedBy(FullPage.GAP.dp),
                    verticalAlignment = Alignment.CenterVertically) {
                    // the cover grows a little and fades as it leaves (read while drawing: scrolling redraws, it does not recompose)
                    val fade = Modifier.graphicsLayer {
                        val y = if (state.firstVisibleItemIndex == 0) state.firstVisibleItemScrollOffset / density.density else coverDp
                        val m = FullPage.coverMotion(y, heroDp, motion)
                        scaleX = m.scale; scaleY = m.scale; alpha = m.alpha
                    }
                    Box(fade.size(heroDp.dp).clip(RoundedCornerShape(12.dp))) {
                        // a playlist of many albums: four of their covers, as the web's mosaic
                        // (the four take the flight in from the card as an album's cover does: [coverMod], 3c8)
                        if (mosaic.size == 4) Column(Modifier.fillMaxSize().then(coverMod)) {
                            for (r in 0..1) Row(Modifier.weight(1f)) { for (k in 0..1) ArtImage(mosaic[r * 2 + k], Modifier.weight(1f).fillMaxHeight(), corner = 0.dp) }
                        } else ArtImage(art, Modifier.fillMaxSize().then(coverMod), corner = 0.dp, full = true)
                    }
                    Column(Modifier.weight(1f).landsName(since), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        if (kind.isNotEmpty()) MonoLabel(kind)
                        // wraps to four lines, never "…" (NoCutText shrinks a little last)
                        SerifTitle(title, size = FullPage.heroTitleSp(title.length > SleeveText.LONG_TITLE, cfg.fontScale), maxLines = 4)
                        Column(Modifier.entranceRise(since, 2), verticalArrangement = Arrangement.spacedBy(4.dp)) { under() }
                    }
                }
                // one row: Shuffle, Radio and Share as squares, More with everything else, then Play in the cover's colour filling the rest
                // (the mockup's row; the words are each square's spoken name)
                Row(Modifier.fillMaxWidth().padding(start = FullPage.SIDE.dp, end = FullPage.SIDE.dp, top = 16.dp, bottom = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(FullPage.PAGE_GAP.dp), verticalAlignment = Alignment.CenterVertically) {
                    val sq = FullPage.ROUND
                    val (row, rest) = actions.partition { it.label in FullPage.ROW_ACTIONS }
                    row.forEachIndexed { i, a ->
                        Box(Modifier.landsButton(since, i)) {
                            if (a.custom != null) Box(Modifier.size(sq.dp), contentAlignment = Alignment.Center) { a.custom.invoke() }
                            else RoundButton(a.glyph, a.label, a.onClick, Modifier.size(sq.dp), on = a.on)
                        }
                    }
                    Box(Modifier.landsButton(since, row.size)) {
                        RoundButton(Glyph.MORE, "More", { nav.sheet = SheetSpec(title, "", rest.map { a -> SheetItem(a.label, a.glyph) { a.onClick() } } + more, art = art ?: "").also { it.forWhat = PageMenuFor.label(kind); it.forGlyph = PageMenuFor.glyph(kind) } }, Modifier.size(sq.dp))
                    }
                    PlayPill(playFill, playInk, onPlay, Modifier.landsButton(since, row.size + 1).weight(1f).height(FullPage.PLAY_H.dp))
                }
                if (after != null) Box(Modifier.padding(horizontal = FullPage.SIDE.dp)) { after() }
            }
        }
        androidx.compose.runtime.CompositionLocalProvider(LocalFullPage provides true) { list(header, state) }
        StickyBar(state, coverDp, art, title, nav, onPlay, playFill, playInk, moreItems, kind, motion, mini = FullPage.barMini(maxWidth.value, cfg.fontScale))
    }
}

/** The bar over the page: Back and ⋯ float over the cover; once the cover is under it the bar turns solid and the small cover, the name and Play
 *  come in (sliding and growing; at once with motion off). The playing song's chip sits in it as in every top bar. */
@Composable
private fun StickyBar(state: LazyListState, coverDp: Float, art: String?, title: String, nav: PlayerNav, onPlay: () -> Unit, playFill: Color, playInk: Color,
                      more: List<SheetItem>, kind: String, motion: Boolean, mini: Boolean) {
    val sc = LocalScheme.current
    val density = LocalDensity.current
    val shown by remember(coverDp) { derivedStateOf { FullPage.barShown(state.firstVisibleItemIndex, state.firstVisibleItemScrollOffset / density.density, coverDp) } }
    val p by animateFloatAsState(if (shown) 1f else 0f, if (motion) tween(Moves.EASE_MS, easing = MoveEase) else snap(), label = "bar")
    Box(Modifier.fillMaxWidth().height(FullPage.BAR_H.dp)) {
        // the solid ground slides down from the top edge as it comes in
        Box(Modifier.fillMaxSize().graphicsLayer { translationY = -(1f - p) * size.height; alpha = p }.background(sc.bottom.copy(alpha = .96f)))
        Row(Modifier.fillMaxSize().padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            // over the cover: a dark round behind Back and ⋯ so they read on any picture
            val scrim = Modifier.clip(CircleShape).background(Color.Black.copy(alpha = .35f * (1f - p)))
            if (nav.stack.size > 1) Box(scrim) { IconAction(Glyph.BACK, "Back", { nav.pop() }, size = FullPage.ROUND.dp) }
            HeaderWithChip(Modifier.weight(1f), title = true) {
                Row(Modifier.graphicsLayer { alpha = p; translationY = (1f - p) * 10.dp.toPx() }.then(if (!shown) Modifier.clearAndSetSemantics { } else Modifier),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (mini) ArtImage(art, Modifier.size(FullPage.MINI.dp).graphicsLayer { val s = .6f + .4f * p; scaleX = s; scaleY = s }, thumb = true, corner = 8.dp)
                    KitTxt(title, KitStyle.BODY, ipod = 16f, weight = FontWeight.SemiBold, maxLines = 2)
                }
            }
            // Play grows in with the bar; it takes no taps while hidden
            Box(Modifier.size(FullPage.ROUND.dp).graphicsLayer { val s = .5f + .5f * p; scaleX = s; scaleY = s; alpha = p }.clip(CircleShape).background(playFill)
                .then(if (shown) Modifier.lively(sparks = true).semantics { role = Role.Button; contentDescription = "Play" }.clickable(onClick = onPlay) else Modifier.clearAndSetSemantics { }),
                contentAlignment = Alignment.Center) { GlyphIcon(Glyph.PLAY, Modifier.size(FullPage.ROW_ICON.dp), playInk) }
            if (more.isNotEmpty()) Box(scrim) { IconAction(Glyph.MORE, "More", { nav.sheet = SheetSpec(title, "", more, art = art ?: "").also { it.forWhat = PageMenuFor.label(kind); it.forGlyph = PageMenuFor.glyph(kind) } }, size = FullPage.ROUND.dp) }
        }
    }
}
