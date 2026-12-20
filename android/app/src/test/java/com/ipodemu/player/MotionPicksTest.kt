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
    // owner, 16 Dec, pick B: unrolled from the button's side with a clean edge, not grown from a dot (the web's m-unfold)
    @Test fun a_menu_unrolls_down_from_a_button_above_it() {
        assertEquals(Edges(0f, 0f, 300f, 0f), Unfold.window(0f, up = false, 300f, 400f))
        assertEquals(Edges(0f, 0f, 300f, 100f), Unfold.window(.25f, up = false, 300f, 400f))
    }
    @Test fun a_sheet_at_the_foot_unrolls_upwards() {
        assertEquals(Edges(0f, 400f, 300f, 400f), Unfold.window(0f, up = true, 300f, 400f))
        assertEquals(Edges(0f, 300f, 300f, 400f), Unfold.window(.25f, up = true, 300f, 400f))
    }
    @Test fun which_way_a_menu_unrolls() {
        assertTrue("at the foot of the screen, wherever the button is", Unfold.up(tapY = 100f, top = 1600f, h = 800f, screenH = 2400f, foot = 60f))
        assertTrue("the button is under it", Unfold.up(tapY = 900f, top = 200f, h = 600f, screenH = 2400f, foot = 60f))
        assertTrue("the button is over it", !Unfold.up(tapY = 150f, top = 200f, h = 600f, screenH = 2400f, foot = 60f))
        assertTrue("no button: from the top", !Unfold.up(tapY = null, top = 200f, h = 600f, screenH = 2400f, foot = 60f))
    }
    @Test fun only_a_fresh_tap_counts() {
        assertTrue(Unfold.fresh(tapAt = 1000L, now = 1300L))
        assertTrue(!Unfold.fresh(tapAt = 1000L, now = 1000L + Unfold.FRESH_MS + 1))
        assertTrue(!Unfold.fresh(tapAt = 0L, now = 300L))      // never tapped (a D-pad or a keyboard)
    }
    // a long menu must not open half empty (owner, 15 Dec)
    @Test fun every_row_of_a_long_menu_is_in_by_400_ms() {
        val c = Cascade.MENU
        assertEquals(30, c.delay(0)); assertEquals(52, c.delay(1)); assertEquals(10f, c.riseDp, 0f); assertEquals(0f, c.slideDp, 0f)
        assertTrue(c.delay(40) + Unfold.ROW_MS <= 400)
    }

    // ---- Now Playing pulled down into the bar (owner, 16 Dec, 1u3: "…") ----
    @Test fun the_pull_follows_the_finger_little_by_little() {
        assertEquals(0f, NpPull.at(-50f, 2000f), 0f)
        assertEquals(0.1f, NpPull.at(140f, 2000f), 1e-4f)
        assertEquals(1f, NpPull.at(1900f, 2000f), 0f)
    }
    @Test fun a_third_of_the_way_lets_it_go_on_into_the_bar() {
        assertTrue(!NpPull.goes(.3f, 0f)); assertTrue(NpPull.goes(.35f, 0f))
        assertTrue("a flick goes too", NpPull.goes(.06f, 2000f)); assertTrue("not a flick back up", !NpPull.goes(.3f, -2000f))
        assertTrue("nor a brush", !NpPull.goes(.01f, 2000f))
    }
    @Test fun letting_go_ends_with_a_small_bounce() {
        assertEquals(0f, NpPull.bounce(0f), 1e-4f); assertEquals(1f, NpPull.bounce(1f), 1e-4f)
        val top = (0..100).maxOf { NpPull.bounce(it / 100f) }
        assertTrue("a small one: $top", top > 1.02f && top < 1.15f)
    }
    @Test fun its_words_are_gone_before_it_is_the_bar_and_it_fades_only_at_the_end() {
        assertEquals(0f, NpPull.cover(0f), 0f); assertEquals(1f, NpPull.cover(.75f), 0f)
        assertEquals(1f, NpPull.alpha(.5f), 0f); assertEquals(1f, NpPull.alpha(.85f), 0f); assertEquals(0f, NpPull.alpha(1.05f), 0f)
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

    // ---- 3c8 (owner, 19-20 Dec: "…"): a playlist's collage flies
    // in as an album's cover does, the card's one cover turning into the four as it lands ----
    @Test fun the_collage_is_hidden_as_the_cover_leaves_and_whole_as_it_lands() {
        assertEquals(0f, CoverFly.mosaicAlpha(0f, back = false), 1e-3f)
        assertEquals(0f, CoverFly.mosaicAlpha(.2f, back = false), 1e-3f)
        assertEquals(1f, CoverFly.mosaicAlpha(.9f, back = false), 1e-3f)
        assertEquals(1f, CoverFly.mosaicAlpha(1f, back = false), 1e-3f)
    }
    @Test fun on_the_way_home_the_four_turn_back_into_one() {
        assertEquals(1f, CoverFly.mosaicAlpha(0f, back = true), 1e-3f)
        assertEquals(0f, CoverFly.mosaicAlpha(1f, back = true), 1e-3f)
    }
}
