package com.ipodemu.player

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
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
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp

/** Jellyfin's own mark, its shape unchanged, its colour the page's (4j3) (jellyfin-ux branding/SVG/icon-transparent.svg, CC BY-SA 4.0, see THIRD-PARTY-NOTICES.md). */
object JellyfinMark {
    const val INNER = "M256,201.6c-20.4,0-86.2,119.3-76.2,139.4s142.5,19.9,152.4,0S276.5,201.6,256,201.6z"
    const val OUTER = "M256,23.3c-61.6,0-259.8,359.4-229.6,420.1s429.3,60,459.2,0S317.6,23.3,256,23.3z M406.5,390.8c-19.6,39.3-281.1,39.8-300.9,0s110.1-275.3,150.4-275.3S426.1,351.4,406.5,390.8z"
    val paths by lazy { listOf(INNER, OUTER).map { PathParser().parsePathString(it).toPath() } }
    /** The chip's ground: the dark one with some of the theme's colour in it (4k9), as the web's .ls-from. */
    fun ground(theme: Color): Color { val t = .22f; return Color(0x0D / 255f * (1 - t) + theme.red * t, 0x0F / 255f * (1 - t) + theme.green * t, 0x12 / 255f * (1 - t) + theme.blue * t) }
    /** The theme colour as it reads on the chip: a dark one is mixed with white just until it does (4.5 to 1). */
    fun lit(theme: Color): Color {
        val dark = ground(theme).luminance() + .05f
        for (i in 0..20) { val c = lerp(theme.copy(alpha = 1f), Color.White, i / 20f); if ((c.luminance() + .05f) / dark >= 4.5f) return c }
        return Color.White
    }

    /** In one [color], as every icon round it. */
    fun draw(scope: DrawScope, color: Color) = with(scope) {
        val s = minOf(size.width, size.height)
        translate((size.width - s) / 2, (size.height - s) / 2) {
            scale(s / 512f, s / 512f, pivot = Offset.Zero) { for (p in paths) drawPath(p, color) }
        }
    }
}

/** Where the song plays from, on Now Playing: the mark on its own chip beside the quality (4d2), mark and ground in the page's [theme] colour (4j3, 4k9), as on the web. */
@Composable
fun JellyfinChip(theme: Color, modifier: Modifier = Modifier) = Box(
    modifier.heightIn(min = 22.dp).clip(RoundedCornerShape(Kit.rFormat)).background(JellyfinMark.ground(theme)).padding(horizontal = 7.dp)
        .semantics { contentDescription = "Playing from Jellyfin" },
    contentAlignment = Alignment.Center,
) { val c = JellyfinMark.lit(theme); Canvas(Modifier.size(15.dp)) { JellyfinMark.draw(this, c) } }
