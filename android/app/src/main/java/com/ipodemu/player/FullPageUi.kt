package com.ipodemu.player

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.graphics.toArgb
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
import com.ipodemu.library.Track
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
    /** Play: the page's cover is the button, and this round one on its corner says so (4e9, 23 Dec; the web's .pb-play). It stands [PLAY_OUT] out of the
     *  corner in a ring of the page's own colour; smaller on a small cover. */
    const val PLAY = 60f; const val PLAY_OUT = 8f; const val PLAY_RING = 5f
    fun disc(cover: Float): Float = if (cover < 140f) 52f else PLAY
    /** What the button takes beside and under the cover. */
    const val PLAY_EDGE = PLAY_OUT + PLAY_RING
    /** From there to the name: Shuffle, whose 48 dp begin 13 before the name, starts where Play ends, so neither takes the other's tap. */
    const val NAME_GAP = 8f
    /** Shuffle, Share and More under the name: icons without a box, on every page (4h7: Liked songs still had one), 48 dp to tap (4e9). */
    const val BOX = 40f; const val BOX_CORNER = 12f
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
    class Shape(val w: Float, val h: Float, val tap: Float)
    /** The four shapes, the only ones these pages use (w 0: as wide as its word). */
    val SET: Map<String, Shape> = linkedMapOf(
        "play" to Shape(PLAY, PLAY, PLAY), "round" to Shape(ROUND, ROUND, ROUND), "chip" to Shape(0f, CHIP_H, 48f), "row" to Shape(ROW_ICON, ROW_ICON, ROW_TAP),
    )

    /** The list pages' cover beside the name (owner, 20 Dec, 3k2 / 3k4: SoundCloud-like, more songs on the first screen): the web's
     *  sizes, 150, and 120 on a narrow phone (4e9, mockup A): beside it stay 150 dp for the name and the three icons. */
    fun heroCover(width: Float): Float = if (width < 320f) 96f else if (width <= 340f) 120f else 150f

    /** The name beside the cover: smaller than the old full-width title (42 / 34 sp), held to 40 sp at the biggest font scale. */
    fun heroTitleSp(long: Boolean, fontScale: Float = 1f, narrow: Boolean = false): Float {
        var sp = if (narrow) (if (long) 20f else 26f) else if (long) 26f else 32f
        while (sp > 20f && sp * fontScale > 40f) sp -= 2f
        return sp
    }

    /** The header's height: room for the bar's Back and ⋯ over it, the cover with its Play, and the air under them. */
    fun headerHeight(width: Float): Float = BAR_H + heroCover(width) + PLAY_EDGE + HEAD_AIR
    const val HEAD_AIR = 5f

    /** The bar comes in once the cover has scrolled up under it. [scrolled]: dp the header has gone up by (its item still first). */
    fun barShown(firstIndex: Int, scrolled: Float, cover: Float): Boolean = firstIndex > 0 || scrolled >= cover - BAR_H

    /** Where there is room for the covers across the top: an unfolded phone, a tablet, a phone on its side. A phone upright and a small window have
     *  none (4a5, 23 Dec). */
    fun roomy(width: Float): Boolean = width >= 600f

    /** Room for a bigger header too (4a4): not a phone on its side, where Play would go off the screen. */
    fun big(width: Float, height: Float): Boolean = width >= 600f && height >= 600f

    /** The bigger header: its cover, and where it starts (under Back and the playing song's chip, a little higher than the compact one's). */
    const val BIG_COVER = 168f; const val BIG_TOP = 56f

    /** The bigger header's name: the largest size whose lines, as estimated, keep the name, its facts and the buttons about as high as the cover,
     *  so the songs start no lower. [column]: the name's width in dp. */
    fun bigTitleSp(chars: Int, column: Float, fontScale: Float = 1f): Float {
        val fs = fontScale.coerceAtLeast(.85f)
        fun height(sp: Float) = kotlin.math.ceil(chars * sp * fs * .45f / column.coerceAtLeast(1f)) * sp * fs * 1.2f
        return floatArrayOf(52f, 44f, 36f, 30f).firstOrNull { it * fs <= 68f && height(it) <= 80f } ?: 26f
    }

    /** The covers across the top: under the bar and the header, never more than six tenths of a low screen. */
    fun bandHeight(screenHeight: Float): Float = min(300f, screenHeight * .6f)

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

    /** A list's facts: how many songs and how long (3j9, as the web's). */
    fun statsLine(songs: Int, ms: Long): String {
        val min = (ms / 60_000).toInt()
        return (if (songs == 1) "1 song" else "$songs songs") + " · " + if (min >= 60) "${min / 60} h ${min % 60} min" else "$min min"
    }
}

