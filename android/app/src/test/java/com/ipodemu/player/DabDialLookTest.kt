package com.ipodemu.player

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/** 5c0, 5c1: the radio's display says what is on in plain letters, and each of its six keys its station's whole name, on a narrow, a usual and a wide phone. Pictures: build/dab-dial. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class DabDialLookTest {
    @get:Rule val rule = createAndroidComposeRule<androidx.activity.ComponentActivity>()

    @Config(qualifiers = "w320dp-h900dp-xhdpi") @Test fun narrow() = look("narrow", 1f)
    @Config(qualifiers = "w320dp-h1100dp-xhdpi") @Test fun narrowBigText() = look("narrow-big-text", 1.3f)
    @Config(qualifiers = "w411dp-h914dp-420dpi") @Test fun usual() = look("usual", 1f)
    @Config(qualifiers = "w840dp-h900dp-xhdpi") @Test fun wide() = look("wide", 1f)

    private fun look(name: String, font: Float) {
        RuntimeEnvironment.setFontScale(font)
        val names = listOf("Lab FM London", "Lab Jazz", "Lab Dance UK: The biggest dance anthems", "Lab Radio 5 Live Sports Extra", "Lab Gemeinschaftsrundfunk Oberammergau", "Lab Quiet")
        val stops = names.mapIndexed { i, n -> DialStop("s$i", n, DialKind.entries.first()) }
        rule.mainClock.autoAdvance = false
        rule.setContent { Box(Modifier.fillMaxWidth().padding(16.dp)) { DabDial(stops, "s0", null, true, "ON AIR", "On air now: Artist - A Song With Quite a Long Name", listOf("AAC", "128 kbps"), listOf("Station" to "Lab FM London"), null) {} } }
        repeat(20) { rule.mainClock.advanceTimeByFrame() }
        val v = rule.activity.window.decorView; val b = Bitmap.createBitmap(v.width, v.height, Bitmap.Config.ARGB_8888); rule.runOnUiThread { v.draw(Canvas(b)) }
        File("build/dab-dial").apply { mkdirs() }.resolve("$name.png").outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 90, it) }
        fun whole(text: String, inside: androidx.compose.ui.geometry.Rect?, at: androidx.compose.ui.semantics.SemanticsNode) {
            val r = mutableListOf<TextLayoutResult>(); at.config[SemanticsActions.GetTextLayoutResult].action!!(r)
            assertFalse("$name: \"$text\" whole", r[0].hasVisualOverflow); assertFalse("$name: \"$text\" without dots", (0 until r[0].lineCount).any { r[0].isLineEllipsized(it) })
            if (inside != null) at.boundsInRoot.let { assertTrue("$name: \"$text\" $it inside its key $inside", it.left >= inside.left && it.right <= inside.right && it.bottom <= inside.bottom) }
        }
        whole("the song", null, rule.onAllNodes(hasText("Artist - A Song With Quite a Long Name"), useUnmergedTree = true).fetchSemanticsNodes().single())
        names.forEachIndexed { i, n ->
            val said = com.ipodemu.playback.CarText.station(n); val key = hasContentDescription("Preset ${i + 1}: $n")
            val words = rule.onAllNodes(hasText(said).and(hasAnyAncestor(key)), useUnmergedTree = true).fetchSemanticsNodes()
            assertEquals("$name: $said under its key", 1, words.size)
            if (i == 0) rule.onAllNodes(key).fetchSemanticsNodes().single().let { assertTrue("$name: no empty foot under a short name: ${it.size.height}", it.size.height < (58 + 3 * 16 * font + 14) * rule.density.density) }
            whole(said, rule.onAllNodes(key).fetchSemanticsNodes().single().boundsInRoot, words[0])
        }
    }
}
