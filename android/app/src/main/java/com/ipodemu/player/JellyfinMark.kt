package com.ipodemu.player

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Jellyfin's own mark, its shape unchanged, its colour the page's (4j3) (jellyfin-ux branding/SVG/icon-transparent.svg, CC BY-SA 4.0, see THIRD-PARTY-NOTICES.md). */
object JellyfinMark {
    const val INNER = "M256,201.6c-20.4,0-86.2,119.3-76.2,139.4s142.5,19.9,152.4,0S276.5,201.6,256,201.6z"
    const val OUTER = "M256,23.3c-61.6,0-259.8,359.4-229.6,420.1s429.3,60,459.2,0S317.6,23.3,256,23.3z M406.5,390.8c-19.6,39.3-281.1,39.8-300.9,0s110.1-275.3,150.4-275.3S426.1,351.4,406.5,390.8z"
    val paths by lazy { listOf(INNER, OUTER).map { PathParser().parsePathString(it).toPath() } }
    /** The theme colour as it reads on the chip's [ground]: mixed with white, or with black on a light one, just until it does (4.5 to 1). */
    fun lit(theme: Color, ground: Color): Color {
        val g = ground.luminance() + .05f; val to = if (g < .23f) Color.White else Color.Black
        for (i in 0..20) { val c = lerp(theme.copy(alpha = 1f), to, i / 20f); val l = c.luminance() + .05f; if (maxOf(l, g) / minOf(l, g) >= 4.5f) return c }
        return to
    }

    /** In one [color], as every icon round it. */
    fun draw(scope: DrawScope, color: Color) = with(scope) {
        val s = minOf(size.width, size.height)
        translate((size.width - s) / 2, (size.height - s) / 2) {
            scale(s / 512f, s / 512f, pivot = Offset.Zero) { for (p in paths) drawPath(p, color) }
        }
    }
}

/** Where the song plays from, on Now Playing: the mark on the ground and in the ink of the quality beside it (4p4, 4p5); with no [ink] of its own, the page's [theme] colour (4j3) on [tone]. */
@Composable
fun JellyfinChip(theme: Color, tone: Color, modifier: Modifier = Modifier, ink: Color? = null) = Box(
    modifier.heightIn(min = 22.dp).clip(RoundedCornerShape(Kit.rFormat)).background(tone).padding(horizontal = 7.dp)
        .semantics { contentDescription = "Playing from Jellyfin" },
    contentAlignment = Alignment.Center,
) { val c = ink ?: JellyfinMark.lit(theme, tone); Canvas(Modifier.size(15.dp)) { JellyfinMark.draw(this, c) } }

/** The mark where the name "Jellyfin" stood as a song's source (4n2): the word is only what TalkBack reads. */
@Composable
fun JellyfinWord(color: Color, size: Dp, modifier: Modifier = Modifier) =
    Canvas(modifier.size(size).semantics { contentDescription = "Jellyfin" }) { JellyfinMark.draw(this, color) }

/** The mark as a row tag beside the quality: a [StatusTag] with the mark for its word, so the two have one outline and one height (4p4, 4p5). */
@Composable
internal fun JellyfinTag(tone: StatusTone, compact: Boolean = false) {
    val ink = Color(KitTags.statusInk(tone, LocalScheme.current.accent.toArgbInt()))
    val shape = RoundedCornerShape(50)
    Box(Modifier.clip(shape).border(1.dp, ink.copy(alpha = KitTags.rimAlpha(tone)), shape).padding(horizontal = if (compact) 7.dp else 10.dp, vertical = if (compact) 0.dp else 3.dp), contentAlignment = Alignment.Center) {
        // an empty word of the tag's own size gives the height
        NoCutText(" ", style = TextStyle(fontSize = 11.sp, fontFamily = DesignFonts.sans, fontWeight = FontWeight.SemiBold))
        JellyfinWord(ink, with(LocalDensity.current) { 13.sp.toDp() })
    }
}