/** True on a full page: the songs run edge to edge, their names wrap, and their buttons are the set's row size. */
val LocalFullPage = compositionLocalOf { false }

/** One of the page's round actions; [custom] draws it itself (an album's download button, which shows its progress). */
class PageAction(val label: String, val glyph: Glyph, val on: Boolean = false, val custom: (@Composable () -> Unit)? = null, val onClick: () -> Unit)

/**
 * A page's cover that is its Play (4e9): a tap anywhere on it plays the page's songs, and while those are on it pauses and goes on. The round button on its
 * corner shows which, and is what a screen reader (told [what] it plays) and the D-pad find. [play] null: nothing to play, only the cover. The button's room is part of the size.
 */
@Composable
fun PlayCover(what: String, fill: Color, ink: Color, playing: Boolean, play: (() -> Unit)?, disc: Float, modifier: Modifier = Modifier, land: Modifier = Modifier, cover: @Composable () -> Unit) {
    val ring = LocalScheme.current.bottom
    Box(modifier) {
        Box(Modifier.padding(end = FullPage.PLAY_EDGE.dp, bottom = FullPage.PLAY_EDGE.dp).then(if (play == null) Modifier else Modifier.clearAndSetSemantics { }.focusProperties { canFocus = false }
            .clickable(remember { MutableInteractionSource() }, indication = null, onClick = play))) { cover() }
        if (play != null) Box(Modifier.align(Alignment.BottomEnd).then(land).lively(sparks = true).size((disc + 2 * FullPage.PLAY_RING).dp).clip(CircleShape).background(ring).padding(FullPage.PLAY_RING.dp)
            .clip(CircleShape).background(fill).focusRing(CircleShape).semantics { role = Role.Button; contentDescription = if (playing) "Pause" else "Play" }.clickable(onClickLabel = (if (playing) "pause " else "play ") + what, onClick = play),
            contentAlignment = Alignment.Center) { GlyphIcon(if (playing) Glyph.PAUSE else Glyph.PLAY, Modifier.size((disc * .47f).dp), ink) }
    }
}

/** What a page's Play does (4e9): starts [tracks], or, while they are on from this page, pauses and goes on. [on]: they are playing now. */
class PagePlay(val on: Boolean, val press: () -> Unit)

@Composable
internal fun rememberPagePlay(tracks: List<Track>, title: String, djKey: String?, snap: PlayerSnap): PagePlay {
    val app = LocalApp.current
    // by the song as well as the name: two albums can both be called "Greatest Hits"
    val holds = remember(tracks, snap.track?.path) { snap.track?.path?.let { p -> tracks.any { it.path == p } } ?: false }
    val here = holds && app.player.contextName == title && app.player.contextId == djKey
    return PagePlay(here && snap.playing) { if (here) app.player.toggle() else if (tracks.isNotEmpty()) app.player.play(tracks, 0, false, title, djKey) }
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

/** Shuffle, Share and More: three quiet icons under a page's name (4e9, as the web's PageButtons); what has no icon there is in More. Upright and beside the songs. */
@Composable
internal fun PageIcons(title: String, kind: String, art: String?, actions: List<PageAction>, more: List<SheetItem>, nav: PlayerNav, since: Long, modifier: Modifier = Modifier) {
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(2.dp), verticalAlignment = Alignment.CenterVertically) {
        val (row, rest) = actions.partition { it.label in FullPage.ROW_ACTIONS }
        row.forEachIndexed { i, a ->
            Box(Modifier.landsButton(since, i + 1)) {
                if (a.custom != null) Box(Modifier.size(FullPage.ROUND.dp), contentAlignment = Alignment.Center) { a.custom.invoke() }
                else BoxButton(a.glyph, a.label, a.onClick, on = a.on)
            }
        }
        Box(Modifier.landsButton(since, row.size + 1)) {
            BoxButton(Glyph.MORE, "More", { nav.sheet = SheetSpec(title, "", rest.map { a -> SheetItem(a.label, a.glyph) { a.onClick() } } + more, art = art ?: "") })
        }
    }
}

