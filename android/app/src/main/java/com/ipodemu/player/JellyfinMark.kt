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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp

/** Jellyfin's own mark, unchanged (jellyfin-ux branding/SVG/icon-transparent.svg, CC BY-SA 4.0, see THIRD-PARTY-NOTICES.md). */
object JellyfinMark {
    const val INNER = "M256,201.6c-20.4,0-86.2,119.3-76.2,139.4s142.5,19.9,152.4,0S276.5,201.6,256,201.6z"
    const val OUTER = "M256,23.3c-61.6,0-259.8,359.4-229.6,420.1s429.3,60,459.2,0S317.6,23.3,256,23.3z M406.5,390.8c-19.6,39.3-281.1,39.8-300.9,0s110.1-275.3,150.4-275.3S426.1,351.4,406.5,390.8z"
    val paths by lazy { listOf(INNER, OUTER).map { PathParser().parsePathString(it).toPath() } }
    private val own = Brush.linearGradient(listOf(Color(0xFFAA5CC3), Color(0xFF00A4DC)), Offset(110.25f, 213.3f), Offset(496.14f, 436.09f))

    /** In its own colours, or in one [color] where every icon round it has one (the Library's tiles, a menu). */
    fun draw(scope: DrawScope, color: Color? = null) = with(scope) {
        val s = minOf(size.width, size.height)
        translate((size.width - s) / 2, (size.height - s) / 2) {
            scale(s / 512f, s / 512f, pivot = Offset.Zero) { for (p in paths) if (color == null) drawPath(p, own) else drawPath(p, color) }
        }
    }
}

/** Where the song plays from, on Now Playing: the mark on its own dark chip beside the quality (4d2), as on the web. */
@Composable
fun JellyfinChip(modifier: Modifier = Modifier) = Box(
    modifier.heightIn(min = 22.dp).clip(RoundedCornerShape(Kit.rFormat)).background(Color(0xE60B1226)).padding(horizontal = 7.dp)
        .semantics { contentDescription = "Playing from Jellyfin" },
    contentAlignment = Alignment.Center,
) { Canvas(Modifier.size(15.dp)) { JellyfinMark.draw(this) } }
