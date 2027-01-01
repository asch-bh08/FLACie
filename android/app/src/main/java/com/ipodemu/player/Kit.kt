package com.ipodemu.player

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.MutableTransitionState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.VisibilityThreshold
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.ui.graphics.toArgb
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.nestedscroll.nestedScroll

/*
 * The kit: the one set of building blocks every modern screen is made of, matching "The one design" in docs/plans/one-app-overhaul.md and the web's
 * kit.css, so the phone and the web are one app. Screens use these (or the old names, now thin wrappers over them); new code must not size text
 * by hand (KitLintTest fails on a new Txt(size = number)). The iPod themes keep their own widgets.
 */

/** The colour, radius and size tokens (the web's names). */
object Kit {
    // the web's slate ground (owner decision 1 of the plan), the same surfaces, line and ink as app.css
    val bg = Color(0xFF101416)
    val surface = Color(0xFF15151A); val surface2 = Color(0xFF1E1E25); val surface3 = Color(0xFF282832)
    val line = Color(0xFF2A2A33)
    val ink = Color(0xFFF4F3F7); val dim = Color(0xFFA9A6B3); val faint = Color(0xFF6F6C78)
    /** The accent until a cover gives one (screens read the live one from LocalScheme). */
    val pink = Color(0xFFFF4D73)
    val glassFill = KitTokens.glassFill
    val glassRim = KitTokens.glassRim
    /** Ink for tags: Hi-Res amber (and the dark text on it), streaming blue, playing green. */
    val amber = Color(0xFFFFC857); val onAmber = Color(0xFF2A1D00)
    val cloud = Color(0xFF6DB3FF)
    val green = Color(0xFF4EE0A1)
    val tagInk = Color(0xB3FFFFFF)

    /** One button shape (owner, 26 Nov: "…"): every button is this rounded
     *  rectangle, main, small, slot and icon alike; the small one's shorter body takes 16 so it reads as the same shape. Tags stay pills. */
    val rButton = KitTokens.rButton; val rButtonSmall = KitTokens.rButtonSmall   // (design/tokens.json, shared with the web)
    val rCard = KitTokens.rCard; val rSlot = KitTokens.rSlot; val rFormat = KitTokens.rFormat
    /** Never a smaller touch target than this, tight or not. */
    val touch = KitTokens.touch

    /** The sizes of the pieces: big by default (owner, 26 Nov: "…"), one step down only when the screen is [tight]. */
    fun sizes(tight: Boolean): KitSizes = if (tight) TIGHT else BIG
    /** A button's corner: inside a rounded card it follows the card's curve (owner, 19 Dec, 3a3 "Corners b"), on its own the full 16. */
    fun cornerFor(inCard: Boolean): Dp = if (inCard) KitTokens.rInCard else KitTokens.rButton
    private val BIG = KitTokens.big
    private val TIGHT = KitTokens.tight
    /** The play row at the same step (fixed sizes, the web's too). */
    fun transport(tight: Boolean, short: Boolean = false): TransportSizes = if (short) KitTokens.transportShort else if (tight) KitTokens.transportTight else KitTokens.transportBig

    /** Toasts: a plain note goes after 2.5 s, one with Undo stays 5 s so there is time to reach it. */
    fun toastMs(hasAction: Boolean): Long = if (hasAction) 5_000L else 2_500L
}

// ---- the five text styles ------------------------------------------------------------------------------------------

/** One size step of the kit (visible heights; touch targets are never under [Kit.touch]). */
class KitSizes(val main: Dp, val small: Dp, val slot: Dp, val icon: Dp, val row: Dp, val cover: Dp, val coverR: Dp)

/**
 * The fit rule (NowPlayingFit's idea for every screen): the big sizes unless the room is too small for them. A short window (a phone on its side,
 * the Fold's cover screen, a split screen) or a very narrow one steps down; every phone in the size list (360 × 640 up) stays big upright.
 */
object KitFit {
    fun tight(widthDp: Float, heightDp: Float): Boolean = widthDp < KitTokens.TIGHT_BELOW_W || heightDp < KitTokens.TIGHT_BELOW_H
}

/** A screen that measured its own room (BoxWithConstraints) can say tight or not here; null = decide from the window. */
val LocalKitTight = androidx.compose.runtime.compositionLocalOf<Boolean?> { null }
/** True inside a [GlassCard]: the buttons there take the card's inner corner. */
val LocalInCard = androidx.compose.runtime.compositionLocalOf { false }
@Composable fun buttonCorner(): Dp = Kit.cornerFor(LocalInCard.current)

@Composable
fun kitTight(): Boolean = LocalKitTight.current ?: androidx.compose.ui.platform.LocalConfiguration.current.let { KitFit.tight(it.screenWidthDp.toFloat(), it.screenHeightDp.toFloat()) }

@Composable
fun kitSizes(): KitSizes = Kit.sizes(kitTight())

/** The five named styles. Sizes are sp; Title and Section put the last word in italics. */
object KitText {
    fun title(color: Color, align: TextAlign = TextAlign.Start) =
        TextStyle(color = color, fontSize = KitTokens.TITLE.sp, fontFamily = DesignFonts.serif, textAlign = align, lineHeight = (KitTokens.TITLE * 1.05f).sp, letterSpacing = (-0.01f).em)
    fun section(color: Color, align: TextAlign = TextAlign.Start) =
        TextStyle(color = color, fontSize = KitTokens.SECTION.sp, fontFamily = DesignFonts.serif, textAlign = align, lineHeight = (KitTokens.SECTION * 1.1f).sp, letterSpacing = (-0.01f).em)
    fun body(color: Color, weight: FontWeight = FontWeight.Normal, align: TextAlign = TextAlign.Start) =
        TextStyle(color = color, fontSize = KitTokens.BODY.sp, fontFamily = DesignFonts.sans, fontWeight = weight, textAlign = align)
    fun small(color: Color, weight: FontWeight = FontWeight.Normal, align: TextAlign = TextAlign.Start) =
        TextStyle(color = color, fontSize = KitTokens.SMALL.sp, fontFamily = DesignFonts.sans, fontWeight = weight, textAlign = align)
    fun label(color: Color, align: TextAlign = TextAlign.Start) =
        TextStyle(color = color, fontSize = KitTokens.LABEL.sp, fontFamily = DesignFonts.mono, fontWeight = FontWeight.Medium, letterSpacing = KitTokens.LABEL_TRACK.em, textAlign = align)

    /** A Title or Section's two parts: the words in the upright serif and the last one in italics (no italics for a bare number). */
    fun titleParts(text: String): Pair<String, String> = splitLastWords(text, if (text.isNotBlank() && text.none { it.isLetter() }) -1 else 1)
}

// never cut with "…" (owner, 7 Dec): a line too long shrinks a little, then rolls (NoCut.kt)
@Composable
private fun KitTextLine(text: AnnotatedString, style: TextStyle, modifier: Modifier, maxLines: Int, onTooLong: (() -> Unit)? = null) =
    NoCutText(text, modifier, style, maxLines, onTooLong)

/** Plain words take BasicText's String path: cheaper to lay out than an AnnotatedString, which counted on a 10,000-song list's rows (29 Nov). */
@Composable
private fun KitTextLine(text: String, style: TextStyle, modifier: Modifier, maxLines: Int, onTooLong: (() -> Unit)? = null) =
    NoCutText(text, modifier, style, maxLines, onTooLong)

