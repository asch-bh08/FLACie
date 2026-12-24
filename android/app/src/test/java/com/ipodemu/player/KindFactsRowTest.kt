package com.ipodemu.player

import androidx.compose.ui.layout.FirstBaseline
import androidx.compose.ui.test.getAlignmentLinePosition
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.math.abs

/** 4a5 (23 Dec): in the facts line under a page's title the icon's middle is on the middle of the letters, not a little below it. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class KindFactsRowTest {
    @get:Rule(order = 0) val screen = BareScreen()
    @get:Rule(order = 1) val rule = createComposeRule()

    private fun check(size: Float, mono: Boolean) {
        rule.setContent { KindFacts("Playlist", "2026 · 24 songs", size = size, upper = false, maxLines = 2, mono = mono) }
        val icon = rule.onNodeWithContentDescription("Playlist").getUnclippedBoundsInRoot()
        val words = rule.onNodeWithText("24\u00a0songs", substring = true)
        val baseline = words.getUnclippedBoundsInRoot().top + words.getAlignmentLinePosition(FirstBaseline)
        val letters = baseline - (.35f * size).dp   // the middle of a capital letter
        assertEquals("icon ${icon.top}..${icon.bottom}, letters' middle $letters", 0f, abs(((icon.top + icon.bottom) / 2 - letters).value), 1f)
    }

    @Test fun smallLabel() = check(11f, true)
    @Test fun aPagesFacts() = check(13f, true)
    @Test fun wordsInTheTextFace() = check(14f, false)
}
