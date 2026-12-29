package com.ipodemu.player

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** 4s8: saving the queue pressed twice makes one playlist; another queue, or the same one later, is saved. */
class SavedOnceTest {
    @Test fun aSecondPressOnTheSameQueueSavesNothing() {
        val once = SavedOnce()
        assertFalse(once.again(listOf("a", "b"), 10_000)); assertTrue(once.again(listOf("a", "b"), 10_300))
        assertFalse(once.again(listOf("a", "c"), 10_600)); assertFalse(once.again(listOf("a", "c"), 20_000))
    }
}