/** A screen's heading: serif 30, the last word in italics. */
@Composable
fun Title(text: String, modifier: Modifier = Modifier, color: Color = LocalScheme.current.onBg, maxLines: Int = 1, align: TextAlign = TextAlign.Start) {
    val s = remember(text) { KitText.titleParts(text).let { (a, b) -> titleString(a, b) } }
    KitTextLine(s, KitText.title(color, align), modifier, maxLines)
}

/** A section's heading: serif 24, the last word in italics. */
@Composable
fun Section(text: String, modifier: Modifier = Modifier, color: Color = LocalScheme.current.onBg, maxLines: Int = 1, align: TextAlign = TextAlign.Start) {
    val s = remember(text) { KitText.titleParts(text).let { (a, b) -> titleString(a, b) } }
    KitTextLine(s, KitText.section(color, align), modifier, maxLines)
}

private fun titleString(lead: String, last: String) = androidx.compose.ui.text.buildAnnotatedString {
    append(lead)
    pushStyle(androidx.compose.ui.text.SpanStyle(fontStyle = androidx.compose.ui.text.font.FontStyle.Italic)); append(last); pop()
}

/** Running text and row titles: sans 15 (SemiBold for a row's title). */
@Composable
fun Body(text: String, modifier: Modifier = Modifier, color: Color = LocalScheme.current.onBg, weight: FontWeight = FontWeight.Normal, maxLines: Int = 1, align: TextAlign = TextAlign.Start, onTooLong: (() -> Unit)? = null) =
    KitTextLine(text, KitText.body(color, weight, align), modifier, maxLines, onTooLong)

/** Second lines, notes and hints: sans 13, dim. */
@Composable
fun Small(text: String, modifier: Modifier = Modifier, color: Color = LocalScheme.current.onBgDim, weight: FontWeight = FontWeight.Normal, maxLines: Int = 1, align: TextAlign = TextAlign.Start, onTooLong: (() -> Unit)? = null) =
    KitTextLine(text, KitText.small(color, weight, align), modifier, maxLines, onTooLong)

/** Counts, times and group names: DM Mono 11 in spaced capitals. */
@Composable
fun Label(text: String, modifier: Modifier = Modifier, color: Color = LocalScheme.current.onBgDim, maxLines: Int = 1, align: TextAlign = TextAlign.Start) =
    KitTextLine(remember(text) { text.uppercase() }, KitText.label(color, align), modifier, maxLines)

enum class KitStyle { TITLE, SECTION, BODY, SMALL, LABEL }

/**
 * Text on a screen both themes share (owner, 28 Nov: snap the modern screens to the five styles, keep the iPod's sizes): the kit [style] on the
 * modern look; on an iPod skin its own face at [ipod] sp, as before (deliberate exceptions, KitLintTest lists them). [color] is the ink on both
 * unless given, as Txt drew it.
 */
@Composable
fun KitTxt(
    text: String, style: KitStyle, ipod: Float, modifier: Modifier = Modifier, color: Color = LocalScheme.current.onBg,
    weight: FontWeight = FontWeight.Normal, maxLines: Int = 1, align: TextAlign = TextAlign.Start,
    /** the line would have to roll: a caller with a shorter wording switches to it (a song row drops the album) */
    onTooLong: (() -> Unit)? = null,
) {
    if (!LocalStyle.current.modern) { Txt(text, modifier, size = ipod, weight = weight, color = color, maxLines = maxLines, align = align, onTooLong = onTooLong); return }
    when (style) {
        KitStyle.TITLE -> Title(text, modifier, color, maxLines, align)
        KitStyle.SECTION -> Section(text, modifier, color, maxLines, align)
        KitStyle.BODY -> Body(text, modifier, color, weight, maxLines, align, onTooLong)
        KitStyle.SMALL -> Small(text, modifier, color, weight, maxLines, align, onTooLong)
        KitStyle.LABEL -> Label(text, modifier, color, maxLines, align)
    }
}

/** A tile at the top of a song's sheet: its icon on glass (no word: its name is its description), 60 dp tall; on (a favourite) in the accent. */
@Composable
private fun SheetTile(item: SheetItem, colours: SheetColours, accent: Color, modifier: Modifier, words: Boolean, onClick: () -> Unit) {
    val shape = RoundedCornerShape(Kit.rButton)
    Column(
        modifier.lively().heightIn(min = if (words) 76.dp else 60.dp).clip(shape).background(colours.ink.copy(alpha = .08f))
            .semantics(mergeDescendants = true) { role = Role.Button; contentDescription = item.label; if (item.selected) stateDescription = "On" }.clickable(enabled = item.enabled, onClick = onClick).faintUnless(item.enabled).then(if (words) Modifier.padding(6.dp) else Modifier),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterVertically),
    ) {
        // four of them: icons only (owner, 28 Nov: "…"); the name is the tile's description
        GlyphIcon(item.glyph, Modifier.size(28.dp), if (item.selected) accent else colours.ink)
        // (at the biggest letters on the narrowest phone "playlist" broke as playlis/t: there they grow only as far as the longest word fits, 3r5)
        if (words) WholeWords(item.label, (minOf(androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp, 560) - 48) / 3f - 12f, 15f) {
            KitTxt(item.label, KitStyle.BODY, ipod = 14f, color = colours.ink, weight = FontWeight.SemiBold, maxLines = 2, align = TextAlign.Center)
        }
    }
}

/** Big letters in a narrow tile grow only as far as the longest word of [label] still stands on one line: [room] dp wide, letters of [sp]. Never under their usual size. */
@Composable
internal fun WholeWords(label: String, room: Float, sp: Float, content: @Composable () -> Unit) {
    val d = androidx.compose.ui.platform.LocalDensity.current
    val most = (room / (label.split(' ').maxOf { it.length } * sp * .57f)).coerceAtLeast(1f)
    androidx.compose.runtime.CompositionLocalProvider(androidx.compose.ui.platform.LocalDensity provides if (d.fontScale > most) androidx.compose.ui.unit.Density(d.density, most) else d, content = content)
}

// ---- buttons -------------------------------------------------------------------------------------------------------

/** How anything that can't be used now looks, button or row (3t3): the whole of it this faint, never a colour of its own. */
fun Modifier.faintUnless(usable: Boolean): Modifier = graphicsLayer { alpha = if (usable) 1f else KitTokens.DISABLED }

enum class MainKind { PRIMARY, SECONDARY }

/**
 * The main button: a 56 dp rounded rectangle (52 when tight), sans 15/600. Primary is filled with the cover's colour (the live accent unless [fill] says otherwise), Secondary
 * with its darker tone (Play / Shuffle). The ink is worked out for the fill when not given.
 */
