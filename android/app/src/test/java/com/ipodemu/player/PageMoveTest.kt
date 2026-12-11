package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Test

/** How a page change moves (as the web's pages since b125): deeper rises in from a touch right, a tab change cross-fades with a small rise,
 *  Back fades in (the swipe-back drag already moved the page), and nothing moves with Animations off. */
class PageMoveTest {
    @Test fun going_deeper_slides_in() = assertEquals(PageMove.PUSH, PageMove.of(motion = true, fromDepth = 1, toDepth = 2, sameTop = false))
    @Test fun going_back_fades_in() = assertEquals(PageMove.BACK, PageMove.of(motion = true, fromDepth = 3, toDepth = 2, sameTop = false))
    @Test fun a_tab_change_cross_fades() = assertEquals(PageMove.TAB, PageMove.of(motion = true, fromDepth = 1, toDepth = 1, sameTop = false))
    @Test fun the_same_page_does_not_move() = assertEquals(PageMove.NONE, PageMove.of(motion = true, fromDepth = 2, toDepth = 2, sameTop = true))
    @Test fun nothing_moves_with_animations_off() = assertEquals(PageMove.NONE, PageMove.of(motion = false, fromDepth = 1, toDepth = 2, sameTop = false))
    @Test fun a_push_rises_in_from_a_touch_right_and_see_through() {
        val s = PageMove.PUSH.start
        org.junit.Assert.assertTrue(s.slide0 > 0f && s.slide0 <= 0.1f)   // a hint of direction, not a whole slide (the overhaul, 10 Dec)
        org.junit.Assert.assertTrue(s.rise0 > 0f)
        org.junit.Assert.assertTrue(s.alpha0 < 1f)
    }
    @Test fun back_comes_the_other_way() {
        val push = PageMove.PUSH.start; val back = PageMove.BACK.start
        org.junit.Assert.assertTrue(back.slide0 < 0f && push.slide0 > 0f)
        org.junit.Assert.assertTrue(back.rise0 < 0f && push.rise0 > 0f)
    }
    @Test fun none_starts_where_it_ends() {
        val s = PageMove.NONE.start
        assertEquals(1f, s.alpha0, 0f); assertEquals(0f, s.slide0, 0f); assertEquals(0f, s.rise0, 0f)
    }
}
