package com.ipodemu.player

import com.ipodemu.library.DownloadStage
import com.ipodemu.library.offline.KeepStatus
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The motion overhaul (owner, 10 Dec night): one spring, one ease, quick exits; staggers capped; a download button that morphs; all off with
 *  animations off. The web has the same numbers (--m-spring, --m-ease). */
class MotionSpecTest {
    // ---- the stagger ----
    @Test fun the_first_comes_at_once() = assertEquals(0, Moves.staggerDelay(0))
    @Test fun each_comes_after_the_one_before() {
        for (i in 1 until Moves.STAGGER_CAP) assertTrue("row $i", Moves.staggerDelay(i) > Moves.staggerDelay(i - 1))
    }
    // owner, 13 Dec, motion pick 4A: 40 ms apart, only the first 12 (it was 16 within 350 ms)
    @Test fun rows_come_40_ms_apart() {
        for (i in 1 until Moves.STAGGER_CAP) assertEquals("row $i", 40, Moves.staggerDelay(i) - Moves.staggerDelay(i - 1))
    }
    @Test fun only_the_first_12_cascade() = assertEquals(12, Moves.STAGGER_CAP)
    @Test fun the_whole_stagger_has_an_end() {
        for (i in 0..2000) assertTrue("row $i", Moves.staggerDelay(i) <= Moves.STAGGER_TOTAL_MS)
        assertEquals(11 * 40, Moves.STAGGER_TOTAL_MS)
    }
    @Test fun rows_past_the_cap_come_with_the_last_one() {
        val last = Moves.staggerDelay(Moves.STAGGER_CAP - 1)
        assertEquals(last, Moves.staggerDelay(Moves.STAGGER_CAP))
        assertEquals(last, Moves.staggerDelay(2000))
    }
    @Test fun a_negative_index_is_at_once() = assertEquals(0, Moves.staggerDelay(-3))

    // ---- reduced motion ----
    @Test fun no_stagger_with_animations_off() {
        for (i in 0..40) assertEquals(0, Moves.staggerDelay(i, motion = false))
    }
    @Test fun no_duration_with_animations_off() {
        assertEquals(0, Moves.ms(Moves.EASE_MS, motion = false))
        assertEquals(Moves.EASE_MS, Moves.ms(Moves.EASE_MS, motion = true))
    }
    @Test fun the_phone_removing_animations_turns_it_all_off() =
        assertEquals(0, Moves.staggerDelay(5, Tweaks.motionOn(appSwitch = true, systemScale = 0f)))

    // ---- the language matches the web ----
    @Test fun the_spring_overshoots_a_touch() {
        assertTrue(Moves.SPRING_DAMPING < 1f)        // under 1 overshoots
        assertTrue(Moves.SPRING_DAMPING > 0.5f)      // but settles without wobbling
    }
    @Test fun the_everyday_moves_take_the_shared_times() { assertEquals(KitTokens.MOTION_PAGE_MS, Moves.EASE_MS); assertEquals(KitTokens.MOTION_QUICK_MS, Moves.EXIT_MS) }
    @Test fun exits_are_quicker_than_entrances() = assertTrue(Moves.EXIT_MS < Moves.EASE_MS)