@Composable
fun MainButton(
    text: String, onClick: () -> Unit, modifier: Modifier = Modifier, icon: Glyph? = null, kind: MainKind = MainKind.PRIMARY,
    fill: Color? = null, ink: Color? = null, enabled: Boolean = true,
) {
    val sc = LocalScheme.current
    val bg = fill ?: if (kind == MainKind.PRIMARY) sc.accent else Kit.surface3
    val fg = ink ?: Color(DesignColour.readableOn(bg.toArgbInt()))
    val shape = RoundedCornerShape(buttonCorner())
    Row(
        modifier.lively().height(kitSizes().main).clip(shape).background(bg).faintUnless(enabled)
            .semantics { role = Role.Button }.focusRing(shape).clickable(enabled = enabled, onClick = onClick).padding(horizontal = 22.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center,
    ) {
        if (icon != null) { GlyphIcon(icon, Modifier.size(18.dp), fg); if (text.isNotEmpty()) Box(Modifier.width(9.dp)) }
        if (text.isNotEmpty()) NoCutText(text, style = TextStyle(color = fg, fontSize = 15.sp, fontFamily = DesignFonts.sans, fontWeight = FontWeight.SemiBold))
    }
}

/**
 * The small button: an outlined rounded rectangle 44 dp to see (40 when tight) and 48 dp to touch, sans 15/600; the chosen one is filled with the ink (dark text on it). Filters,
 * tabs, settings choices and every quiet action. The fill fades in and out as it is chosen.
 */
@Composable
fun SmallButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, selected: Boolean = false, icon: Glyph? = null, enabled: Boolean = true, padX: Dp = KitTokens.chipPadX, textSp: Float = KitTokens.CHIP_TEXT,
                /** a colour for the word, icon and edge (the web's red "Delete playlist"); null: the ink */ tint: Color? = null) {
    val tick = rememberTick()
    val sc = LocalScheme.current
    val shape = RoundedCornerShape(Kit.rButtonSmall)
    val h = kitSizes().small
    val chosen = chosenState(selected, "chip")   // (read only where it is drawn: read here, the whole chip was composed and its word measured again in every frame, 4t4)
    val red = tint ?: DangerInk.of(text, sc.onBg)
    val ink = red ?: sc.onBg
    val fg = { androidx.compose.ui.graphics.lerp(ink, Kit.bg, chosen.value) }
    // (no press dip: with one per button, lists with button headers scrolled at half the frames on the emulator, 10 Nov)
    Row(
        modifier.lively().pickPop(selected).heightIn(min = Kit.touch).clip(shape)
            .semantics { role = Role.Button; this.selected = selected }
            .clickable(enabled = enabled, onClick = tick(onClick)).padding(vertical = (Kit.touch - h).coerceAtLeast(0.dp) / 2)
            .height(h).clip(shape).faintUnless(enabled)
            .drawWithContent {
                val k = chosen.value
                drawRect(sc.onBg.copy(alpha = sc.onBg.alpha * k)); drawContent()
                // (the edge as Modifier.border draws it)
                val w = kotlin.math.ceil(1.dp.toPx()); val r = minOf(Kit.rButtonSmall.toPx(), size.minDimension / 2) - w / 2
                drawRoundRect(ink.copy(alpha = (if (red != null) .55f else .28f) * (1f - k)), Offset(w / 2, w / 2), androidx.compose.ui.geometry.Size(size.width - w, size.height - w),
                    androidx.compose.ui.geometry.CornerRadius(r), androidx.compose.ui.graphics.drawscope.Stroke(w))
            }
            .padding(horizontal = padX),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center,
    ) {
        if (icon != null) { GlyphIcon(icon, Modifier.size(KitTokens.chipIcon), fg); if (text.isNotEmpty()) Box(Modifier.width(KitTokens.chipGap)) }
        if (text.isNotEmpty()) NoCutText(text, style = TextStyle(color = if (selected) Kit.bg else ink, fontSize = textSp.sp, fontFamily = DesignFonts.sans, fontWeight = FontWeight.SemiBold), colour = { fg() })
    }
}

/**
 * The slot the owner likes: a rounded rectangle 60 dp tall (52 when tight, radius 18) on glass, an icon over its word; on = filled with the ink. Every row of quiet
 * actions uses it (Now Playing, playlist, album, artist, a Devices card). [compact] is Now Playing's short-screen step: 40 dp, the word alone.
 * [fill], [ink] and [onInk] let Now Playing keep its darker glass and cream ink over the cover's colours.
 */
