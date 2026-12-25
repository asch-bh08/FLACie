package com.ipodemu.player

import androidx.compose.ui.geometry.Rect
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** 25 Dec, two faults the walks found: unfolding turned song info into the queue; the DJ's box lay over the button it lit. */
class PaneCarryTest {
    @Test fun the_open_page_stays_open_when_the_phone_is_unfolded_and_folded() {
        for (p in listOf("info", "lyrics", "viz", "queue")) assertEquals(p, PaneCarry.unfolded(p, "queue"))
        assertEquals("the cover alone: the last page beside it", "lyrics", PaneCarry.unfolded("art", "lyrics"))
        assertEquals("info", PaneCarry.folded("info")); assertEquals("art", PaneCarry.folded("queue"))
    }

    @Test fun no_cover_is_smaller_than_nothing() {
        for (compact in listOf(true, false)) {
            for (side in listOf(-4f, 0f, 20f, 40f)) assertEquals("$side", false, NowPlayingFit.coverShows(side, compact))
            assertTrue(NowPlayingFit.coverShows(200f, compact))
        }
    }

    @Test fun the_djs_box_ends_above_the_button_it_lights() {
        val box = Rect(32f, 300f, 688f, 660f); val foot = 760f
        val more = Rect(568f, 640f, 672f, 744f)
        val top = DjBoxPlace.over(more, box, foot, 12f, 32f)!!
        assertTrue(top + box.height <= more.top - 12f)
        // the walk's 360 x 500 dp: the foot is worked out 48 px higher than the box stands, so the button seemed to be under it
        assertEquals(188f, DjBoxPlace.over(Rect(624f, 596f, 700f, 672f), Rect(32f, 254f, 688f, 614f), 568f, 16f, 32f, 48f)!!, .1f); assertEquals(null, DjBoxPlace.over(Rect(624f, 596f, 700f, 672f), Rect(32f, 254f, 688f, 614f), 568f, 16f, 32f))
        assertEquals("below the box: it stays", null, DjBoxPlace.over(Rect(568f, 800f, 672f, 900f), box, foot, 12f, 32f))
        assertEquals("beside it: it stays", null, DjBoxPlace.over(Rect(700f, 640f, 716f, 744f), box, foot, 12f, 11f))
        assertEquals("no room above: it stays", null, DjBoxPlace.over(Rect(568f, 380f, 672f, 484f), box, foot, 12f, 32f))
    }
}
