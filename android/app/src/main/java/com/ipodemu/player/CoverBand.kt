package com.ipodemu.player

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * The covers across the top of an album's or playlist's page where there is room (4a5, 23 Dec; the web's .pg-band): up to four side by side from the
 * screen's top edge, going out into the page. One alone lies there soft, behind its sharp self. It is behind the page and takes no height, so the
 * songs start where they did. [songsOver]: the song list stands beside the cover and lies over the band. [gone]: the px the page has scrolled up by, null once the top is off the screen.
 */
@Composable
internal fun CoverBand(covers: List<String>, height: Dp, songsOver: Boolean = false, gone: () -> Int?) {
    if (covers.isEmpty()) return
    val density = LocalDensity.current
    val bar = WindowInsets.statusBars.getTop(density)
    val page = Palette.bg
    val across = remember(page) { Brush.horizontalGradient(0f to page.copy(alpha = .62f), .55f to page.copy(alpha = .40f), 1f to page.copy(alpha = .14f)) }
    val down = remember(page) { Brush.verticalGradient(0f to page.copy(alpha = .46f), .3f to page.copy(alpha = .18f), 1f to page.copy(alpha = .62f)) }
    // several covers are sharp, and the name and facts run right across them: more shade there, as the web's .pg-band (24 Dec, 4e9)
    // (beside the songs, their hearts and times lie on the band's right end: as much shade there)
    val words = remember(page, covers.size, songsOver) { if (covers.size < 2) null else Brush.horizontalGradient(0f to page.copy(alpha = .48f), .6f to page.copy(alpha = .44f), 1f to page.copy(alpha = if (songsOver) .56f else .26f)) }
    val fade = remember { Brush.verticalGradient(0f to Color.Black, .5f to Color.Black, .74f to Color.Black.copy(alpha = .6f), .9f to Color.Black.copy(alpha = .2f), 1f to Color.Transparent) }
    Box(Modifier.fillMaxWidth().wrapContentHeight(Alignment.Top, unbounded = true).height(with(density) { bar.toDp() } + height).graphicsLayer {
        val y = gone(); translationY = -(bar + (y ?: 0)).toFloat(); alpha = if (y == null) 0f else 1f
        clip = true; compositingStrategy = CompositingStrategy.Offscreen
    }.drawWithContent { drawContent(); drawRect(across); drawRect(down); words?.let { drawRect(it) }; drawRect(fade, blendMode = BlendMode.DstIn) }) {
        Row(Modifier.fillMaxSize()) {
            // (Android before 12 cannot blur: there the small copy of the one cover, drawn this big, is soft by itself)
            for (c in covers) ArtImage(c, Modifier.weight(1f).fillMaxHeight().then(if (covers.size == 1) Modifier.scale(1.12f).blur(26.dp) else Modifier),
                thumb = covers.size == 1, full = covers.size > 1, corner = 0.dp)
        }
    }
}
