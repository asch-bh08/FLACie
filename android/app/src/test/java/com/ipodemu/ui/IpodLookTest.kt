package com.ipodemu.ui

import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import com.ipodemu.App
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/** 3v0: one iPod of each family drawn as on the phone, to look at in app/build/ipod-look (black and white, video, nano). */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w360dp-h780dp-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class IpodLookTest {
    @Test fun eachFamilyDrawsItsMenu() {
        val app = RuntimeEnvironment.getApplication() as App
        val dir = File("build/ipod-look").apply { mkdirs() }
        for (id in listOf("mini2", "nano1", "nano3")) {
            app.prefs.model = id
            val v = IpodView(app)
            v.measure(View.MeasureSpec.makeMeasureSpec(720, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(1560, View.MeasureSpec.EXACTLY))
            v.layout(0, 0, 720, 1560)
            val b = Bitmap.createBitmap(720, 1560, Bitmap.Config.ARGB_8888); v.draw(Canvas(b))
            File(dir, "$id.png").outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 90, it) }
            val seen = HashSet<Int>(); for (y in 0 until 700 step 3) for (x in 0 until 720 step 3) seen += b.getPixel(x, y)
            assertTrue("$id drew nothing", seen.size > 4)
            v.release()
        }
    }
}