@Composable
fun Slot(
    word: String, icon: Glyph, onClick: () -> Unit, modifier: Modifier = Modifier, on: Boolean = false, description: String = word,
    tab: Boolean = false, compact: Boolean = false, fill: Color = Kit.glassFill, ink: Color = LocalScheme.current.onBg, onInk: Color = Kit.bg,
    rim: Boolean = true,
    /** the icon alone, a size up (owner, 28 Nov: "…"); [word] stays its name for screen readers via [description] */
    iconOnly: Boolean = false,
    /** a small count on the icon's corner (the profile menu's Downloads: songs coming in now; owner, 15 Dec); 0 = none */
    badge: Int = 0,
) {
    val tick = rememberTick()
    val shape = RoundedCornerShape(Kit.rSlot)
    Column(
        modifier.lively().pickPop(on).height(if (compact) 40.dp else kitSizes().slot).clip(shape).background(if (on) ink else fill)
            .then(if (rim && !on) Modifier.border(1.dp, Kit.glassRim, shape) else Modifier).focusRing(shape)
            .semantics(mergeDescendants = true) { contentDescription = description; role = if (tab) Role.Tab else Role.Button; if (on) stateDescription = "Selected" }
            .clickable(onClick = tick(onClick)).padding(horizontal = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(3.dp, Alignment.CenterVertically),
    ) {
        val fg = if (on) onInk else ink
        if (iconOnly) { GlyphIcon(icon, Modifier.size(if (compact) 22.dp else 26.dp), fg); return@Column }
        if (!compact) Box {
            GlyphIcon(icon, Modifier.size(22.dp), fg)
            if (badge > 0) Box(Modifier.align(Alignment.TopEnd).offset(x = 12.dp, y = (-6).dp).heightIn(min = 16.dp).widthIn(min = 16.dp)
                .clip(RoundedCornerShape(8.dp)).background(LocalScheme.current.accent).padding(horizontal = 4.dp), contentAlignment = Alignment.Center) {
                androidx.compose.foundation.text.BasicText(if (badge > 99) "99+" else "$badge", style = TextStyle(color = Kit.bg, fontSize = 11.sp, fontFamily = DesignFonts.sans, fontWeight = FontWeight.Bold))
            }
        }
        NoCutText(word, style = TextStyle(color = fg, fontSize = 13.sp, fontFamily = DesignFonts.sans, fontWeight = FontWeight.SemiBold))
    }
}

/** An icon button: a 52 dp rounded square of glass (48 when tight), never under a 48 dp touch target; on = the icon in the accent. */
@Composable
fun IconButton(icon: Glyph, description: String, onClick: () -> Unit, modifier: Modifier = Modifier, on: Boolean = false, tint: Color = LocalScheme.current.onBg) {
    val tick = rememberTick()
    val accent = LocalScheme.current.accent
    val d = kitSizes().icon
    val corner = RoundedCornerShape(buttonCorner())
    Box(
        modifier.lively().pickPop(on).size(maxOf(d, Kit.touch)).clip(corner).semantics { contentDescription = description; role = Role.Button; if (on) stateDescription = "On" }
            .clickable(onClick = tick(onClick)),
        contentAlignment = Alignment.Center,
    ) {
        Box(Modifier.size(d).clip(corner).background(Kit.glassFill).border(1.dp, Kit.glassRim, corner), contentAlignment = Alignment.Center) {
            GlyphIcon(icon, Modifier.size(22.dp), if (on) accent else tint)
        }
    }
}

// ---- tags ----------------------------------------------------------------------------------------------------------

/** What a status tag says, which picks its ink. */
enum class StatusTone { PLAIN, ACCENT, ON, OFF, HIRES, CLOUD }

/** The tags' colour rules as plain ARGB ints, so they can be unit-tested. */
object KitTags {
    /** The ink of a status tag ([accent] is the live accent's ARGB). */
    fun statusInk(tone: StatusTone, accent: Int): Int = when (tone) {
        StatusTone.ACCENT -> accent
        StatusTone.ON -> 0xFF4EE0A1.toInt()
        StatusTone.HIRES -> 0xFFFFC857.toInt()
        StatusTone.CLOUD -> 0xFF6DB3FF.toInt()
        StatusTone.PLAIN, StatusTone.OFF -> 0xB3FFFFFF.toInt()
    }

    /** The rim is fainter for the quiet tones, so the ones that say something stand out. */
    fun rimAlpha(tone: StatusTone): Float = if (tone == StatusTone.PLAIN || tone == StatusTone.OFF) .35f else .6f

    /** The tone for the spec's status words (This device, Playing, Offline, Streaming, Recently downloaded); anything else is plain. */
    fun toneFor(word: String): StatusTone = when (word.trim().lowercase()) {
        "this device" -> StatusTone.ACCENT
        "playing", "recently downloaded", "on this phone" -> StatusTone.ON
        "offline" -> StatusTone.OFF
        "streaming" -> StatusTone.CLOUD
        "hi-res", "✦ hi-res" -> StatusTone.HIRES
        else -> StatusTone.PLAIN
    }

    /** A format tag is the Hi-Res amber one when its words say Hi-Res. */
    fun formatIsHiRes(text: String): Boolean = text.trim().uppercase().let { it.startsWith("HI-RES") || it.startsWith("✦ HI-RES") }
}

/** A status tag: an outlined pill, sans 11.5/600 (the Devices tag). [compact] trims the padding for a narrow row. */
@Composable
fun StatusTag(text: String, tone: StatusTone = KitTags.toneFor(text), modifier: Modifier = Modifier, compact: Boolean = false) {
    val ink = Color(KitTags.statusInk(tone, LocalScheme.current.accent.toArgbInt()))
    val shape = RoundedCornerShape(50)
    Box(modifier.clip(shape).border(1.dp, ink.copy(alpha = KitTags.rimAlpha(tone)), shape).padding(horizontal = if (compact) 7.dp else 10.dp, vertical = if (compact) 0.dp else 3.dp)) {
        NoCutText(text, style = TextStyle(color = ink, fontSize = 11.sp, fontFamily = DesignFonts.sans, fontWeight = FontWeight.SemiBold))
    }
}

/**
 * A format tag, the Now Playing one the owner liked: DM Mono capitals 10.5, radius 5, filled. HI-RES is amber; the rest a quiet fill unless [bg] / [fg]
 * say otherwise (Now Playing tints them with the cover). Only where the format matters.
 */
@Composable
fun FormatTag(text: AnnotatedString, modifier: Modifier = Modifier, bg: Color? = null, fg: Color? = null) {
    if (text.text.isBlank()) return
    val hi = KitTags.formatIsHiRes(text.text)
    val fill = bg ?: if (hi) Kit.amber else Color(0x1FFFFFFF)
    val ink = fg ?: if (hi) Kit.onAmber else Kit.ink
    NoCutText(
        AnnotatedString(text.text.uppercase(), text.spanStyles, text.paragraphStyles),
        modifier.clip(RoundedCornerShape(Kit.rFormat)).background(fill).padding(horizontal = 7.dp, vertical = 4.dp),
        style = TextStyle(color = ink, fontSize = 11.sp, fontFamily = DesignFonts.mono, fontWeight = FontWeight.SemiBold, letterSpacing = .06f.em),
    )
}

@Composable
fun FormatTag(text: String, modifier: Modifier = Modifier, bg: Color? = null, fg: Color? = null) = FormatTag(AnnotatedString(text), modifier, bg, fg)

// ---- card, row, empty ----------------------------------------------------------------------------------------------

/** The card: glass with a hairline rim, radius 22. [rim] lets a live card (the playing device) take the accent. */
@Composable
fun GlassCard(modifier: Modifier = Modifier, rim: Color = Kit.glassRim, padding: Dp = 14.dp, spacing: Dp = 10.dp, content: @Composable ColumnScope.() -> Unit) {
    val shape = RoundedCornerShape(Kit.rCard)
    Column(
        modifier.fillMaxWidth().clip(shape).background(Kit.glassFill).border(1.dp, rim, shape).padding(padding),
        verticalArrangement = Arrangement.spacedBy(spacing),
    ) { androidx.compose.runtime.CompositionLocalProvider(LocalInCard provides true) { content() } }
}

/**
 * The list row: 72 dp (64 when tight), a 52 dp cover (radius 10; 44/8 when tight), the title in Body 600 over a Small second line, and at the right the time (Label) and ⋯.
 * [leading] replaces the cover (a device's badge, a playlist's glyph); a null [onMore] leaves the ⋯ out.
 */
@Composable
fun SongRow(
    title: String, second: String?, onClick: () -> Unit, modifier: Modifier = Modifier, artKey: String? = null, time: String? = null,
    onMore: (() -> Unit)? = null, now: Boolean = false, leading: (@Composable () -> Unit)? = null,
) {
    val sc = LocalScheme.current
    val z = kitSizes()
    Row(
        modifier.lively().fillMaxWidth().heightIn(min = z.row).clickable(onClick = onClick).padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (leading != null) leading() else ArtImage(artKey, Modifier.size(z.cover), thumb = true, corner = z.coverR)
        Column(Modifier.weight(1f)) {
            Body(title, color = if (now) sc.accent else sc.onBg, weight = FontWeight.SemiBold)
            if (!second.isNullOrBlank()) Small(second)
        }
        if (time != null) Label(time)
        if (onMore != null) Box(
            Modifier.lively().size(Kit.touch).clip(RoundedCornerShape(Kit.rButton)).semantics { contentDescription = "More for $title"; role = Role.Button }.clickable(onClick = onMore),
            contentAlignment = Alignment.Center,
        ) { GlyphIcon(Glyph.MORE, Modifier.size(20.dp), sc.onBgDim) }
    }
}

/**
 * The empty state: a centred glyph, one line, and an optional main button. [detail] is a second, smaller line when the one line needs a why.
 * [fill] centres it in all the room there is (a page with nothing on it); false keeps it its own size (a section in a scrolling page).
 */
@Composable
fun EmptyState(
    text: String, modifier: Modifier = Modifier, glyph: Glyph = Glyph.NOTE, detail: String? = null, action: String? = null, onAction: (() -> Unit)? = null,
    fill: Boolean = true,
) {
    val sc = LocalScheme.current
    Box(if (fill) modifier.fillMaxSize() else modifier.fillMaxWidth().padding(vertical = 18.dp), contentAlignment = Alignment.Center) {
        Column(Modifier.padding(horizontal = 32.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
            GlyphIcon(glyph, Modifier.size(if (fill) 56.dp else 36.dp), sc.onBg.copy(alpha = .3f))
            Body(text, color = sc.onBgDim, maxLines = 6, align = TextAlign.Center)
            if (detail != null) Small(detail, maxLines = 4, align = TextAlign.Center)
            if (action != null && onAction != null) MainButton(action, onAction)
        }
    }
}

// ---- switch, toast -------------------------------------------------------------------------------------------------

/** A setting's On/Off as a switch: 44 × 26, a white 22 dp knob, the accent track when on. Drawn only; the row around it takes the tap. */
@Composable
fun Switch(on: Boolean, modifier: Modifier = Modifier, accent: Color? = null) {
    val sc = LocalScheme.current
    // the knob springs across with the one spring (a touch over, then rest) and the track eases to its colour (the overhaul, 10 Dec)
    // (all three read only where they are placed and drawn, 4t4)
    val x = animateDpAsState(if (on) 20.dp else 2.dp, if (Tweaks.motion) moveSpring(androidx.compose.ui.unit.Dp.VisibilityThreshold) else snap(), label = "knob")
    val track = androidx.compose.animation.animateColorAsState(if (on) accent ?: sc.accent else Color.Transparent, tween(Moves.ms(Moves.EASE_MS, Tweaks.motion), easing = MoveEase), label = "track")
    // clearly on or off (owner, 13 Dec, plan D8): on is the accent with a white knob; off is an outlined track with a dim knob
    val knob = androidx.compose.animation.animateColorAsState(if (on) Color.White else sc.onBgDim, tween(Moves.ms(Moves.EASE_MS, Tweaks.motion), easing = MoveEase), label = "knob-c")
    Box(modifier.sparksOn(on).size(width = 44.dp, height = 26.dp).clip(RoundedCornerShape(13.dp)).drawBehind { drawRect(track.value) }
        .border(2.dp, if (on) Color.Transparent else sc.onBgDim.copy(alpha = .6f), RoundedCornerShape(13.dp))) {
        Box(Modifier.offset { androidx.compose.ui.unit.IntOffset(x.value.roundToPx(), 0) }.padding(top = 2.dp).size(22.dp).padding(if (on) 0.dp else 3.dp).clip(CircleShape).drawBehind { drawRect(knob.value) })
    }
}

// ---- the sheet -----------------------------------------------------------------------------------------------------

/** A sheet's colours as getters, so Now Playing's cover fade repaints it without recomposing. */
class SheetColours(
    val top: () -> Color, val bottom: () -> Color, val accent: () -> Color,
    val ink: Color, val dim: Color, val faint: Color, val line: Color,
)

/**
 * NEW LOOK "popups" (owner, 3 Dec: "…"; rollback: Settings > New looks >
 * Menus and pop-ups, docs/rollbacks.md): every sheet in the DJ panel's colours, the playing (else the last) song's cover tone and ground with its
 * accent, as Now Playing's sheets have always had. Off: [plainSheetColours], as before.
 */
@Composable
fun popupColours(of: String? = null): SheetColours {
    if (!Looks.on("popups")) return plainSheetColours()
    val app = LocalApp.current
    val nav = LocalPlayerNav.current
    // a menu wears what the page under it does (3u8), and nothing when that is the fixed colour: never another cover's
    val follows = nav != null && !nav.nowPlaying && app.ui.dynamicColor && LocalStyle.current.modern
    val art = of ?: if (follows) nav?.worn?.art else remember { app.player.current?.artKey ?: app.userData.recents.firstOrNull()?.let { k -> app.library.byPath()[k]?.artKey } }
    if (art == null) return plainSheetColours()
    val p = rememberSleevePalette(art)
    return remember(p) { SheetColours({ popGround(p.ground.value) }, { popGround(p.ground.value) }, { p.main.value }, Ink, InkDim, InkFaint, Line) }
}

/** The colours of a sheet over an ordinary screen: the scheme's ground, darkened, as the old ActionSheet had. */
@Composable
fun plainSheetColours(): SheetColours {
    val sc = LocalScheme.current
    return SheetColours(
        { sc.top.copy(alpha = 1f).mix(Color.Black, .35f) }, { sc.bottom.mix(Color.Black, .25f) }, { sc.accent },
        sc.onBg, sc.onBgDim, sc.onBgDim.copy(alpha = .45f), Kit.line,
    )
}

/**
 * Spotify's sheet (owner, 30 Nov, item 7): a long menu opens at about half the screen and rises as you scroll it, up to [full] of it (never the
 * whole page); scrolling down past its top pulls it down, and far enough (or a quick flick) closes it, like the handle. Put [connection] on the
 * sheet (its rows' scroll reports to it), [room] is its height, and its [SheetPull] goes into its translationY. A short menu simply takes its own height.
 */
class SheetRise internal constructor(private val halfPx: Float, private val fullPx: Float, private val pull: SheetPull, private val density: androidx.compose.ui.unit.Density, footPx: Float = 0f) {
    // a long menu opens at about half the screen again and grows as it is scrolled up (owner, 20 Dec, 3c7: "…"; it had opened at full height since 13 Dec, plan B3); a short one takes its own height
    var cap by androidx.compose.runtime.mutableFloatStateOf(halfPx); private set
    /** The sheet's height under [cap], read as it is measured: read while composing, every row was composed again in each frame the finger raised it. */
    val room: Modifier = Modifier.layout { m, c ->
        val most = kotlin.math.round(cap).toInt().coerceIn(c.minHeight, c.maxHeight)
        val p = m.measure(c.copy(maxHeight = most)); layout(p.width, p.height) { p.place(0, 0) }
    }

    // where each row ends (in the scrolling rows, below the handle and the close button beside it: 12 + 44 dp, it was taken for 28 and the last row was cut, 23 Dec): the opening height stops at the last row that fits whole, never
    // through the middle of one (owner, 1 Dec: "…"); once the person moves the sheet it is theirs
    private val headPx = with(density) { 56.dp.toPx() }
    // (and the phone's own bar at the foot: the last row stood half behind it, 23 Dec)
    private val airPx = with(density) { 6.dp.toPx() }
    private var restPx = footPx
    private var moved = false
    private val ends = HashMap<Int, Float>()
    private fun fit() {
        if (moved || pull.touched) return   // (pulled by its handle too: a row that went away then moved the sheet from under the finger, 24 Dec, 3f7)
        cap = openingCap(ends.values, headPx, airPx + restPx, halfPx) ?: return
    }
    companion object {
        /** How tall a menu opens: down to the foot of the last row that fits whole in [halfPx] (so no row is cut in half), plus a small gap.
         *  Null until a row has been measured. Pure, unit-tested. */
        fun openingCap(rowEnds: Collection<Float>, headPx: Float, gapPx: Float, halfPx: Float): Float? =
            rowEnds.map { it + headPx }.filter { it + gapPx <= halfPx }.maxOrNull()?.let { it + gapPx }
    }
    /** A sheet with its own body (the DJ panel) has no rows to measure: it opens at the half height. Fitting to its title row alone opened it
     *  just tall enough for "DJ" (owner, 2 Dec, screenshot: the panel peeked above the bottom edge). */
    fun wholeBody() { if (!moved) { moved = true; cap = halfPx } }
    /** On each row of the sheet (a direct child of its scrolling column), with a key unique among them. */
    fun row(key: Int): Modifier = Modifier.onGloballyPositioned { c ->
        if (moved) return@onGloballyPositioned
        val end = c.positionInParent().y + c.size.height
        if (ends[key] != end) { ends[key] = end; fit() }
    }
    /** On what stands still under the scrolling rows (with the phone's own bar in it): the rows get what it leaves. */
    val foot: Modifier = Modifier.onSizeChanged { if (restPx != it.height.toFloat()) { restPx = it.height.toFloat(); fit() } }
    val connection = object : androidx.compose.ui.input.nestedscroll.NestedScrollConnection {
        override fun onPreScroll(available: Offset, source: androidx.compose.ui.input.nestedscroll.NestedScrollSource): Offset {
            val dy = available.y
            if (dy >= 0f) return Offset.Zero
            // a finger going up undoes a pull first, then raises the sheet, and only then scrolls the rows
            if (pull.y > 0f) { moved = true; val used = maxOf(dy, -pull.y); pull.move(used); return Offset(0f, used) }
            if (cap < fullPx) { moved = true; val used = maxOf(dy, cap - fullPx); cap -= used; return Offset(0f, used) }
            return Offset.Zero
        }
        override fun onPostScroll(consumed: Offset, available: Offset, source: androidx.compose.ui.input.nestedscroll.NestedScrollSource): Offset {
            val dy = available.y
            // only what is left once the rows are back at their top, and only from a finger (a fling's leftover never closes it)
            if (dy <= 0f || source != androidx.compose.ui.input.nestedscroll.NestedScrollSource.UserInput) return Offset.Zero
            if (cap > halfPx) { val used = minOf(dy, cap - halfPx); cap -= used; return Offset(0f, used) }
            moved = true; pull.move(dy); return Offset(0f, dy)
        }
        override suspend fun onPreFling(available: androidx.compose.ui.unit.Velocity): androidx.compose.ui.unit.Velocity {
            if (pull.y <= 0f) return androidx.compose.ui.unit.Velocity.Zero
            pull.letGo(available.y)
            return available
        }
    }
}

/** A [SheetRise] for a sheet in a box [maxHeight] tall, fresh for each [key] (each menu opens at half height again). */
@Composable
fun rememberSheetRise(key: Any?, maxHeight: androidx.compose.ui.unit.Dp, full: Float, pull: SheetPull, open: Float = .55f): SheetRise {
    val density = androidx.compose.ui.platform.LocalDensity.current
    val foot = WindowInsets.navigationBars.getBottom(density).toFloat()
    return remember(key, maxHeight, density, foot, pull) {
        with(density) { SheetRise((maxHeight * open).toPx(), (maxHeight * full).toPx(), pull, density, foot) }
    }
}

/** The one close button (owner, 30 Nov, item 29: "…"): the web's .k-close, a 44 dp rounded square with a faint
 *  fill and the shared "x" icon, at the top right of every sheet and panel. */
@Composable
fun CloseX(onClick: () -> Unit, modifier: Modifier = Modifier, tint: Color = LocalScheme.current.onBg, label: String = "Close") {
    val tick = rememberTick()
    Box(modifier.lively().size(44.dp).clip(RoundedCornerShape(Kit.rButton)).background(tint.copy(alpha = .14f))
        .semantics { contentDescription = label; role = Role.Button }.clickable(onClick = tick(onClick)), contentAlignment = Alignment.Center) {
        GlyphIcon(Glyph.CLOSE, Modifier.size(20.dp), tint)
    }
}

/**
 * The one sheet (the iPod themes keep ActionSheet): drag handle, serif title, the rows under mono group labels, 56 dp rows, the chosen value in the
 * accent with a check. It slides up with a spring and down when closed; the last menu is kept while it slides away. [onDismiss] is a close (scrim,
 * Back, handle, drag); a row calls [onPick], which by default closes it and then runs the row.
 */
@Composable
fun Sheet(
    spec: SheetSpec?, onDismiss: () -> Unit, colours: SheetColours = popupColours(), focusFirst: Boolean = false,
    onPick: (SheetItem) -> Unit = { onDismiss(); it.onClick() },
) {
    var last by remember { mutableStateOf<SheetSpec?>(null) }
    if (spec != null) last = spec
    val open = spec != null
    // starts closed, so a sheet composed already open still slides and fades in
    val scrim = remember { Animatable(0f) }
    LaunchedEffect(open) { scrim.animateTo(if (open) 1f else 0f, tween(Moves.ms(if (open) KitTokens.MOTION_OPEN_MS else Moves.EXIT_MS, Tweaks.motion), easing = MoveEase)) }
    val shown = remember { MutableTransitionState(false) }
    shown.targetState = open
    // one step back where the sheet came from another (4d7), else closed. [onPick] closes this one at once, so the one it goes to is not closed after it
    val stepBack: () -> Unit = { val b = last?.back; if (b != null) onPick(SheetItem("Back", Glyph.BACK) { b() }) else onDismiss() }
    if (open) BackHandler { stepBack() }
    // whether there is a dim at all is all that is composed: its value read here, the sheet and every row were composed again in each frame it opened (3f7)
    val dimmed by remember { androidx.compose.runtime.derivedStateOf { scrim.value > 0f } }
    val pull = rememberSheetPull(onDismiss)
    if (dimmed) Box(Modifier.fillMaxSize().drawBehind { drawRect(Color.Black.copy(alpha = .55f * scrim.value * pull.dim())) }.then(if (open) Modifier.pointerInput(Unit) { detectTapGestures { onDismiss() } } else Modifier))
    val first = remember { FocusRequester() }
    LaunchedEffect(spec) { if (spec != null) pull.reset() }
    AnimatedVisibility(
        shown, Modifier.fillMaxSize(),
        // unrolls from the ⋯ button's side (owner, 16 Dec, pick B), its rows coming in close behind the edge (cascadeIn), and rolls back up as it
        // closes. Where it ends up is where it always was. All of it is [unfolded] (Modifier.unfold), so nothing of its own moves in or out here
        enter = EnterTransition.None,
        exit = ExitTransition.None,
    ) {
        val unfolded = transition.animateFloat({
            if (!Tweaks.motion) androidx.compose.animation.core.snap()
            else if (targetState == androidx.compose.animation.EnterExitState.Visible) unfoldOpen() else unfoldClose()
        }, label = "unfold") { if (it == androidx.compose.animation.EnterExitState.Visible) 1f else 0f }
        val s = last ?: return@AnimatedVisibility
        if (focusFirst) LaunchedEffect(s) { try { first.requestFocus() } catch (_: Exception) {} }
        val accent = colours.accent()
        val djLook = Looks.on("popups")
        // a short list of choices, one of them picked (speed, sleep, sort...): the DJ panel's chips instead of rows (the "popups" look)
        val chips = djLook && s.body == null && !s.menu && s.items.size in 2..8 && s.items.any { it.selected } &&
            s.items.all { !it.tile && it.art == null && it.group == null && it.label.length <= 18 }
        BoxWithConstraints(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal)), contentAlignment = Alignment.BottomCenter) {
            val shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp)
            val rise = rememberSheetRise(s, maxHeight, .9f, pull, open = if (s.bare || s.more != null || s.back != null) .9f else .55f)   // (its own controls, and the short song menu with its steps, all in sight at once: at half the screen More was under the edge, 4d7)
            Column(
                // (its limit was ignored behind fillMaxWidth: on a tablet the stars and arrows stood a whole screen from their words, 23 Dec)
                Modifier.cappedWidth(1f, 640.dp).then(rise.room)
                    .unfold(s, unfolded)
                    .graphicsLayer { translationY = pull.y }
                    .nestedScroll(rise.connection)
                    .clip(shape).drawBehind { drawRect(Brush.verticalGradient(listOf(colours.top(), colours.bottom()), endY = 360.dp.toPx())) }
                    .border(1.dp, if (djLook) accent.copy(alpha = .24f) else colours.line, shape)
                    .semantics { paneTitle = s.spoken }
                    .pointerInput(Unit) { detectTapGestures { } },
            ) {
                // the one close X, top right, the web's .k-close (item 29); the handle still drags the sheet away
                Box(Modifier.fillMaxWidth()) {
                    // (not on a ⋯ menu, which starts with its buttons there: as on the web, the handle, a tap beside it and Back close that one, 4n6)
                    if (!s.menu) CloseX(onDismiss, Modifier.align(Alignment.TopEnd).padding(top = 12.dp, end = 12.dp), tint = colours.ink)
                Box(
                    Modifier.lively().fillMaxWidth().height(28.dp).semantics { contentDescription = "Drag to close"; role = Role.Button }.clickable(onClick = onDismiss).pullToClose(pull),
                    contentAlignment = Alignment.Center,
                ) { Box(Modifier.size(40.dp, 4.dp).clip(CircleShape).background(colours.faint)) }
                }
                // the title and the subtitle scroll with the rows (a long subtitle was cut, and on a phone on its side at big text a fixed header
                // left the rows no room)
                // (each step from its top: Player options opened as far down as the menu before it stood, and with big letters Lyrics was out of sight, 27 Dec)
                // (remember with its keys, never key(...) { remember... }: Compose then miscounts the rows after it and the app falls over at the next step, OddPhoneTest)
                val rows = remember(s.title, s.back != null) { androidx.compose.foundation.ScrollState(0) }
                Column(Modifier.weight(1f, fill = false).verticalScroll(rows).then(if (s.more != null) Modifier.padding(bottom = 6.dp) else Modifier.windowInsetsPadding(WindowInsets.navigationBars).padding(bottom = 12.dp))) {
                    if (s.bare) Box(Modifier.height(8.dp))
                    else if (s.menu) {
                        // a ⋯ menu starts with its buttons (4n6): no cover, no name; the sheet's own name is what a screen reader says (paneTitle)
                        if (s.tiles.isNotEmpty()) Row(rise.row(-2).cascadeIn(1, s).fillMaxWidth().padding(horizontal = 16.dp).padding(bottom = 6.dp).height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            s.tiles.forEachIndexed { i, item -> SheetTile(item, colours, accent, Modifier.weight(1f).fillMaxHeight().then(if (i == 0 && focusFirst) Modifier.focusRequester(first) else Modifier), words = s.tiles.size <= 3) { onPick(item) } }
                        }
                    } else if (s.back != null) Row(rise.row(-3).cascadeIn(0, s).fillMaxWidth().padding(start = 12.dp, end = 64.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        IconAction(Glyph.BACK, "Back", stepBack, tint = colours.ink)
                        Column(Modifier.weight(1f).semantics(mergeDescendants = true) { heading() }) {
                            PopTitle(s.title, null, colours.ink)
                            if (!s.subtitle.isNullOrEmpty()) Small(s.subtitle, color = colours.dim, maxLines = 8)
                        }
                    } else if (djLook) Column(rise.row(-3).cascadeIn(0, s).padding(start = 24.dp, end = 64.dp, bottom = 6.dp)) {
                        // the web's DJ pop-up: the icon and the name in the bold sans
                        PopTitle(s.title, s.icon, colours.ink)
                        if (!s.subtitle.isNullOrEmpty()) Small(s.subtitle, color = colours.dim, maxLines = 8)
                    } else Column(rise.row(-3).cascadeIn(0, s).padding(start = 24.dp, end = 64.dp, bottom = 6.dp).semantics(mergeDescendants = true) { heading() }) {
                        Title(s.title, color = colours.ink, maxLines = 3)
                        if (!s.subtitle.isNullOrEmpty()) Small(s.subtitle, color = colours.dim, maxLines = 8)
                    }
                    if (s.body != null) { rise.wholeBody(); s.body.invoke(this, colours) }
                    else if (s.items.isEmpty() && s.bar.isEmpty()) Body("One moment…", Modifier.padding(24.dp), color = colours.dim)
                    var group: String? = null
                    if (chips) {
                        // the web's .seg: one bar, the picked one filled in the accent
                        PopSegmented(s.items.map { it.label }, s.items.indexOfFirst { it.selected }, accent, colours.ink,
                            rise.row(0).cascadeIn(1, s).padding(horizontal = 24.dp, vertical = 10.dp).then(if (focusFirst) Modifier.focusRequester(first) else Modifier)) { i -> onPick(s.items[i]) }
                    } else s.items.forEachIndexed { i, item ->
                        if (item.group != null && item.group != group) {
                            group = item.group
                            if (djLook) PopGroup(item.group, colours.dim, Modifier.padding(start = 24.dp, top = 16.dp, bottom = 6.dp))
                            else Label(item.group, Modifier.padding(start = 24.dp, top = 14.dp, bottom = 4.dp).semantics { heading() }, color = colours.dim)
                        }
                        val on = item.selected
                        if (item.fact) Row(rise.row(i).cascadeIn(i + 2, s).fillMaxWidth().heightIn(min = 44.dp).padding(horizontal = 24.dp, vertical = 8.dp).semantics(mergeDescendants = true) { },
                            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                            Body(item.label, Modifier.widthIn(min = 72.dp), color = colours.dim, maxLines = 1)
                            Body(item.detail.orEmpty(), Modifier.weight(1f), color = colours.ink, weight = FontWeight.Medium, maxLines = 6)
                        }
                        else if (item.stars >= 0) SheetStars(item, colours, accent, rise.row(i).cascadeIn(i + 2, s))
                        else if (item.tile) SheetTileRow(item, colours, rise.row(i).cascadeIn(i + 2, s).then(if (i == 0 && focusFirst) Modifier.focusRequester(first) else Modifier)) { onPick(item) }
                        else Row(
                            rise.row(i).cascadeIn(i + 2, s).lively().fillMaxWidth()
                                .heightIn(min = 56.dp)
                                .then(if (i == 0 && focusFirst) Modifier.focusRequester(first) else Modifier)
                                .semantics(mergeDescendants = true) { role = Role.Button; if (on) stateDescription = "Selected" }
                                .clickable { onPick(item) }
                                .then(if (on) Modifier.background(accent.copy(alpha = .14f)) else Modifier)
                                .padding(horizontal = 24.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp),
                        ) {
                            val ink = DangerInk.of(item.label, colours.ink) ?: colours.ink
                            item.icon?.let { Box(Modifier.size(24.dp), contentAlignment = Alignment.Center) { it(ink) } } ?: GlyphIcon(item.glyph, Modifier.size(24.dp), if (on) accent else ink)
                            Column(Modifier.weight(1f)) {
                                Body(item.label, color = if (on) accent else ink, weight = if (on || djLook) FontWeight.Bold else FontWeight.Medium, maxLines = 3)
                                item.words?.let { Small(it, color = colours.dim, maxLines = 2) }
                            }
                            // the value leaves the label its room on a narrow phone at big text (SheetFit)
                            item.value?.let { v -> val cfg = androidx.compose.ui.platform.LocalConfiguration.current; Small(v, Modifier.widthIn(max = SheetFit.valueMax(minOf(cfg.screenWidthDp, 640).toFloat(), cfg.fontScale).dp), color = colours.dim, maxLines = 2) }
                            if (on) GlyphIcon(Glyph.CHECK, Modifier.size(20.dp), accent)
                            else if (item.opens) GlyphIcon(Glyph.CHEVRON, Modifier.size(18.dp), colours.dim)
                        }
                    }
                    if (s.bar.isNotEmpty()) SheetBar(s.bar, colours, rise.row(s.items.size).cascadeIn(s.items.size + 2, s), onPick)
                }
                // the way to the rest stands still under the rows: at big text on a small phone it was below the edge, with nothing to say so (4d7). A line where rows go on under it
                s.more?.let { m ->
                    Column(rise.foot.fillMaxWidth().drawBehind { if (rows.canScrollForward) drawRect(colours.line, size = androidx.compose.ui.geometry.Size(size.width, 1.dp.toPx())) }.windowInsetsPadding(WindowInsets.navigationBars).padding(bottom = 6.dp)) {
                        SheetMore(m, colours, Modifier.cascadeIn(s.items.size + 3, s)) { onPick(m) }
                    }
                }
            }
        }
    }
}

