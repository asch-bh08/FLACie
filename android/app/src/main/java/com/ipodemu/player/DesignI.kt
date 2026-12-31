package com.ipodemu.player

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.ipodemu.R
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/*
 * Design I for the whole app, not just the player: the same three faces and small parts as the web's new look, so the library, Home,
 * playlists and settings read as one design with Now Playing (LivingSleeve.kt). The modern theme's Txt uses Archivo through IpodStyle.font.
 */

/** The three faces of design I (SIL OFL fonts in res/font; their licences are in src/main/fonts-licence). */
@OptIn(ExperimentalTextApi::class)
object DesignFonts {
    val serif = FontFamily(
        Font(R.font.instrument_serif_regular, FontWeight.Normal, FontStyle.Normal),
        Font(R.font.instrument_serif_italic, FontWeight.Normal, FontStyle.Italic),
    )
    // Archivo is one variable file: each weight asks it for that weight explicitly, or every weight would draw as the file's default
    val sans = FontFamily(
        Font(R.font.archivo_variable, FontWeight.Normal, variationSettings = FontVariation.Settings(FontVariation.weight(400))),
        Font(R.font.archivo_variable, FontWeight.Medium, variationSettings = FontVariation.Settings(FontVariation.weight(500))),
        Font(R.font.archivo_variable, FontWeight.SemiBold, variationSettings = FontVariation.Settings(FontVariation.weight(600))),
        Font(R.font.archivo_variable, FontWeight.Bold, variationSettings = FontVariation.Settings(FontVariation.weight(700))),
        Font(R.font.archivo_variable, FontWeight.ExtraBold, variationSettings = FontVariation.Settings(FontVariation.weight(800))),   // the lyrics (tokens: 800)
    )
    val mono = FontFamily(Font(R.font.dm_mono_regular, FontWeight.Normal), Font(R.font.dm_mono_medium, FontWeight.Medium))
    /** The iPod skins' face: Arimo, the same as the web's iPods. */
    val ipod = FontFamily(Font(R.font.ipod_helvetica_regular, FontWeight.Normal), Font(R.font.ipod_helvetica_bold, FontWeight.Bold))
}

/** A heading in the serif with its last word in italics, the design's signature (the split is SleeveText.split, shared with the player). */
fun serifTitle(text: String, italicWords: Int = 1): AnnotatedString {
    val (lead, last) = splitLastWords(text, italicWords)
    return buildAnnotatedString { append(lead); withStyle(SpanStyle(fontStyle = FontStyle.Italic)) { append(last) } }
}

/** Like SleeveText.split, but the last [n] words go in italics (Home's "…"). Never fewer than one word. */
fun splitLastWords(text: String, n: Int): Pair<String, String> {
    // a negative count asks for no italics at all (a number on the Dashboard)
    if (n < 0) return text to ""
    var lead = text.trimEnd(); var last = ""
    repeat(n.coerceAtLeast(1)) {
        if (lead.isEmpty()) return@repeat
        val (a, b) = SleeveText.split(lead)
        last = if (last.isEmpty()) b else "$b $last"
        lead = a.trimEnd()
    }
    return (if (lead.isEmpty()) "" else "$lead ") to last
}

@Composable
fun SerifTitle(text: String, modifier: Modifier = Modifier, size: Float = 30f, color: Color = LocalScheme.current.onBg, maxLines: Int = 1, align: TextAlign = TextAlign.Start, italicWords: Int = 1, shadow: androidx.compose.ui.graphics.Shadow? = null) {
    SerifText(remember(text, italicWords) { serifTitle(text, italicWords) }, modifier, size, color, maxLines, align, shadow)
}

/** The display serif for words that carry their own italics (Home's greeting: the part of the day, as on the web). */
@Composable
fun SerifText(text: AnnotatedString, modifier: Modifier = Modifier, size: Float = 30f, color: Color = LocalScheme.current.onBg, maxLines: Int = 1, align: TextAlign = TextAlign.Start, shadow: androidx.compose.ui.graphics.Shadow? = null) {
    NoCutText(
        text, modifier,
        style = TextStyle(color = color, fontSize = size.sp, fontFamily = DesignFonts.serif, textAlign = align, lineHeight = (size * 1.05f).sp, letterSpacing = (-0.01f).em, shadow = shadow),
        maxLines = maxLines,
    )
}

/** The small DM Mono label: greetings, counts, times, "ALBUM", format chips. */
@Composable
fun MonoLabel(text: String, modifier: Modifier = Modifier, size: Float = 11f, color: Color = LocalScheme.current.onBgDim, upper: Boolean = true, maxLines: Int = 1) {
    NoCutText(
        if (upper) text.uppercase() else text, modifier,
        style = TextStyle(color = color, fontSize = size.sp, fontFamily = DesignFonts.mono, fontWeight = FontWeight.Medium, letterSpacing = if (upper) 0.12f.em else 0.em),
        maxLines = maxLines,
    )
}

