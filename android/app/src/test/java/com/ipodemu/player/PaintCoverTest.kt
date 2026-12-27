package com.ipodemu.player

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import kotlin.math.abs

/** A cover drawn in one go (PaintCover.kt) looks as the box in a box did: the same picture in the same place, its corners as round. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w411dp-h914dp-420dpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class PaintCoverTest {
    @get:Rule(order = 0) val screen = BareScreen()
    @get:Rule(order = 1) val rule = createAndroidComposeRule<ComponentActivity>()

    /** A picture in which every shift shows: stripes and a slope of colour. */
    private fun cover(w: Int, h: Int) = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888).also { b ->
        for (y in 0 until h) for (x in 0 until w) b.setPixel(x, y, android.graphics.Color.rgb(x * 255 / w, y * 255 / h, if ((x / 7 + y / 5) % 2 == 0) 220 else 40))
    }
    private class Case(val pic: Bitmap, val w: Int, val h: Int, val corner: Int) { override fun toString() = "${pic.width}x${pic.height} in ${w}x$h, corner $corner" }

    @Test fun itLooksTheSame() {
        val cases = listOf(240 to 240, 960 to 960, 320 to 180, 181 to 320).map { (w, h) -> cover(w, h) }.flatMap { p -> listOf(Case(p, 110, 110, 8), Case(p, 368, 368, 14), Case(p, 301, 201, 0), Case(p, 111, 111, -1)) }
        var case by mutableStateOf(cases[0]); var new by mutableStateOf(false)
        rule.setContent {
            val d = LocalDensity.current; val c = case
            val shape = if (c.corner < 0) CircleShape else RoundedCornerShape(c.corner.dp); val m = with(d) { Modifier.size(c.w.toDp(), c.h.toDp()) }
            if (new) Box(m.paintCover(c.pic.asImageBitmap(), shape).fillMaxSize())
            else Box(m.clip(shape)) { Image(c.pic.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop) }
        }
        fun shot(): Bitmap { rule.waitForIdle(); val v = rule.activity.window.decorView; return Bitmap.createBitmap(v.width, v.height, Bitmap.Config.ARGB_8888).also { b -> rule.runOnUiThread { v.draw(Canvas(b)) } } }
        val said = StringBuilder(); var worst = 0
        for (c in cases) {
            rule.runOnUiThread { case = c; new = false }; val a = shot(); rule.runOnUiThread { new = true }; val b = shot()
            var most = 0; var off = 0; var inside = 0
            for (y in 0 until c.h + 4) for (x in 0 until c.w + 4) {
                val p = a.getPixel(x, y); val q = b.getPixel(x, y)
                val far = listOf(16, 8, 0).maxOf { abs((p shr it and 255) - (q shr it and 255)) }
                if (far > 0) { off++; if (x in c.w / 4..c.w * 3 / 4 && y in c.h / 4..c.h * 3 / 4) inside = maxOf(inside, far) }; most = maxOf(most, far)
            }
            assertTrue("something is drawn: $c", a.getPixel(c.w / 2, c.h / 2) != a.getPixel(c.w + 3, c.h + 3))
            said.append("$c: $off pixels differ, by $most of 255 at most, $inside in the middle\n"); worst = maxOf(worst, most)
        }
        java.io.File("build/paint-cover.txt").writeText(said.toString())
        assertTrue("no pixel is off by what an eye could see:\n$said", worst <= 4)
    }

    /** One cover, one drawing: put back into boxes, every page pays two layers a cover again and nothing else would say so. */
    @Test fun aCoverThatIsThereHasNoLayerOfItsOwn() {
        val art = java.io.File("src/main/java/com/ipodemu/player/Widgets.kt").readText().replace("\r\n", "\n").substringAfter("\nfun ArtImage(").substringBefore("\n}\n")
        val quick = art.indexOf("if (img != null && !full) { Box(modifier.paintCover(img, shape)"); assertTrue("drawn in one go", quick > 0)
        assertTrue("before any box that is cut to a shape", quick < art.indexOf("Box(modifier.clip(shape)"))
        val paint = java.io.File("src/main/java/com/ipodemu/player/PaintCover.kt").readText().substringAfter("fun Modifier.paintCover(")
        for (layer in listOf("clip(", "graphicsLayer", "clipToBounds")) assertEquals("no $layer", false, layer in paint)
    }

    @Test fun itIsCutAsCropDoes() {
        assertEquals(CoverFit(androidx.compose.ui.unit.IntSize(178, 100), -39, 0), CoverFit.crop(320, 180, androidx.compose.ui.geometry.Size(100f, 100f)))
        assertEquals(CoverFit(androidx.compose.ui.unit.IntSize(100, 100), 0, 0), CoverFit.crop(960, 960, androidx.compose.ui.geometry.Size(100f, 100f)))
    }
}