    // ---- the morphing download button ----
    @Test fun song_stages_map_to_phases() {
        assertEquals(MorphPhase.IDLE, DownloadMorph.of(null as DownloadStage?))
        assertEquals(MorphPhase.SEARCHING, DownloadMorph.of(DownloadStage.REQUESTED))
        assertEquals(MorphPhase.SEARCHING, DownloadMorph.of(DownloadStage.SEARCHING))
        assertEquals(MorphPhase.PROGRESS, DownloadMorph.of(DownloadStage.DOWNLOADING))
        assertEquals(MorphPhase.PROGRESS, DownloadMorph.of(DownloadStage.IMPORTING))
        assertEquals(MorphPhase.PROGRESS, DownloadMorph.of(DownloadStage.SCANNING))
        assertEquals(MorphPhase.DONE, DownloadMorph.of(DownloadStage.DONE))
        assertEquals(MorphPhase.FAILED, DownloadMorph.of(DownloadStage.FAILED))
    }
    @Test fun save_offline_states_map_to_phases() {
        assertEquals(MorphPhase.IDLE, DownloadMorph.of(KeepStatus.Kind.NONE, 0))
        assertEquals(MorphPhase.SEARCHING, DownloadMorph.of(KeepStatus.Kind.BUSY, 0))
        assertEquals(MorphPhase.PROGRESS, DownloadMorph.of(KeepStatus.Kind.BUSY, 3))
        assertEquals(MorphPhase.DONE, DownloadMorph.of(KeepStatus.Kind.DONE, 12))
        assertEquals(MorphPhase.FAILED, DownloadMorph.of(KeepStatus.Kind.FAILED, 2))
    }
    @Test fun at_rest_the_button_has_no_fill() {
        for (p in listOf(MorphPhase.IDLE, MorphPhase.DONE, MorphPhase.FAILED)) assertEquals(p.name, 0f, DownloadMorph.look(p, 5, 10).fillAlpha, 0f)
    }
    @Test fun progress_fills_by_the_share_done() {
        assertEquals(0.5f, DownloadMorph.look(MorphPhase.PROGRESS, 6, 12).fill, 0.001f)
        assertEquals(1f, DownloadMorph.look(MorphPhase.PROGRESS, 12, 12).fill, 0.001f)
        assertTrue(DownloadMorph.look(MorphPhase.PROGRESS, 6, 12).fillAlpha > 0f)
    }
    @Test fun progress_never_shows_less_than_a_sliver() {
        assertEquals(DownloadMorph.SLIVER, DownloadMorph.look(MorphPhase.PROGRESS, 0, 100).fill, 0.001f)
        assertEquals(DownloadMorph.SLIVER, DownloadMorph.look(MorphPhase.PROGRESS, 1, 0).fill, 0.001f)
        assertEquals(DownloadMorph.SLIVER, DownloadMorph.look(MorphPhase.SEARCHING).fill, 0.001f)
    }
    @Test fun progress_never_overfills() = assertEquals(1f, DownloadMorph.look(MorphPhase.PROGRESS, 14, 12).fill, 0.001f)
    @Test fun it_pops_only_when_work_finishes_in_front_of_you() {
        assertTrue(DownloadMorph.finishes(MorphPhase.PROGRESS, MorphPhase.DONE))
        assertTrue(DownloadMorph.finishes(MorphPhase.SEARCHING, MorphPhase.DONE))
        assertFalse(DownloadMorph.finishes(null, MorphPhase.DONE))             // a page opening on a finished album
        assertFalse(DownloadMorph.finishes(MorphPhase.IDLE, MorphPhase.DONE))
        assertFalse(DownloadMorph.finishes(MorphPhase.DONE, MorphPhase.DONE))
        assertFalse(DownloadMorph.finishes(MorphPhase.PROGRESS, MorphPhase.FAILED))
    }

    // ---- the like burst ----
    @Test fun the_burst_is_evenly_round_starting_at_the_top() {
        val a = LikeBurst.angles(8)
        assertEquals(8, a.size)
        assertEquals(-Math.PI / 2, a[0], 1e-9)
        for (i in 1 until a.size) assertEquals(Math.PI / 4, a[i] - a[i - 1], 1e-9)
    }
    @Test fun the_burst_flies_out_and_leaves_nothing() {
        assertTrue(LikeBurst.radius(1f) > LikeBurst.radius(0f))
        assertEquals(0f, LikeBurst.dot(1f), 0f)
        assertTrue(LikeBurst.dot(0f) > 0f)
        assertTrue(LikeBurst.radius(1f) <= 1f)   // stays within the button round a 24 dp heart
    }
}