/** The line of facts under a page's title, the page's kind as its icon first (3n5: no small words over a title), as the web's .kind-mark. */
@Composable
fun KindFacts(kind: String, facts: String, modifier: Modifier = Modifier, size: Float = 11f, upper: Boolean = true, maxLines: Int = 2, mono: Boolean = true) {
    val words = PageKind.whole(PageKind.facts(kind, facts))
    if (kind.isEmpty() && words.isEmpty()) return
    // the icon's middle on the middle of the first line's letters, at any text size (23 Dec: it hung a little lower than the words): the letters stand on
    // the baseline and are .7 of the type size tall, so their middle is .35 above it, as the web's .kind-mark
    val middle = with(androidx.compose.ui.platform.LocalDensity.current) { (.35f * if (mono || !LocalStyle.current.modern) size else KitTokens.SMALL).sp.roundToPx() }
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
        if (kind.isNotEmpty()) GlyphIcon(PageKind.glyph(kind), Modifier.alignBy { it.measuredHeight / 2 + middle }.size((size + 4).dp).semantics { contentDescription = kind.substringBefore(" · ") }, LocalScheme.current.accent)
        if (words.isNotEmpty()) { if (mono) MonoLabel(words, Modifier.alignByBaseline(), size = size, upper = upper, maxLines = maxLines)
            else KitTxt(words, KitStyle.SMALL, ipod = size, modifier = Modifier.alignByBaseline(), color = LocalScheme.current.onBgDim, maxLines = maxLines) }
    }
}

/** An outlined chip; the chosen one is filled with the ink (the kit's SmallButton, kept under this name for the screens that use it). */
@Composable
fun DesignChip(text: String, selected: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier, icon: Glyph? = null, padX: Dp = KitTokens.chipPadX, textSp: Float = KitTokens.CHIP_TEXT) =
    SmallButton(text, onClick, modifier, selected = selected, icon = icon, padX = padX, textSp = textSp)

/** A row of tabs that is never cut at the edge (owner, 1 Dec: nothing clipped): the tabs share the width equally when their words fit with the
 *  chip's padding, then with half of it, and only on a screen too narrow for that do they wrap onto a second line. */
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
fun TabChips(tabs: List<String>, selected: String, onPick: (String) -> Unit, modifier: Modifier = Modifier, gap: Dp = 8.dp) {
    val measurer = androidx.compose.ui.text.rememberTextMeasurer()
    val density = androidx.compose.ui.platform.LocalDensity.current
    val style = TextStyle(fontSize = KitTokens.CHIP_TEXT.sp, fontFamily = DesignFonts.sans, fontWeight = FontWeight.SemiBold)
    androidx.compose.foundation.layout.BoxWithConstraints(modifier) {
        val widest = with(density) { tabs.maxOf { measurer.measure(it, style).size.width }.toDp() } + 2.dp
        val share = (maxWidth - gap * (tabs.size - 1)) / tabs.size
        // the last step before wrapping: half the gap and a quarter of the padding (a 360 dp phone fits the five Explore tabs that way)
        val tight = (maxWidth - gap / 2 * (tabs.size - 1)) / tabs.size
        // the last step before wrapping: the label role's 13 sp (a 360 dp phone wrapped the five Explore tabs 3 + 2, 2 Dec walk)
        val small = 13f
        val widestSmall = widest * (small / KitTokens.CHIP_TEXT)
        val (padX, g, sp) = when {
            share >= widest + KitTokens.chipPadX * 2 -> Triple(KitTokens.chipPadX, gap, KitTokens.CHIP_TEXT)
            share >= widest + KitTokens.chipPadX -> Triple(KitTokens.chipPadX / 2, gap, KitTokens.CHIP_TEXT)
            tight >= widest + KitTokens.chipPadX / 2 -> Triple(KitTokens.chipPadX / 4, gap / 2, KitTokens.CHIP_TEXT)
            tight >= widestSmall + KitTokens.chipPadX / 2 -> Triple(KitTokens.chipPadX / 4, gap / 2, small)
            else -> Triple(null, gap, KitTokens.CHIP_TEXT)
        }
        if (padX != null) Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(g), verticalAlignment = Alignment.CenterVertically) {
            for (t in tabs) DesignChip(t, t == selected, { onPick(t) }, Modifier.weight(1f), padX = padX, textSp = sp)
        } else androidx.compose.foundation.layout.FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(gap)) {
            for (t in tabs) DesignChip(t, t == selected, { onPick(t) })
        }
    }
}

/** The format under a title ("FLAC", "HI-RES"): the kit's FormatTag, the square mono one the owner liked on Now Playing (plan decision 2). */
@Composable
fun FormatChip(text: String, color: Color = LocalScheme.current.onBgDim) = FormatTag(text, fg = if (KitTags.formatIsHiRes(text)) null else color)

/** Covers in design I: rounded, with a soft shadow under them. */
fun Modifier.coverShadow(corner: Dp = 14.dp, elevation: Dp = 10.dp): Modifier =
    this.shadow(elevation, RoundedCornerShape(corner), clip = false, ambientColor = Color.Black, spotColor = Color.Black)

