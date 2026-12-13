package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The motions the owner picked from the mockup (13 Dec): 1B Now Playing grows out of the bar, 2B covers fly between pages, 3B menus unfold
 *  from their button, 4A lists cascade as a page opens. Big and obvious, all off with animations off. */
class MotionPicksTest {
    private val screen = Edges(0f, 0f, 1080f, 2400f)
    private val bar = Edges(0f, 2200f, 1080f, 2340f)

    // ---- the curve: cubic-bezier(.2,1.15,.3,1) overshoots a little, then rests ----
    @Test fun the_open_curve_starts_and_ends_in_place() {
        assertEquals(0f, OpenEase.transform(0f), 1e-3f)
        assertEquals(1f, OpenEase.transform(1f), 1e-3f)
    }
    @Test fun the_open_curve_overshoots_a_little() {
        val peak = (0..100).maxOf { OpenEase.transform(it / 100f) }
        assertTrue("peak $peak", peak > 1.001f && peak < 1.1f)
    }

    // ---- 1B Now Playing grows out of the bar ----
    @Test fun np_starts_as_the_bar() = assertEquals(bar, NpReveal.edges(bar, screen, 0f, 0f))
    @Test fun np_ends_as_the_whole_screen() = assertEquals(screen, NpReveal.edges(bar, screen, 1f, 0f))
    @Test fun np_half_way_is_half_way() {
        val e = NpReveal.edges(bar, screen, 0.5f, 0f)
        assertEquals(1100f, e.top, 0.01f); assertEquals(2370f, e.bottom, 0.01f)
    }
    @Test fun without_a_bar_np_grows_from_a_band_at_the_bottom() {
        val e = NpReveal.edges(null, screen, 0f, 200f)
        assertEquals(2200f, e.top, 0f); assertEquals(2400f, e.bottom, 0f); assertEquals(0f, e.left, 0f); assertEquals(1080f, e.right, 0f)
    }
    @Test fun the_page_behind_sinks_to_092() {
        assertEquals(1f, NpReveal.sinkScale(0f), 0f)
        assertEquals(0.92f, NpReveal.sinkScale(1f), 1e-4f)
        assertEquals(0.92f, NpReveal.sinkScale(1.08f), 1e-4f)   // the overshoot does not sink it further
        assertEquals(1f, NpReveal.sinkScale(-0.05f), 0f)       // nor grow it past its size on the way back
    }
    @Test fun the_scrim_is_55_percent_at_most() {
        assertEquals(0f, NpReveal.scrim(0f), 0f)
        assertEquals(0.55f, NpReveal.scrim(1f), 1e-4f)
        assertEquals(0.55f, NpReveal.scrim(1.1f), 1e-4f)
    }
    @Test fun the_bar_corner_squares_off_as_it_fills_the_screen() {
        assertEquals(30f, NpReveal.corner(0f, 30f), 0f)
        assertEquals(0f, NpReveal.corner(1f, 30f), 0f)
        assertEquals(0f, NpReveal.corner(1.1f, 30f), 0f)
    }
    @Test fun blur_only_on_android_12_and_up() {
        assertTrue(NpReveal.blurs(31)); assertTrue(!NpReveal.blurs(30))
    }

    // ---- 2B the cover flies to the album page ----
    @Test fun the_cover_starts_where_it_was_and_lands_on_the_header() {
        val card = Edges(40f, 600f, 440f, 1000f); val head = Edges(160f, 300f, 920f, 1060f)
        assertEquals(card, card.lerp(head, 0f)); assertEquals(head, card.lerp(head, 1f))
        assertEquals(100f, card.lerp(head, 0.5f).left, 0.01f)
    }
    @Test fun the_album_rows_rise_after_the_flight_70_ms_apart() {
        val c = Cascade.AFTER_FLIGHT
        assertEquals(300, c.delay(0)); assertEquals(370, c.delay(1)); assertEquals(300 + 11 * 70, c.delay(11))
        assertEquals(c.delay(11), c.delay(40))   // only the first 12
        assertEquals(26f, c.riseDp, 0f)
    }
    @Test fun the_flight_takes_650_ms() = assertEquals(650, CoverFly.MS)

    // ---- 3B menus unfold from their button ----
    @Test fun a_menu_grows_from_015() {
        assertEquals(0.15f, Unfold.scale(0f), 1e-4f); assertEquals(1f, Unfold.scale(1f), 1e-4f)
    }
    @Test fun the_pivot_is_the_tapped_button() {
        // a sheet 1000 x 800 at (40, 1600); the button was tapped at (990, 400), above the sheet
        val (x, y) = Unfold.pivot(990f, 400f, 40f, 1600f, 1000f, 800f)
        assertEquals(0.95f, x, 1e-4f); assertEquals(-1.5f, y, 1e-4f)
    }
    @Test fun with_no_tap_it_unfolds_from_its_bottom_middle() {
        val (x, y) = Unfold.pivot(null, null, 40f, 1600f, 1000f, 800f)
        assertEquals(0.5f, x, 0f); assertEquals(1f, y, 0f)
    }
    @Test fun an_empty_sheet_does_not_divide_by_zero() {
        val (x, y) = Unfold.pivot(10f, 10f, 0f, 0f, 0f, 0f)
        assertEquals(0.5f, x, 0f); assertEquals(1f, y, 0f)
    }
    @Test fun only_a_fresh_tap_counts() {
        assertTrue(Unfold.fresh(tapAt = 1000L, now = 1300L))
        assertTrue(!Unfold.fresh(tapAt = 1000L, now = 1000L + Unfold.FRESH_MS + 1))
        assertTrue(!Unfold.fresh(tapAt = 0L, now = 300L))      // never tapped (a D-pad or a keyboard)
    }
    @Test fun menu_items_slide_in_50_ms_apart_from_120_ms() {
        val c = Cascade.MENU
        assertEquals(120, c.delay(0)); assertEquals(170, c.delay(1)); assertEquals(18f, c.slideDp, 0f); assertEquals(0f, c.riseDp, 0f)
    }

    // ---- 4A lists ----
    @Test fun list_rows_rise_14_dp_40_ms_apart() {
        val c = Cascade.LIST
        assertEquals(0, c.delay(0)); assertEquals(40, c.delay(1)); assertEquals(14f, c.riseDp, 0f); assertEquals(12, c.cap)
    }
    @Test fun a_page_come_back_to_does_not_cascade_again() {
        assertNull(Cascade.since(back = true, now = 5000L))
        assertEquals(5000L, Cascade.since(back = false, now = 5000L))
    }

    // ---- reduced motion ----
    @Test fun nothing_waits_with_animations_off() {
        for (c in listOf(Cascade.LIST, Cascade.AFTER_FLIGHT, Cascade.MENU)) for (i in 0..20) assertEquals(0, c.delay(i, motion = false))
    }
}
