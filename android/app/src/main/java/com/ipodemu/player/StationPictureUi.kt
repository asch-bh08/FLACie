package com.ipodemu.player

import android.graphics.Bitmap
import android.graphics.Paint
import android.graphics.Typeface
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.shape.RoundedCornerShape
import com.ipodemu.library.StationPicture

/**
 * A station's picture, the same everywhere (4v7; the web's StationPictureView): the drawn one, and over it a DAB station's own picture when that is
 * roughly square and large enough. [modifier] says its width; it is square. [named] off: the name stands under it already (Home's half circle), so only the drawing.
 */
@Composable
internal fun StationPictureBox(name: String, modifier: Modifier = Modifier, logo: String = "", corner: Dp = 14.dp, named: Boolean = true) {
    val ctx = LocalContext.current
    var own by remember(logo) { mutableStateOf<Bitmap?>(null) }
    LaunchedEffect(logo) { if (logo.startsWith("http")) own = RemoteArt.load(ctx, logo)?.takeIf { StationPicture.ownFits(it.width, it.height) } }
    Box(modifier.aspectRatio(1f).clip(RoundedCornerShape(corner))) {
        Box(Modifier.fillMaxSize().drawWithCache {
            val seed = StationPicture.seed(name)
            val (a, b) = StationPicture.colours[seed % StationPicture.colours.size]
            val lines = StationPicture.lines(name)
            val two = named && lines.size > 1
            val path = PathParser().parsePathString(StationPicture.shapes[StationPicture.shape(name)].path).toPath()
            val u = size.width / 100f
            val brush = Brush.linearGradient(listOf(Color(a), Color(b)), Offset.Zero, Offset(size.width, size.height))
            val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = android.graphics.Color.WHITE; textAlign = Paint.Align.CENTER; typeface = Typeface.DEFAULT_BOLD; textSize = StationPicture.size(lines) * u
            }
            // a phone's letters are wider than the web's: the longest line always stands inside the picture
            val widest = lines.maxOf { paint.measureText(it) }
            if (widest > 92 * u) paint.textSize *= 92 * u / widest
            onDrawBehind {
                val bmp = own
                if (bmp != null) {
                    drawRect(Color.White)
                    val side = minOf(bmp.width, bmp.height)
                    drawImage(bmp.asImageBitmap(), IntOffset((bmp.width - side) / 2, (bmp.height - side) / 2), IntSize(side, side), dstSize = IntSize(size.width.toInt(), size.height.toInt()))
                    return@onDrawBehind
                }
                drawRect(brush)
                translate(if (two) 10 * u else 0f, if (named) 0f else 6 * u) {
                    scale(u * if (two) .8f else 1f, pivot = Offset.Zero) {
                        drawCircle(Color.White.copy(alpha = .1f), 37f, Offset(50f, 44f))
                        drawPath(path, Color.White, style = Stroke(3.2f, cap = StrokeCap.Round, join = StrokeJoin.Round))
                    }
                }
                if (named) drawIntoCanvas { c -> lines.forEachIndexed { i, l -> c.nativeCanvas.drawText(l, 50 * u, (if (two) 82f + i * 12 else 92f) * u, paint) } }
            }
        })
    }
}
