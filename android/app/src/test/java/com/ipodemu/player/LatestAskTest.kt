package com.ipodemu.player

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The DJ helper on a slow line (3s6): an answer that comes after another question, or after the helper was shut, is dropped. */
class LatestAskTest {
    private val asked = LatestAsk()
    @Test fun theOnlyQuestionIsWanted() = assertTrue(asked.wanted(asked.ask()))
    @Test fun aNewerQuestionReplacesIt() {
        val first = asked.ask(); val second = asked.ask()
        assertFalse(asked.wanted(first)); assertTrue(asked.wanted(second))
    }
    @Test fun shutTheHelperAndNoAnswerIsWanted() { val mine = asked.ask(); asked.drop(); assertFalse(asked.wanted(mine)) }
}