/** The header's small buttons: an icon, its 40 dp ground only while it is [on]; the whole 48 dp takes the tap (4a6, 4e9). */
@Composable
fun BoxButton(icon: Glyph, description: String, onClick: () -> Unit, modifier: Modifier = Modifier, on: Boolean = false, enabled: Boolean = true) {
    val sc = LocalScheme.current
    val shape = RoundedCornerShape(FullPage.BOX_CORNER.dp)
    Box(modifier.lively().size(FullPage.ROUND.dp).semantics { role = Role.Button; contentDescription = description; if (on) stateDescription = "On" }
        .clip(RoundedCornerShape(FullPage.ROUND_CORNER.dp)).clickable(enabled = enabled, onClick = onClick).padding(((FullPage.ROUND - FullPage.BOX) / 2).dp)
        .clip(shape).background(if (on) sc.accent.copy(alpha = .30f) else Color.Transparent).focusRing(shape),
        contentAlignment = Alignment.Center) { GlyphIcon(icon, Modifier.size(22.dp), sc.onBg) }
}

/** Liked songs with nothing liked yet: the heart is the whole cover (the web's .liked-cover). */
@Composable
internal fun LikedHeart(modifier: Modifier) {
    val accent = LocalScheme.current.accent
    Box(modifier.background(accent), contentAlignment = Alignment.Center) { GlyphIcon(Glyph.HEART_FILLED, Modifier.fillMaxSize(.4f), Color(DesignColour.readableOn(accent.toArgb()))) }
}

/** The room between the four squares of [LikedFour], and how round each is. */
private val LIKED_GAP = 6.dp
private val LIKED_ROUND = 14.dp

/**
 * Liked songs' square (4i6, 4k2; the web's Favorites .liked-four): four squares in a square. The heart, two of the songs' covers, and in the last one the same round
 * Play every other page has. A press anywhere on it plays; the button shows which, and is what a screen reader finds. [press] null: a small picture of it, without a button.
 */