/** The song's stars in a row of their own, tapped where they are; the same star again takes them off (4d7, the web's .sm-rate). */
@Composable
private fun SheetStars(item: SheetItem, colours: SheetColours, accent: Color, modifier: Modifier) {
    var now by remember(item) { mutableStateOf(item.stars) }
    // five stars a finger wide (44 dp); where the word has no room beside them they go under it (a 320 dp phone, big text; 3r5)
    val word: @Composable (Modifier) -> Unit = { m ->
        GlyphIcon(item.glyph, Modifier.size(24.dp), if (now > 0) accent else colours.ink)
        Body(item.label, m.padding(start = 16.dp, end = 4.dp), color = colours.ink, weight = FontWeight.Bold, maxLines = 1)
    }
    val stars: @Composable () -> Unit = {
        for (n in 1..5) Box(Modifier.lively().size(44.dp, 48.dp).clip(RoundedCornerShape(12.dp)).semantics { contentDescription = if (n == 1) "1 star" else "$n stars"; role = Role.Button; if (n == now) stateDescription = "Selected" }
            .clickable { now = if (now == n) 0 else n; item.stars = now; item.onStars(now) }, contentAlignment = Alignment.Center) { GlyphIcon(Glyph.STAR, Modifier.size(24.dp), if (n <= now) accent else colours.ink.copy(alpha = .32f)) }
    }
    BoxWithConstraints(modifier.fillMaxWidth()) {
        if (maxWidth >= 300.dp + (item.label.length * 10 * androidx.compose.ui.platform.LocalDensity.current.fontScale).dp)
            Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(start = 24.dp, end = 12.dp), verticalAlignment = Alignment.CenterVertically) { word(Modifier.weight(1f)); stars() }
        else Column(Modifier.fillMaxWidth().padding(top = 8.dp)) {
            Row(Modifier.fillMaxWidth().padding(start = 24.dp, end = 12.dp), verticalAlignment = Alignment.CenterVertically) { word(Modifier.weight(1f)) }
            Row(Modifier.padding(start = 54.dp)) { stars() }
        }
    }
}

