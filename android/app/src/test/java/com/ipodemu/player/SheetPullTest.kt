package com.ipodemu.player

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** A sheet pulled down by the finger (3f7, 24 Dec): a flick closes it, thrown back up it stays, and it is never left hanging halfway. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class SheetPullTest {
    @get:Rule(order = 0) val screen = BareScreen()
    @get:Rule(order = 1) val rule = createComposeRule()

    @Test fun whichWayItIsThrownCountsBeforeHowFar() {
        assertTrue("a short flick down", SheetPull.closes(30f, 1500f, 120f))
        assertFalse("a short slow pull", SheetPull.closes(30f, 100f, 120f))
        assertTrue("a long slow pull", SheetPull.closes(150f, 0f, 120f))
        assertFalse("pulled far, then thrown back up", SheetPull.closes(200f, -900f, 120f))
        assertFalse("hardly touched", SheetPull.closes(3f, 1500f, 120f))
    }

    @Test fun theDimGoesWithTheSheet() {
        assertEquals(1f, SheetPull.dim(0f), 0f); assertTrue(SheetPull.dim(120f) < .8f); assertEquals(.3f, SheetPull.dim(5000f), .001f)
    }

    private lateinit var pull: SheetPull; private var closed = 0
    private fun sheet() = rule.setContent {
        pull = rememberSheetPull({ closed++ })
        Box(Modifier.size(300.dp, 600.dp).graphicsLayer { translationY = pull.y }.testTag("sheet").pullToClose(pull))
    }
    private fun px(dp: Int) = dp * rule.density.density

    @Test fun aQuickShortFlickCloses() {
        sheet()
        rule.onNodeWithTag("sheet").performTouchInput { down(Offset(100f, 20f)); repeat(6) { moveBy(Offset(0f, px(12)), 10) }; up() }
        rule.waitForIdle(); assertEquals(1, closed)
    }

    @Test fun aShortSlowPullGoesHome() {
        sheet()
        rule.onNodeWithTag("sheet").performTouchInput { down(Offset(100f, 20f)); repeat(12) { moveBy(Offset(0f, px(6)), 60) }; advanceEventTime(300); up() }
        rule.waitForIdle(); assertEquals(0, closed); assertEquals(0f, pull.y, .5f)
    }

    // a busy phone passes a quick flick on as two moves, and Android's measure of speed wants three (24 Dec, red on the emulator)
    @Test fun aFlickOfOnlyTwoMovesClosesToo() {
        sheet()
        rule.onNodeWithTag("sheet").performTouchInput { down(Offset(100f, 20f)); repeat(2) { moveBy(Offset(0f, px(37)), 30) }; up() }
        rule.waitForIdle(); assertEquals(1, closed)
    }

    @Test fun aRowThatGoesAwayDoesNotMoveASheetAFingerHasPulled() {
        val rows = androidx.compose.runtime.mutableStateOf(true); lateinit var rise: SheetRise
        rule.setContent {
            pull = rememberSheetPull({ closed++ }); rise = rememberSheetRise(Unit, 600.dp, .9f, pull)
            androidx.compose.foundation.layout.Column(Modifier.testTag("sheet").then(rise.room).pullToClose(pull)) {
                if (rows.value) Box(rise.row(0).size(300.dp, 35.dp))
                for (i in 1..12) Box(rise.row(i).size(300.dp, 56.dp))
            }
        }
        rule.waitForIdle(); val before = rise.cap
        rule.onNodeWithTag("sheet").performTouchInput { down(Offset(100f, 20f)); repeat(12) { moveBy(Offset(0f, px(6)), 60) }; advanceEventTime(300); up() }
        rule.waitForIdle(); rows.value = false; rule.waitForIdle()
        assertEquals(0f, pull.y, .5f); assertEquals(before, rise.cap, .5f)
    }

    @Test fun aPullTheSystemTakesOverGoesHomeToo() {
        sheet()
        rule.onNodeWithTag("sheet").performTouchInput { down(Offset(100f, 20f)); repeat(10) { moveBy(Offset(0f, px(8)), 16) } }
        rule.waitForIdle(); assertTrue("it follows the finger: ${pull.y}", pull.y > px(30))
        rule.onNodeWithTag("sheet").performTouchInput { cancel() }
        rule.waitForIdle(); assertEquals(0, closed); assertEquals(0f, pull.y, .5f)
    }
}
