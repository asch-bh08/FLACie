package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class FoldMathTest {
    @Test fun aShortListIsGivenWhatTheFoldStillNeeds() {
        assertEquals("fits its screen: stands still", 0, FoldMath.rest(0, 700, 700, 256)); assertEquals(0, FoldMath.rest(0, 500, 700, 256))
        assertEquals("scrolls 60: 196 more", 196, FoldMath.rest(0, 760, 700, 256)); assertEquals("the same from half way", 196, FoldMath.rest(60, 700, 700, 256))
        assertEquals("scrolls enough by itself", 0, FoldMath.rest(0, 956, 700, 256)); assertEquals(0, FoldMath.rest(200, 800, 700, 256))
        assertEquals("its end not seen yet: room for all of it", 256, FoldMath.rest(10, null, 700, 256))
        assertEquals("the header is gone: nothing to do", 0, FoldMath.rest(null, null, 700, 256)); assertEquals(0, FoldMath.rest(null, 400, 700, 256))
    }

    @Test fun foldsWithTheScroll() {
        assertEquals(0f, FoldMath.progress(0f, 256f, true), 0f)
        assertEquals(.5f, FoldMath.progress(128f, 256f, true), 1e-4f)
        assertEquals(1f, FoldMath.progress(900f, 256f, true), 0f)
        assertEquals(0f, FoldMath.progress(100f, 0f, true), 0f)
    }
    @Test fun withLessMotionItIsOneOrTheOther() {
        assertEquals(0f, FoldMath.progress(128f, 256f, false), 0f)
        assertEquals(1f, FoldMath.progress(230f, 256f, false), 0f)
    }
    @Test fun theNameAndPlayFitBeforeMore() {
        for (words in listOf(60f, 200f, 328f)) for (size in listOf(22f, 26f, 30f)) {
            val s = FoldMath.nameScale(size, FoldMath.BAR_NAME, words, 190f, 3 * size, FoldMath.BAR)
            assertTrue(words * s <= 190f + .01f); assertTrue(3 * size * s <= FoldMath.BAR); assertTrue(size * s <= FoldMath.BAR_NAME + .01f)
        }
    }
    @Test fun theNameIsNeverOverTheLinesUnderIt() {
        val gap = 4f; val h = 66f; val scale = .6f; val move = 150f; val top = 100f
        for (i in 0..100) {
            val k = i / 100f
            val nameBottom = top + move * k + h * (1f + (scale - 1f) * k)
            assertTrue("at $k", nameBottom <= top + h + gap + FoldMath.push(k, move, h, scale, gap) + .01f)
        }
        assertEquals(0f, FoldMath.push(0f, move, h, scale, gap), 0f)
    }
    @Test fun aSmallPhoneHasALowerHeader() {
        assertEquals(272f, FoldMath.header(320f), 0f); assertEquals(320f, FoldMath.header(390f), 0f)
    }
}