/** A playlist's To top, Up, Down and Remove, side by side (4d7, the web's .sm-bar). */
@Composable
private fun SheetBar(items: List<SheetItem>, colours: SheetColours, modifier: Modifier, onPick: (SheetItem) -> Unit) {
    Row(modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        for (b in items) Column(Modifier.weight(1f).lively().heightIn(min = 56.dp).clip(RoundedCornerShape(14.dp)).background(colours.ink.copy(alpha = .09f))
            .semantics { contentDescription = b.label; role = Role.Button }.clickable(enabled = b.enabled) { onPick(b) }.faintUnless(b.enabled).padding(horizontal = 2.dp, vertical = 6.dp),
            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(3.dp, Alignment.CenterVertically)) {
            val ink = if (b.label.startsWith("Remove")) Color(0xFFFF9AA6) else colours.ink
            GlyphIcon(b.glyph, Modifier.size(20.dp).graphicsLayer { rotationZ = when { b.glyph != Glyph.CHEVRON -> 0f; b.label == "Move down" -> 90f; else -> -90f } }, ink)
            KitTxt(SongMenuShort.BAR[b.label] ?: b.label, KitStyle.SMALL, ipod = 13f, modifier = Modifier.clearAndSetSemantics { }, color = ink, weight = FontWeight.SemiBold, maxLines = 1)
        }
    }
}

