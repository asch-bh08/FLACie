package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The cover behind the top of Home (22 Dec, 3z7): fades to nothing, never a line at its foot, and scrolls away with the page. */
class HomeCoverTest {
    @Test fun itFadesOutBitByBitToNothing() {
        val f = HomeCoverPlan.FADE
        assertEquals(1f, f.first().second, 0f); assertEquals(0f, f.last().second, 0f); assertEquals(1f, f.last().first, 0f)
        f.zipWithNext { a, b -> assertTrue("$a $b", b.first > a.first && b.second <= a.second) }
        // the last step is a small one: what is cut off at the foot can't be seen
        assertTrue(f[f.size - 2].second <= .15f)
    }

    // 23 Dec: the last pixel row escaped the fade and was seen as a line; the picture stops where the fade is already at nothing
    @Test fun thePictureStopsWhereNothingOfItIsLeft() {
        val gone = HomeCoverPlan.FADE.first { it.second == 0f }.first
        for (h in listOf(400f, 787.5f, 1368.4f, 2100f)) { val e = HomeCoverPlan.pictureEnd(h); assertTrue("$h: $e", e <= h - 3f && e >= h * gone && e == kotlin.math.floor(e)) }
    }

    @Test fun itFitsEveryScreen() {
        for ((w, h) in listOf(320f to 480f, 360f to 800f, 412f to 915f, 673f to 841f, 1280f to 800f)) {
            val x = HomeCoverPlan.height(w, h)
            assertTrue("$w x $h: $x", x in 400f..900f)
        }
        assertEquals(439.2f, HomeCoverPlan.height(360f, 800f), .1f)
    }

    /** Behind a list page (Liked songs, 4e0): gone within the first songs on a phone, and it takes the room on a big window. */
    @Test fun behindAListPageItLeavesTheSongsReadable() {
        for ((w, h) in listOf(320f to 640f, 360f to 800f, 412f to 915f)) assertTrue("$w", HomeCoverPlan.pageHeight(w, h).let { it >= 380f && it < h * .66f })
        assertEquals(760f, HomeCoverPlan.pageHeight(1280f, 1100f), .01f)
        assertTrue(HomeCoverPlan.pageHeight(800f, 1200f) > HomeCoverPlan.pageHeight(412f, 915f))
    }
    @Test fun itHangsOnTheBigCover() {
        // the cover higher up: the picture is shorter by as much; not known yet: the plain rule
        assertEquals(60f, HomeCoverPlan.height(411f, 914f, 360f) - HomeCoverPlan.height(411f, 914f, 300f), .01f)
        assertEquals(HomeCoverPlan.height(411f, 914f), HomeCoverPlan.height(411f, 914f, null), 0f)
        assertTrue(HomeCoverPlan.height(411f, 914f, 360f) > 360f)
        // never the whole screen, nor nothing (a small phone lying down)
        assertTrue(HomeCoverPlan.height(320f, 480f, 420f) <= 480f * .9f); assertTrue(HomeCoverPlan.height(500f, 300f, 60f) >= 300f)
    }

    @Test fun itScrollsAwayWithThePage() {
        assertEquals(0, HomeCoverPlan.top(hero = 0, dial = 168, gap = 168))
        assertEquals(-100, HomeCoverPlan.top(hero = -100, dial = 68, gap = 168))
        // the top line has gone, the dial is still there
        assertEquals(-500, HomeCoverPlan.top(hero = null, dial = -332, gap = 168))
        // further down, or opened there: no picture
        assertNull(HomeCoverPlan.top(null, null, 168)); assertNull(HomeCoverPlan.top(null, -300, null))
    }
}
