package com.ipodemu.player

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.unit.Density
import com.ipodemu.App
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** 4d7 (23 Dec): the song menu's last row, the way to everything else, is in sight as the menu opens: also at big text on the smallest phone, and on its side. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class SheetMoreInSightTest {
    @get:Rule(order = 0) val screen = BareScreen()
    @get:Rule(order = 1) val rule = createComposeRule()

    private val names = listOf("Play next", "Add to queue", "Add to playlist", "Like", "Go to artist", "Go to album", "Share")
    private fun open(text: Float, all: Boolean = false) {
        val spec = SheetSpec("A song with a rather long name (Live at the Theatre)", "Somebody", names.drop(3).map { SheetItem(it, Glyph.NOTE) { } }, art = "", tiles = names.take(3).map { SheetItem(it, Glyph.NOTE) { } })   // (4h8, 4i1: three big ones over the rows)
        spec.more = SheetItem("More for this song", Glyph.MORE, detail = "Save, radio, rate, the DJ, info") { }
        // (the song's cover asks for the app, which the real screen always has; without it all three stopped before they measured anything, 23 Dec)
        rule.setContent { val d = LocalDensity.current; CompositionLocalProvider(LocalDensity provides Density(d.density, text), LocalApp provides RuntimeEnvironment.getApplication() as App) { Sheet(spec, {}, plainSheetColours()) } }
        rule.waitForIdle()
        val foot = rule.onRoot().getUnclippedBoundsInRoot().bottom
        val more = rule.onNodeWithText("More for this song").assertIsDisplayed().getUnclippedBoundsInRoot()
        assertTrue("ends at ${more.bottom}, the screen at $foot", more.bottom <= foot)
        // where the screen has the room every row is whole without a scroll (the last one was cut, 23 Dec)
        if (all) for (n in names) assertTrue("$n is whole as it opens", rule.onNodeWithText(n).getUnclippedBoundsInRoot().bottom <= more.top)
        for (n in names) assertTrue("$n is over More", rule.onNodeWithText(n).performScrollTo().assertIsDisplayed().getUnclippedBoundsInRoot().bottom <= more.top)
    }

    @Config(qualifiers = "w412dp-h915dp") @Test fun aUsualPhone() = open(1f, all = true)
    @Config(qualifiers = "w320dp-h640dp") @Test fun theSmallestPhoneWithBigText() = open(1.3f)
    /** 23 Dec: the sheet keeps to 640 dp in the middle of a tablet; its limit was ignored. */
    @Config(qualifiers = "w800dp-h1280dp") @Test fun aTabletsMenuIsNotAsWideAsTheScreen() {
        open(1f, all = true)
        val row = rule.onNodeWithText("Play next").getUnclippedBoundsInRoot()
        assertTrue("starts at ${row.left}", row.left.value >= 80f)
    }
    @Config(qualifiers = "w915dp-h412dp-land") @Test fun onItsSide() = open(1f)
}