/** The cover's colours for the main button and the tinted pills, read once per cover off the main thread; the warm default until then. */
@Composable
fun rememberCoverColours(artKey: String?): SleeveColours {
    val bmp = rememberArt(artKey, thumb = true)
    // the same colours Now Playing shows for this cover (CoverColourMemo); while it loads, the last ones read, never the orange default
    var cols by remember(artKey) { mutableStateOf(CoverColourMemo.shared.startFor(artKey)?.first ?: SleeveColours.DEFAULT) }
    LaunchedEffect(bmp, artKey) {
        val kept = artKey?.let { CoverColourMemo.shared[it] }
        if (kept != null) cols = kept.first
        else if (bmp != null && artKey != null) cols = withContext(Dispatchers.Default) { coverReading(artKey, bmp) }.first
        else if (artKey == null) cols = SleeveColours.DEFAULT
    }
    return cols
}

/** The main button filled with the cover's colour (the kit's MainButton, Primary); [height] is kept for old callers, the kit sets the size. */
@Composable
fun AccentPill(text: String, icon: Glyph?, colours: SleeveColours, onClick: () -> Unit, modifier: Modifier = Modifier, @Suppress("UNUSED_PARAMETER") height: Dp = 48.dp) =
    MainButton(text, onClick, modifier, icon, MainKind.PRIMARY, fill = Color(colours.main), ink = Color(DesignColour.readableOn(colours.main)))

/** The main button tinted with the cover's darker tone (the kit's MainButton, Secondary). */
@Composable
fun TonePill(text: String, icon: Glyph?, colours: SleeveColours, onClick: () -> Unit, modifier: Modifier = Modifier, @Suppress("UNUSED_PARAMETER") height: Dp = 48.dp) =
    MainButton(text, onClick, modifier, icon, MainKind.SECONDARY, fill = Color(colours.tone), ink = Color(colours.toneFg))

/** A main-sized button with only its icon (owner, 28 Nov: "…"): Play, Shuffle, Share and the like in a row; [description]
 *  is its name for screen readers. The kit's main height and corner, [fill] behind, [ink] for the icon. */
@Composable
fun IconMain(icon: Glyph, description: String, fill: Color, ink: Color, onClick: () -> Unit, modifier: Modifier = Modifier, iconSize: Dp = 26.dp) {
    val shape = androidx.compose.foundation.shape.RoundedCornerShape(Kit.rButton)
    androidx.compose.foundation.layout.Box(
        modifier.lively().height(kitSizes().main).clip(shape).background(fill).focusRing(shape)
            .semantics { contentDescription = description; role = androidx.compose.ui.semantics.Role.Button }.clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { GlyphIcon(icon, Modifier.size(iconSize), ink) }
}

/** The DM Mono facts line under an album's or an artist's title, as the web writes it (Album.razor): "2020 · 8 songs · 16 min · FLAC / MP3". */
object DetailFacts {
    private val FORMATS = mapOf("flac" to "FLAC", "mp3" to "MP3", "m4a" to "AAC", "aac" to "AAC", "alac" to "ALAC", "ogg" to "Vorbis", "opus" to "Opus", "wav" to "WAV", "aiff" to "AIFF", "aif" to "AIFF")

    /** [year] 0 leaves the year out; [files] gives the formats (by extension, each named once in order of first use; unknown ones are left out). */
    /** An artist's facts, as the web's Artist page has them: "3 albums · 24 songs · 95 min" (parity list 1j). */
    fun artist(albums: Int, songs: Int, totalMs: Long): String = listOfNotNull(
        if (albums == 1) "1 album" else "$albums albums",
        if (songs == 1) "1 song" else "$songs songs",
        Math.round(totalMs / 60000.0).toInt().takeIf { it > 0 }?.let { m -> if (m >= 60) "${m / 60} h ${"%02d".format(m % 60)} min" else "$m min" },
    ).joinToString(" · ")

    fun line(year: Int, songs: Int, totalMs: Long, files: List<String>): String {
        val formats = files.mapNotNull { f -> FORMATS[f.substringBefore('?').substringAfterLast('.', "").lowercase()] }.distinct()
        return listOfNotNull(
            year.takeIf { it > 0 }?.toString(),
            if (songs == 1) "1 song" else "$songs songs",
            (totalMs / 60000).takeIf { totalMs > 0 }?.let { "$it min" },
            formats.takeIf { it.isNotEmpty() }?.joinToString(" / "),
        ).joinToString(" · ")
    }
}

/** Colour sums shared by the design's pieces (plain ARGB ints, so they can be unit-tested). */
object DesignColour {
    /** The text colour that reads on [argb]: near-black when it is light, white when it is dark (the colour where both contrast alike is luminance 0.18). */
    fun readableOn(argb: Int): Int {
        fun lin(c: Int): Double { val x = c / 255.0; return if (x <= 0.03928) x / 12.92 else Math.pow((x + 0.055) / 1.055, 2.4) }
        val l = 0.2126 * lin(argb shr 16 and 0xFF) + 0.7152 * lin(argb shr 8 and 0xFF) + 0.0722 * lin(argb and 0xFF)
        return if (l > 0.18) 0xFF1A120C.toInt() else 0xFFFFFFFF.toInt()
    }
}

