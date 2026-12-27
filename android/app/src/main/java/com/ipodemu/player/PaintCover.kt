package com.ipodemu.player

import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.ImageShader
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.ShaderBrush
import androidx.compose.ui.graphics.drawOutline
import androidx.compose.ui.unit.IntSize
import kotlin.math.max
import kotlin.math.roundToInt

/** Where a picture of [w] by [h] goes in a box, cut to fill it (what ContentScale.Crop in the middle does, to the pixel): its size, and its left and top there. */
data class CoverFit(val size: IntSize, val left: Int, val top: Int) {
    companion object {
        fun crop(w: Int, h: Int, box: Size): CoverFit {
            val k = max(box.width / w, box.height / h); val bw = box.width.roundToInt(); val bh = box.height.roundToInt()
            val sw = (w * k).roundToInt(); val sh = (h * k).roundToInt()
            return CoverFit(IntSize(sw, sh), ((bw - sw) / 2f).roundToInt(), ((bh - sh) / 2f).roundToInt())
        }
    }
}

/**
 * A cover with its round corners as ONE drawing: the picture is the paint its shape is filled with. It was a box cut to the shape with a picture cut to its bounds
 * in it: two layers and two boxes for every cover, on every page, each composited again at every step of a scroll (4l1, 27 Dec). PaintCoverTest holds the two side by side.
 */
fun Modifier.paintCover(img: ImageBitmap, shape: Shape): Modifier = drawWithCache {
    if (size.width <= 0f || size.height <= 0f) return@drawWithCache onDrawBehind { }
    val fit = CoverFit.crop(img.width, img.height, size)
    val shader = ImageShader(img).apply { setLocalMatrix(android.graphics.Matrix().apply { setScale(fit.size.width.toFloat() / img.width, fit.size.height.toFloat() / img.height); postTranslate(fit.left.toFloat(), fit.top.toFloat()) }) }
    val brush = ShaderBrush(shader); val outline = shape.createOutline(size, layoutDirection, this)
    onDrawBehind { drawOutline(outline, brush) }
}
