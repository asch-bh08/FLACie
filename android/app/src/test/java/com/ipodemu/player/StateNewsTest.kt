package com.ipodemu.player

import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.concurrent.thread

/** Twice, as Compose's own announcing works in the first test of a process only: what is written with no screen up is announced, and the rule's last wait ends. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = android.app.Application::class)
class StateNewsTest {
    @get:Rule(order = 0) val news = StateNews()
    @get:Rule(order = 1) val rule = createEmptyComposeRule()
    private fun lateWord() { val s = mutableIntStateOf(0); thread { s.intValue = 1 }.join(); assertEquals(1, s.intValue) }

    @Test fun late_news_is_announced() = lateWord()
    @Test fun late_news_is_announced_in_the_next_test_too() = lateWord()
}
