package com.ipodemu.player

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** 23 Dec: in the Songs list a name of three lines filled its row to the edges and stood against the next song's. A usual row keeps its height. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w412dp-h915dp")
class LongNameRowTest {
    @get:Rule(order = 0) val screen = BareScreen()
    @get:Rule(order = 1) val rule = createComposeRule()

    @Test fun twoNamesKeepAirBetweenThemAndAUsualRowKeepsItsHeight() {
        rule.setContent {
            Column {
                for (tag in listOf("first", "second")) IpodRow({}, height = 56.dp) { Box(Modifier.fillMaxWidth().height(55.dp).testTag(tag)) }
                IpodRow({}, Modifier.testTag("usual"), height = 56.dp) { Box(Modifier.fillMaxWidth().height(41.dp)) }
            }
        }
        val a = rule.onNodeWithTag("first", useUnmergedTree = true).getUnclippedBoundsInRoot(); val b = rule.onNodeWithTag("second", useUnmergedTree = true).getUnclippedBoundsInRoot()
        assertTrue("from ${a.bottom} to ${b.top}", b.top - a.bottom >= 5.5.dp)
        val usual = rule.onNodeWithTag("usual", useUnmergedTree = true).getUnclippedBoundsInRoot()
        assertEquals(56f, (usual.bottom - usual.top).value, .5f)
    }
}
