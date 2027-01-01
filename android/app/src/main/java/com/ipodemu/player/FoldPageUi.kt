package com.ipodemu.player

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.scrollable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.layoutId
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import kotlin.math.max
import kotlin.math.roundToInt

/** On a folding page: the room its list keeps at its foot ([FoldMath.rest]). The list's last item is then a [FoldRest] with the key [FoldMath.REST]. */
internal val LocalFoldRest = compositionLocalOf<State<Int>?> { null }

/** That room. It is read as it is measured, so nothing is composed again when it changes. */
@Composable
internal fun FoldRest(rest: State<Int>) = Layout({}) { _, c -> layout(c.minWidth, rest.value) {} }

/**
 * A playlist's, made list's and album's page on a phone (4x6, 4n0, drawing K; the web's fold.css): the cover lies behind the top with the name on it,
 * and as the songs scroll the header goes up until its foot is the bar: Back, the name, Play right after it, More at the far end. The scroll is read
 * where the layers are drawn, so scrolling recomposes nothing. [under]: what stands under the name. [list] draws the songs below a header of this height.
 */
@Composable
internal fun FoldPage(
    art: String?, title: String, mosaic: List<String>, nav: PlayerNav, since: Long, playFill: Color, playInk: Color, play: PagePlay,
    actions: List<PageAction>, more: List<SheetItem>, coverMod: Modifier = Modifier, under: @Composable () -> Unit,
    list: @Composable (header: @Composable () -> Unit, state: LazyListState) -> Unit,
) {
    val sc = LocalScheme.current
    val app = LocalApp.current
    val density = LocalDensity.current
    val motion = Tweaks.motion
    val snap = rememberSnap(app.player, app.prefs)
    val chip = MiniDock.docked(app.ui.miniTucked, app.ui.miniCoverOnly) && snap.track != null && LocalStyle.current.modern && !LocalHardware.current
    BoxWithConstraints(Modifier.fillMaxSize().clipToBounds()) {
        val width = maxWidth.value
        val state = rememberLazyListState()
        var headPx by remember { mutableIntStateOf(with(density) { FoldMath.header(width).dp.roundToPx() }) }
        val bar = with(density) { FoldMath.BAR.dp.roundToPx() }
        // how far the header has gone up: with the first song's item gone, all of it
        val gone = { val dist = (headPx - bar).toFloat(); if (state.firstVisibleItemIndex > 0) dist else minOf(state.firstVisibleItemScrollOffset.toFloat(), dist) }
        val k = { FoldMath.progress(gone(), (headPx - bar).toFloat(), motion) }
        val header: @Composable () -> Unit = { Spacer(Modifier.fillMaxWidth().height(with(density) { headPx.toDp() })) }
        val foot = remember { mutableIntStateOf(0) }
        LaunchedEffect(state, bar) {
            snapshotFlow {
                val seen = state.layoutInfo; val items = seen.visibleItemsInfo
                if (items.isEmpty()) 0
                else FoldMath.rest(items.first().takeIf { it.index == 0 }?.let { -it.offset }, items.last().takeIf { it.key == FoldMath.REST }?.offset, seen.viewportEndOffset - seen.afterContentPadding, headPx - bar)
            }.collect { foot.intValue = it }
        }
        androidx.compose.runtime.CompositionLocalProvider(LocalFullPage provides true, LocalFoldRest provides foot) { list(header, state) }

        val size = FoldMath.titleSp(title.length, width)
        val measurer = rememberTextMeasurer()
        val (row, rest) = actions.partition { it.label in FullPage.ROW_ACTIONS }
        // (the icons on the cover go as it folds: then More holds them too)
        val sheet = { nav.sheet = SheetSpec(title, "", (if (k() > .55f) actions else rest).map { a -> SheetItem(a.label, a.glyph) { a.onClick() } } + more, art = art ?: "") }
        Layout(
            modifier = Modifier.fillMaxWidth().onSizeChanged { headPx = it.height }.graphicsLayer { translationY = -gone() }
                .clipToBounds().background(sc.bottom).scrollable(state, Orientation.Vertical, reverseDirection = true),
            content = {
                Box(Modifier.layoutId("art")) {
                    if (mosaic.size == 4) Column(Modifier.fillMaxSize().then(coverMod)) {
                        for (r in 0..1) Row(Modifier.weight(1f)) { for (c in 0..1) ArtImage(mosaic[r * 2 + c], Modifier.weight(1f).fillMaxHeight(), corner = 0.dp) }
                    } else ArtImage(art, Modifier.fillMaxSize().then(coverMod), corner = 0.dp, full = true)
                    Box(Modifier.fillMaxSize().graphicsLayer { alpha = FoldMath.shade(k()) }.background(sc.bottom))
                    Box(Modifier.fillMaxSize().graphicsLayer { alpha = 1f - k() }.background(remember(sc.bottom) { Brush.verticalGradient(0f to sc.bottom.copy(alpha = .46f), .28f to Color.Transparent,
                        .54f to sc.bottom.copy(alpha = .70f), .80f to sc.bottom.copy(alpha = .93f), 1f to sc.bottom) }))
                }
                Box(Modifier.layoutId("title").landsName(since)) {
                    // the web's shadow of the page's own colour behind the name: on a light cover a long name's first line could not be read (31 Dec)
                    SerifTitle(title, size = size, maxLines = 4, shadow = remember(sc.bottom, density) { androidx.compose.ui.graphics.Shadow(sc.bottom.copy(alpha = .8f), androidx.compose.ui.geometry.Offset(0f, density.density), 10f * density.density) })
                }
                Column(Modifier.layoutId("under").graphicsLayer { alpha = max(0f, 1f - k() * 2.6f) }) { under() }
                Row(Modifier.layoutId("icons")) {
                    row.forEachIndexed { i, a ->
                        Box(Modifier.padding(end = 2.dp).landsButton(since, i + 1)) {
                            if (a.custom != null) Box(Modifier.size(FullPage.ROUND.dp), contentAlignment = Alignment.Center) { a.custom.invoke() }
                            else BoxButton(a.glyph, a.label, a.onClick, on = a.on)
                        }
                    }
                }
                Box(Modifier.layoutId("more").landsButton(since, row.size + 1)) { BoxButton(Glyph.MORE, "More", sheet) }
                Box(Modifier.layoutId("play").landsButton(since, 0).lively(sparks = true).size(FullPage.PLAY.dp).clip(CircleShape).background(playFill).focusRing(CircleShape)
                    .semantics { role = Role.Button; contentDescription = if (play.on) "Pause" else "Play" }.clickable(onClickLabel = (if (play.on) "pause " else "play ") + title, onClick = play.press),
                    contentAlignment = Alignment.Center) { GlyphIcon(if (play.on) Glyph.PAUSE else Glyph.PLAY, Modifier.size((FullPage.PLAY * .47f).dp), playInk) }
            },
        ) { parts, c ->
            val w = c.maxWidth
            fun dp(v: Float) = v.dp.roundToPx()
            fun part(id: String) = parts.first { it.layoutId == id }
            val side = dp(FullPage.SIDE)
            val wide = w - 2 * side
            val loose = Constraints(maxWidth = wide)
            val name = part("title").measure(loose); val lines = part("under").measure(Constraints(minWidth = wide, maxWidth = wide))
            val playP = part("play").measure(Constraints()); val moreP = part("more").measure(Constraints()); val icons = part("icons").measure(Constraints())
            val foot = dp(8f); val acts = playP.height
            val h = maxOf(dp(FoldMath.header(width)), bar + name.height + dp(4f) + lines.height + dp(6f) + acts + foot)
            val artP = part("art").measure(Constraints.fixed(w, h))
            val actsTop = h - foot - acts
            val linesY = actsTop - dp(6f) - lines.height
            val nameY = linesY - dp(4f) - name.height
            val iconsX = side - dp(13f); val iconsY = actsTop + (acts - icons.height.coerceAtLeast(moreP.height)) / 2
            val moreX = iconsX + icons.width
            val moreY = actsTop + (acts - moreP.height) / 2
            val playX = w - side - playP.width
            // where they stand in the bar
            val mid = h - bar / 2f
            val x0 = if (nav.stack.size > 1) dp(60f) else side
            val right = w - dp(8f) - if (chip) dp(ChipFit.MIN + 8f) else 0
            val moreEnd = right - moreP.width
            val style = TextStyle(fontSize = size.sp, fontFamily = DesignFonts.serif, lineHeight = (size * 1.05f).sp, letterSpacing = (-0.01f).em)
            val words = measurer.measure(serifTitle(title), style, constraints = loose).let { t -> (0 until t.lineCount).maxOfOrNull { t.getLineRight(it) } ?: 0f }
            val barPlay = dp(FoldMath.BAR_PLAY)
            val s = FoldMath.nameScale(size, FoldMath.BAR_NAME, words, (moreEnd - x0 - barPlay - dp(14f)).toFloat(), name.height.toFloat(), bar.toFloat())
            val ps = barPlay / playP.width.toFloat()
            val origin = TransformOrigin(0f, 0f)
            layout(w, h) {
                artP.place(0, 0)
                lines.placeWithLayer(side, linesY) { translationY = FoldMath.push(k(), mid - name.height * s / 2f - nameY, name.height.toFloat(), s, (linesY - nameY - name.height).toFloat()) }
                // (folded, Shuffle and Share are out of reach as well as out of sight: the bar's More holds them)
                icons.placeWithLayer(iconsX, iconsY) { val p = k(); alpha = max(0f, 1f - p * 1.8f); translationY = if (p > .55f) -2f * h else 0f }
                name.placeWithLayer(side, nameY) { val p = k(); transformOrigin = origin; translationX = (x0 - side) * p; translationY = (mid - name.height * s / 2f - nameY) * p; scaleX = 1f + (s - 1f) * p; scaleY = scaleX }
                moreP.placeWithLayer(moreX, moreY) { val p = k(); translationX = (moreEnd - moreX) * p; translationY = (mid - moreP.height / 2f - moreY) * p }
                playP.placeWithLayer(playX, actsTop) { val p = k(); transformOrigin = origin; translationX = (x0 + words * s + dp(10f) - playX) * p; translationY = (mid - barPlay / 2f - actsTop) * p; scaleX = 1f + (ps - 1f) * p; scaleY = scaleX }
            }
        }
        // Back stays where it is, and the playing song's chip
        Row(Modifier.fillMaxWidth().height(FoldMath.BAR.dp).padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            if (nav.stack.size > 1) IconAction(Glyph.BACK, "Back", { nav.pop() }, size = FullPage.ROUND.dp)
            // (a title that asks for all the room there is leaves the chip its cover alone; it takes no touches of its own)
            if (chip) HeaderWithChip(Modifier.weight(1f), title = true) { Spacer(Modifier.widthIn(min = 1000.dp)) }   // (asks for all the room, so the chip is at its smallest)
        }
    }
}