@Composable
internal fun LikedFour(arts: List<String>, art: String?, fill: Color, ink: Color, playing: Boolean, press: (() -> Unit)?, modifier: Modifier, land: Modifier = Modifier) {
    val sc = LocalScheme.current; val shape = RoundedCornerShape(LIKED_ROUND); val quiet = sc.onBg.copy(alpha = .08f)
    val covers = if (arts.size == 4) arts.take(2) else listOf(arts.firstOrNull() ?: art)   // (songs of one album: its one cover)
    val tap by rememberUpdatedState(press)   // a finger anywhere on it; no button of its own, so the D-pad and a screen reader find Play alone
    Column(modifier.then(if (press == null) Modifier else Modifier.pointerInput(Unit) { detectTapGestures { tap?.invoke() } }), verticalArrangement = Arrangement.spacedBy(LIKED_GAP)) {
        Row(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(LIKED_GAP)) {
            Box(Modifier.weight(1f).fillMaxHeight().clip(shape).background(sc.accent.copy(alpha = .24f).compositeOver(sc.bottom)), contentAlignment = Alignment.Center) { GlyphIcon(Glyph.HEART_FILLED, Modifier.fillMaxSize(.48f), sc.accent) }
            ArtImage(covers[0], Modifier.weight(1f).fillMaxHeight(), corner = LIKED_ROUND)
        }
        Row(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(LIKED_GAP)) {
            covers.getOrNull(1)?.let { ArtImage(it, Modifier.weight(1f).fillMaxHeight(), corner = LIKED_ROUND) } ?: Box(Modifier.weight(1f).fillMaxHeight().clip(shape).background(quiet))
            androidx.compose.foundation.layout.BoxWithConstraints(Modifier.weight(1f).fillMaxHeight().clip(shape).background(quiet), contentAlignment = Alignment.Center) {
                val disc = minOf(FullPage.disc(maxWidth.value * 2 + LIKED_GAP.value), maxWidth.value * .84f)
                Box(land.then(if (press != null) Modifier.lively(sparks = true) else Modifier).size(disc.dp).clip(CircleShape).background(fill).then(if (press == null) Modifier else Modifier.focusRing(CircleShape)
                    .semantics { role = Role.Button; contentDescription = if (playing) "Pause" else "Play" }.clickable(onClickLabel = (if (playing) "pause" else "play") + " Liked songs", onClick = press)),
                    contentAlignment = Alignment.Center) { GlyphIcon(if (playing) Glyph.PAUSE else Glyph.PLAY, Modifier.size((disc * .47f).dp), ink) }
            }
        }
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
    art: String?, title: String, kind: String, nav: PlayerNav, since: Long, playFill: Color, playInk: Color, play: PagePlay,
    actions: List<PageAction>, more: List<SheetItem>, coverMod: Modifier = Modifier, mosaic: List<String> = emptyList(), round: Boolean = false, liked: Boolean = false,
    under: @Composable ColumnScope.() -> Unit, after: (@Composable () -> Unit)? = null,
    band: List<String> = emptyList(), roomier: Boolean = false, fold: Boolean = false,
    list: @Composable (header: @Composable () -> Unit, state: LazyListState) -> Unit,
) {
    val sc = LocalScheme.current
    val density = LocalDensity.current
    val cfg = LocalConfiguration.current
    val motion = Tweaks.motion
    BoxWithConstraints(Modifier.fillMaxSize()) {
        // the cover beside the name on the plain page, with the buttons on it and under the name (owner, 20 Dec, 3k2 / 3k4: "…"; "…"): about six songs on the first screen of a 390 x 844 phone, not two
        // where there is room the covers lie across the top (4a5) and an album's or playlist's header is bigger (4a4)
        val across = if (FullPage.roomy(cfg.screenWidthDp.toFloat())) band else emptyList()
        val big = roomier && FullPage.big(cfg.screenWidthDp.toFloat(), cfg.screenHeightDp.toFloat())
        val heroDp = if (big) FullPage.BIG_COVER else FullPage.heroCover(maxWidth.value)
        val top = if (big) FullPage.BIG_TOP else FullPage.BAR_H
        val coverDp = heroDp + top   // the sticky bar comes in once the cover row has gone up under it
        val narrow = maxWidth.value <= 340f
        val column = maxWidth.value - 2 * FullPage.SIDE - heroDp - FullPage.PLAY_EDGE - FullPage.NAME_GAP
        val moreItems = actions.map { a -> SheetItem(a.label, a.glyph) { a.onClick() } } + more   // (all of them: once the bar is there the icons under the name are gone. Without the first three, Shuffle, Save offline and Edit were nowhere, 24 Dec, 4e9)
        // a playlist, a made list, an album: the cover behind the top, folding into the bar (4x6, FoldPageUi.kt)
        if (fold) {
            val quiet = remember(sc) { Scheme(sc.top, sc.bottom, sc.accent, sc.onBg, sc.onBg.copy(alpha = .9f), sc.card, sc.cardBorder, sc.dark) }
            FoldPage(art, title, mosaic, nav, since, playFill, playInk, play, actions, more, coverMod,
                under = { Column(verticalArrangement = Arrangement.spacedBy(4.dp)) { androidx.compose.runtime.CompositionLocalProvider(LocalScheme provides quiet) { under() } } }, list = list)
            return@BoxWithConstraints
        }
        val state = rememberLazyListState()
        // Liked songs: the first song's cover behind the top, its colour down the page (4e0, 4e1); its small buttons are every page's own, without a box (4h7)
        if (liked) PageCover(art, playFill) { if (state.firstVisibleItemIndex > 0) null else state.firstVisibleItemScrollOffset }
        if (across.isNotEmpty()) CoverBand(across, FullPage.bandHeight(cfg.screenHeightDp.toFloat()).dp) { if (state.firstVisibleItemIndex > 0) null else state.firstVisibleItemScrollOffset }
        val buttons: @Composable (Modifier) -> Unit = { place -> PageIcons(title, kind, art, actions, more, nav, since, place.fillMaxWidth()) }
        val header: @Composable () -> Unit = {
            Column {
                // room for the bar's Back and ⋯, which float over the top of the page
                androidx.compose.foundation.layout.Spacer(Modifier.height(top.dp))
                Row(Modifier.fillMaxWidth().padding(horizontal = FullPage.SIDE.dp), horizontalArrangement = Arrangement.spacedBy(FullPage.NAME_GAP.dp),
                    verticalAlignment = Alignment.CenterVertically) {
                    // the cover grows a little and fades as it leaves (read while drawing: scrolling redraws, it does not recompose)
                    val fade = Modifier.graphicsLayer {
                        val y = if (state.firstVisibleItemIndex == 0) state.firstVisibleItemScrollOffset / density.density else coverDp
                        val m = FullPage.coverMotion(y, heroDp, motion)
                        scaleX = m.scale; scaleY = m.scale; alpha = m.alpha
                    }
                    // (on a wide screen its covers lie across the top as well, 4a5: this one is the button)
                    if (liked && (mosaic.isNotEmpty() || art != null)) LikedFour(mosaic, art, playFill, playInk, play.on, play.press, fade.padding(end = FullPage.PLAY_EDGE.dp, bottom = FullPage.PLAY_EDGE.dp).size(heroDp.dp), Modifier.landsButton(since, 0))
                    else PlayCover(title, playFill, playInk, play.on, play.press, FullPage.disc(heroDp), fade, Modifier.landsButton(since, 0)) { Box(Modifier.size(heroDp.dp).clip(if (round) CircleShape else RoundedCornerShape(14.dp))) {
                        // a playlist of many albums: four of their covers, as the web's mosaic
                        // (the four take the flight in from the card as an album's cover does: [coverMod], 3c8)
                        if (liked) LikedHeart(Modifier.fillMaxSize())
                        else if (mosaic.size == 4) Column(Modifier.fillMaxSize().then(coverMod)) {
                            for (r in 0..1) Row(Modifier.weight(1f)) { for (k in 0..1) ArtImage(mosaic[r * 2 + k], Modifier.weight(1f).fillMaxHeight(), corner = 0.dp) }
                        } else ArtImage(art, Modifier.fillMaxSize().then(coverMod), corner = 0.dp, full = true)
                    } }
                    // (its middle on the cover's, not on the button's foot)
                    Column(Modifier.weight(1f).padding(bottom = FullPage.PLAY_EDGE.dp).landsName(since), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        // wraps to four lines, never "…" (NoCutText shrinks a little last)
                        SerifTitle(title, size = if (big) FullPage.bigTitleSp(title.length, column, cfg.fontScale) else FullPage.heroTitleSp(title.length > SleeveText.LONG_TITLE, cfg.fontScale, narrow), maxLines = 4)
                        Column(Modifier.entranceRise(since, 2), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            // on the cover the quiet words need nearly the full ink: 70 % white went under 4.5 to 1 on a white cover (4e0, as the web's --dim there)
                            if (liked) androidx.compose.runtime.CompositionLocalProvider(LocalScheme provides remember(sc) { Scheme(sc.top, sc.bottom, sc.accent, sc.onBg, sc.onBg.copy(alpha = .96f), sc.card, sc.cardBorder, sc.dark) }) { under() }
                            else under()
                        }
                        // (the first one's drawing under the name's first letter)
                        buttons(Modifier.offset(x = -((FullPage.ROUND - 22f) / 2).dp))
                    }
                }
                androidx.compose.foundation.layout.Spacer(Modifier.height(FullPage.HEAD_AIR.dp))
                if (after != null) Box(Modifier.padding(horizontal = FullPage.SIDE.dp)) { after() }
            }
        }
        androidx.compose.runtime.CompositionLocalProvider(LocalFullPage provides true) { list(header, state) }
        StickyBar(state, coverDp, art, title, nav, play, playFill, playInk, moreItems, kind, motion, mini = FullPage.barMini(maxWidth.value, cfg.fontScale))
    }
}

/** The bar over the page: only Back at first; once the cover is under it the bar turns solid and the small cover, the name, Play and ⋯
 *  come in (sliding and growing; at once with motion off). The playing song's chip sits in it as in every top bar. */
@Composable
private fun StickyBar(state: LazyListState, coverDp: Float, art: String?, title: String, nav: PlayerNav, play: PagePlay, playFill: Color, playInk: Color,
                      more: List<SheetItem>, kind: String, motion: Boolean, mini: Boolean) {
    val sc = LocalScheme.current
    val density = LocalDensity.current
    val shown by remember(coverDp) { derivedStateOf { FullPage.barShown(state.firstVisibleItemIndex, state.firstVisibleItemScrollOffset / density.density, coverDp) } }
    val p by animateFloatAsState(if (shown) 1f else 0f, if (motion) tween(Moves.EASE_MS, easing = MoveEase) else snap(), label = "bar")
    Box(Modifier.fillMaxWidth().height(FullPage.BAR_H.dp)) {
        // the solid ground slides down from the top edge as it comes in
        Box(Modifier.fillMaxSize().graphicsLayer { translationY = -(1f - p) * size.height; alpha = p }.background(sc.bottom))
        Row(Modifier.fillMaxSize().padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (nav.stack.size > 1) IconAction(Glyph.BACK, "Back", { nav.pop() }, size = FullPage.ROUND.dp)
            HeaderWithChip(Modifier.weight(1f), title = true) {
                Row(Modifier.graphicsLayer { alpha = p; translationY = (1f - p) * 10.dp.toPx() }.then(if (!shown) Modifier.clearAndSetSemantics { } else Modifier),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (mini) ArtImage(art, Modifier.size(FullPage.MINI.dp).graphicsLayer { val s = .6f + .4f * p; scaleX = s; scaleY = s }, thumb = true, corner = 8.dp)
                    KitTxt(title, KitStyle.BODY, ipod = 16f, weight = FontWeight.SemiBold, maxLines = 2)
                }
            }
            // Play grows in with the bar; it takes no taps while hidden
            Box(Modifier.size(FullPage.ROUND.dp).graphicsLayer { val s = .5f + .5f * p; scaleX = s; scaleY = s; alpha = p }.clip(RoundedCornerShape(FullPage.ROUND_CORNER.dp)).background(playFill)
                .then(if (shown) Modifier.lively(sparks = true).semantics { role = Role.Button; contentDescription = if (play.on) "Pause" else "Play" }.clickable(onClickLabel = (if (play.on) "pause " else "play ") + title, onClick = play.press) else Modifier.clearAndSetSemantics { }),
                contentAlignment = Alignment.Center) { GlyphIcon(if (play.on) Glyph.PAUSE else Glyph.PLAY, Modifier.size(FullPage.ROW_ICON.dp), playInk) }
            // (the header has its own while it is on screen)
            if (more.isNotEmpty() && shown) Box(Modifier.graphicsLayer { alpha = p }) { IconAction(Glyph.MORE, "More", { nav.sheet = SheetSpec(title, "", more, art = art ?: "") }, size = FullPage.ROUND.dp) }
        }
    }
}