/** The filled last row that holds the rest: its name, what is in it, and a › (4d7, the web's .sm-last). */
@Composable
private fun SheetMore(item: SheetItem, colours: SheetColours, modifier: Modifier, onClick: () -> Unit) {
    Row(modifier.padding(horizontal = 12.dp, vertical = 6.dp).lively().fillMaxWidth().heightIn(min = 60.dp).clip(RoundedCornerShape(16.dp)).background(colours.ink.copy(alpha = .09f))
        .semantics(mergeDescendants = true) { role = Role.Button }.clickable(onClick = onClick).padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        GlyphIcon(item.glyph, Modifier.size(24.dp), colours.ink)
        Column(Modifier.weight(1f)) {
            Body(item.label, color = colours.ink, weight = FontWeight.Bold, maxLines = 2)
            if (!item.detail.isNullOrEmpty()) Small(item.detail, color = colours.dim, maxLines = 2)
        }
        GlyphIcon(Glyph.CHEVRON, Modifier.size(18.dp), colours.dim)
    }
}

/** A sheet row drawn as the kit's list row (the playlist picker): the cover or the glyph on a glass square, the name over a Small line. */
@Composable
private fun SheetTileRow(item: SheetItem, colours: SheetColours, modifier: Modifier, onClick: () -> Unit) {
    val z = kitSizes()
    Row(
        modifier.lively().fillMaxWidth().heightIn(min = z.row).semantics(mergeDescendants = true) { role = Role.Button }.clickable(onClick = onClick)
            .padding(horizontal = 20.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        if (item.art != null) ArtImage(item.art, Modifier.size(z.cover), thumb = true, corner = z.coverR)
        else Box(
            Modifier.size(z.cover).clip(RoundedCornerShape(z.coverR)).background(Kit.glassFill).border(1.dp, Kit.glassRim, RoundedCornerShape(z.coverR)),
            contentAlignment = Alignment.Center,
        ) { GlyphIcon(item.glyph, Modifier.size(22.dp), if (item.glyph == Glyph.PLUS) colours.accent() else colours.dim) }
        Column(Modifier.weight(1f)) {
            Body(item.label, color = colours.ink, weight = FontWeight.SemiBold, maxLines = 2)
            if (!item.detail.isNullOrEmpty()) Small(item.detail, color = colours.dim)
        }
        if (item.selected) GlyphIcon(Glyph.CHECK, Modifier.size(20.dp), colours.accent())
    }
}

/** ARGB of a Compose colour, without android.graphics (so the kit's sums stay JVM-testable). */
internal fun Color.toArgbInt(): Int {
    fun c(x: Float) = (x.coerceIn(0f, 1f) * 255f + .5f).toInt()
    return (c(alpha) shl 24) or (c(red) shl 16) or (c(green) shl 8) or c(blue)
}


/**
 * A light tick on a tap (item 33, owner 30 Nov: the app "…"): the phone's own
 * key-tap feedback, so it follows the system's touch-feedback setting. Every shared button (GlossButton, GlossPill, SmallButton, Slot,
 * IconButton, IconAction, AccentPlay) wraps its tap in it, so every screen gets it at once.
 */
@Composable
fun rememberTick(): (() -> Unit) -> (() -> Unit) {
    val view = androidx.compose.ui.platform.LocalView.current
    return { f -> { view.performHapticFeedback(android.view.HapticFeedbackConstants.KEYBOARD_TAP); f() } }
}
