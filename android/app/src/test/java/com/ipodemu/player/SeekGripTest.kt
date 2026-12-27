package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** 4s3: a swipe that starts on the seek line under a graph is a swipe, unless it starts on the thumb. */
class SeekGripTest {
    @Test fun onlyTheThumbIsDragged() {
        assertTrue(SeekGrip.onThumb(520f, 500f, 84f)); assertFalse(SeekGrip.onThumb(700f, 500f, 84f)); assertFalse(SeekGrip.onThumb(300f, 500f, 84f))
    }
    @Test fun aSwipeGoesToTheNextGraph() {
        assertEquals(1, SeekGrip.step(-200f, 60f)); assertEquals(-1, SeekGrip.step(200f, 60f)); assertEquals(0, SeekGrip.step(30f, 60f))
    }
}
