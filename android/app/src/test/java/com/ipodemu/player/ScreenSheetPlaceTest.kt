package com.ipodemu.player

import android.view.WindowManager
import android.view.inspector.WindowInspector
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupPositionProvider
import androidx.compose.ui.window.PopupProperties
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File

/** A sheet as large as the screen lies on the screen, wherever the button stands that opened it. Invite on a live station (27 Dec) opened from its button down: the list of
 *  people was below the screen's edge, and nobody could be invited. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class ScreenSheetPlaceTest {
    @get:Rule(order = 0) val bare = BareScreen()
    @get:Rule(order = 1) val rule = createComposeRule()

    private fun top(at: PopupPositionProvider?): Int {
        rule.setContent {
            Box(Modifier.offset(20.dp, 300.dp).size(80.dp, 40.dp)) {
                val whole = PopupProperties(clippingEnabled = false)
                if (at != null) Popup(popupPositionProvider = at, properties = whole) { Box(Modifier.fillMaxSize()) } else Popup(properties = whole) { Box(Modifier.fillMaxSize()) }
            }
        }
        rule.waitForIdle()
        return WindowInspector.getGlobalWindowViews().map { it.layoutParams as WindowManager.LayoutParams }.last { it.type != WindowManager.LayoutParams.TYPE_BASE_APPLICATION }.y
    }

    @Test fun `it covers the screen from its top`() = assertEquals(0, top(WholeScreen))

    @Test fun `left to itself it starts at the button`() = assertTrue(top(null) > 0)

    @Test fun `every sheet that may leave the window says where it lies`() {
        val loose = File("src/main/java/com/ipodemu").walk().filter { it.extension == "kt" }.flatMap { f -> f.readLines().withIndex().filter { (_, l) -> "Popup(" in l && "clippingEnabled = false" in l && "popupPositionProvider" !in l }.map { (n, _) -> "${f.name}:${n + 1}" } }.toList()
        assertEquals(emptyList<String>(), loose)
    }
}
