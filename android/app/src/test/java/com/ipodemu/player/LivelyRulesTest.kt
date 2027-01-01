package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The picked animations on the phone are the web's: the same numbers (owner, 17 Dec, 1w6, 1x9, 1y4, 2a1, 2a6). */
class LivelyRulesTest {
    private val r = LivelyRules
    @Test fun a_small_button_gives_more_than_a_wide_one_but_never_much() {
        assertEquals(.12f, r.amount(4f, 44f), .001f); assertEquals(8f / 300, r.amount(4f, 300f), .001f); assertEquals(.12f, r.amount(4f, 0f), .001f)
    }
    @Test fun a_row_tips_up_as_it_comes_in_and_then_lies_still() {
        val out = r.rowTip(0f); assertEquals(-52f, out.tip, .01f); assertEquals(0f, out.alpha, .01f)
        assertEquals(LivelyRules.Pose(), r.rowTip(1.3f)); assertEquals(LivelyRules.Pose(), r.rowTip(9f))
    }
    @Test fun the_cover_shrinks_away_only_once_the_page_has_moved() {
        assertEquals(1f, r.coverTuck(0f).scale, 0f); assertEquals(1f, r.coverTuck(40f).scale, 0f); assertEquals(.34f, r.coverTuck(380f).scale, .001f); assertEquals(.34f, r.coverTuck(5000f).scale, .001f)
    }
    // 2f0 (owner, 18 Dec: "…"), as the web: a row at rest is all full-size covers; a cover shrinks only as it leaves at the front
    @Test fun the_front_cover_is_the_big_one_and_hands_its_size_on() {
        assertEquals(1f, r.front(.08f), .001f); assertEquals(1f, r.front(1.2f), .001f); assertEquals(1f, r.front(3f), .001f)
        assertEquals(.92f, r.front(-.42f), .001f); assertEquals(.84f, r.front(-1.5f), .001f)
    }
    @Test fun the_dial_opens_from_a_dot_and_ends_upright() {
        assertEquals(.06f, r.dialOpen(0f).scale, .001f); assertEquals(LivelyRules.Pose(), r.dialOpen(1f))
    }
    @Test fun the_waiting_dial_goes_faster_and_faster_once_round() {
        assertEquals(0f, r.waitTurn(0), 0f); val a = r.waitTurn(300); val b = r.waitTurn(600) - a; val c = r.waitTurn(900) - r.waitTurn(600)
        assertTrue(a < b && b < c); assertEquals(360f, r.waitTurn(1149), 2f)
    }
    @Test fun tabs_slide_the_way_they_are_laid_out() { assertEquals(1, r.tabWay(0, 2)); assertEquals(-1, r.tabWay(3, 1)); assertEquals(0, r.tabWay(1, 1)); assertEquals(0, r.tabWay(-1, 1)) }
    @Test fun sparks_fly_outwards() { for (i in 0 until 9) { val a = r.spark(i, 0f, 20f, 20f); val b = r.spark(i, 1f, 20f, 20f); assertTrue(b.first * b.first + b.second * b.second > a.first * a.first + a.second * a.second) } }
    @Test fun a_cover_leans_to_the_finger() { val (x, y) = r.lean(1f, .5f, false); assertEquals(0f, x, .001f); assertEquals(7f, y, .001f); assertEquals(0f, r.lean(.5f, .5f, true).second, 0f) }
    @Test fun knocked_out_results_go_both_ways_and_fade() { assertTrue(r.knock(0, 1f, 400f).scale > 0); assertTrue(r.knock(1, 1f, 400f).scale < 0); assertEquals(0f, r.knock(0, 1f, 400f).alpha, 0f) }
    @Test fun the_chip_let_go_a_third_of_the_way_down_is_the_bar() {
        assertTrue(r.chipLands(r.chipDrag(400f, 1000f), 0f)); assertFalse(r.chipLands(r.chipDrag(200f, 1000f), 0f)); assertTrue("flung", r.chipLands(.1f, 2000f)); assertEquals(0f, r.chipDrag(-50f, 1000f), 0f)
    }

    @Test fun dragged_held_still_and_let_go_is_no_throw() {
        val moves = (0..8).map { it * 16L to it * 40f }
        assertEquals(2500f, LivelyRules.throwSpeed(moves, 130), 1f)
        assertEquals(0f, LivelyRules.throwSpeed(moves, 400), 0f); assertEquals(0f, LivelyRules.throwSpeed(emptyList(), 0), 0f)
    }

    // 24 Dec (3f7): pulled again while it springs home, the chip goes on from where it is
    @Test fun a_chip_caught_on_its_way_home_goes_on_from_there() {
        val by = androidx.compose.ui.geometry.Offset(-40f, 300f)
        assertEquals(by, LivelyRules.caught(by, 0f)); assertEquals(120f, LivelyRules.caught(by, .6f).y, .01f); assertEquals(0f, LivelyRules.caught(by, 1f).getDistance(), .01f)
        val r = androidx.compose.ui.geometry.Rect(200f, 40f, 350f, 80f)
        ChipPull.start(r); ChipPull.by = by; ChipPull.let(false) {}; ChipPull.back = .6f; val n = ChipPull.pull
        ChipPull.start(r); assertEquals(120f, ChipPull.by.y, .01f); assertEquals(null, ChipPull.lands); assertEquals(n + 1, ChipPull.pull)
        ChipPull.end(); ChipPull.start(r); assertEquals(0f, ChipPull.by.y, 0f); ChipPull.end()
    }

    // 1 Jan (5b7): built under the loading rows after a start, the dial opened there where nobody saw it
    @Test fun the_dial_waits_with_its_opening_until_it_is_in_sight() {
        assertFalse("under the loading rows", LivelyRules.inSight(2900f, 3900f, 2600f)); assertTrue("come up", LivelyRules.inSight(500f, 1500f, 2600f))
        assertFalse("scrolled past", LivelyRules.inSight(-1200f, -200f, 2600f)); assertTrue("the foot not known yet", LivelyRules.inSight(500f, 1500f, 0f))
    }
}
