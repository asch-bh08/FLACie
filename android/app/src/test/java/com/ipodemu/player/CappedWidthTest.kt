package com.ipodemu.player

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.width
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.assertHeightIsEqualTo
import androidx.compose.ui.test.assertWidthIsEqualTo
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File

/** 4a6: a cover is a part of the width, never above its limit, on a phone on its side too. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class CappedWidthTest {
    @get:Rule(order = 0) val screen = BareScreen()
    @get:Rule(order = 1) val rule = createComposeRule()

    @Test fun theLimitHoldsAndASmallerPartStays() {
        rule.setContent {
            Column(Modifier.width(200.dp)) {
                Box(Modifier.cappedWidth(.7f, 100.dp).aspectRatio(1f).testTag("limit"))
                Box(Modifier.cappedWidth(.5f, 180.dp).aspectRatio(1f).testTag("part"))
            }
        }
        rule.onNodeWithTag("limit").assertWidthIsEqualTo(100.dp).assertHeightIsEqualTo(100.dp)
        rule.onNodeWithTag("part").assertWidthIsEqualTo(100.dp)
    }

    /** `fillMaxWidth(.7f).widthIn(max = ...)` looks like a limit and is none. */
    @Test fun noLimitThatDoesNothing() {
        val main = listOf(File("src/main/java"), File("app/src/main/java")).first { it.exists() }
        val bad = main.walkTopDown().filter { it.extension == "kt" }.flatMap { f -> f.readLines().withIndex().filter { (_, l) -> Regex("""fillMaxWidth\(\.\d+f\)\.widthIn\(max""").containsMatchIn(l) && !l.trimStart().startsWith("*") }.map { "${f.name}:${it.index + 1}" } }.toList()
        assertEquals(emptyList<String>(), bad)
    }
}
