package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Owner, 20 Dec, 3h2: after pause and play a Jam could drift apart. A second after the group unpauses this phone checks where it is against where the
 *  group is, and seeks back into line when it is off by more than a little (the web's JamDrift, the same numbers). */
class JamDriftTest {
    @Test fun in_line_is_left_alone() = assertNull(JamDrift.fix(61_000, 60_900, 150))
    @Test fun behind_seeks_to_the_group() = assertEquals(61_000L, JamDrift.fix(61_000, 60_500, 150))
    @Test fun ahead_seeks_back() = assertEquals(61_000L, JamDrift.fix(61_000, 61_500, 150))
    @Test fun the_group_moves_on_from_the_unpause() = assertEquals(61_200L, JamDrift.expected(60_000, 1_000, 2_200))
    @Test fun before_the_unpause_it_has_not_moved() = assertEquals(60_000L, JamDrift.expected(60_000, 5_000, 4_000))

    /** A phone that plays along: a seek takes [seekMs] to sound, and it can be held up. Runs the rule for [forMs] and says how far off it is at the end, and its seeks. */
    private class Phone(val seekMs: Long, var at: Long) {
        var seeks = 0; var now = 0L; var stallUntil = 0L; val line = JamLine(10_000, 0)
        fun pass(ms: Long) { val from = maxOf(now, minOf(stallUntil, now + ms)); now += ms; at += now - from }
        fun run(forMs: Long) { val end = now + forMs; while (now < end) { pass(line.waitMs()); line.look(now, if (now < stallUntil) null else at, 300_000)?.let { seeks++; at = it; stallUntil = now + seekMs } } }
        val off get() = 10_000 + now - at
    }

    @Test fun a_start_that_landed_late_is_put_right() { val p = Phone(100, 9_200); p.run(10_000); assertTrue("off ${p.off}", kotlin.math.abs(p.off) <= 150) }
    @Test fun a_stall_in_the_middle_of_the_song_is_put_right() {
        val p = Phone(100, 10_000); p.run(60_000); assertEquals(0, p.seeks)
        p.stallUntil = p.now + 2_000; p.run(40_000)
        assertTrue("off ${p.off}", kotlin.math.abs(p.off) <= 150); assertTrue("${p.seeks} seeks", p.seeks in 1..2)
    }
    @Test fun a_slow_seek_teaches_the_next_one_to_aim_ahead() { val p = Phone(700, 8_000); p.run(20_000); assertTrue("off ${p.off}", kotlin.math.abs(p.off) <= 150); assertEquals(2, p.seeks) }
    @Test fun a_phone_that_is_ahead_waits_for_the_group() {
        val line = JamLine(10_000, 0)
        assertEquals(1_487L, line.hold(5_000, 16_487)); assertEquals(1_200L, line.waitMs())   // and is looked at again soon
        assertNull(line.hold(5_000, 15_100)); assertNull(line.hold(5_000, 13_000)); assertNull(line.hold(5_000, 40_000))   // in line, behind, somewhere else: not a wait
    }
    /** The first seek loads slowly and the next one at once: aimed ahead, it lands ahead; the wait puts it right without another seek. */
    @Test fun a_slow_seek_then_a_quick_one_ends_in_line() {
        val line = JamLine(0, 0); var now = 1_200L; var at = 0L
        at = line.look(now, at, 300_000)!!; now += 1_200                    // it loaded for the whole 1.2 s: still where it was put
        at = line.look(now, at, 300_000)!!; now += 1_200; at += 1_200       // this one plays at once, 1.2 s ahead
        val wait = line.hold(now, at)!!; now += wait
        assertEquals(now, at)
    }
    @Test fun a_phone_that_will_not_line_up_is_left_alone() { val line = JamLine(0, 0); assertEquals(3, (1..20).count { line.look(it * 15_000L, 0, 0) != null }) }
    @Test fun a_stall_right_after_a_seek_is_not_taken_for_the_seeks_miss() {
        val line = JamLine(0, 0)
        assertEquals(1_200L, line.look(1_200, 900, 300_000))     // a little behind: a seek
        assertEquals(2_400L, line.look(2_400, 800, 300_000))     // it stalled: not aimed 1.6 s further
    }
    @Test fun a_phone_left_alone_is_still_put_right_after_a_stall() {
        val line = JamLine(0, 0)
        for (i in 1..3) line.look(i * 1_200L, i * 1_200L - 300, 300_000)
        assertNull(line.look(10_000, 9_700, 300_000))
        assertTrue(line.look(20_000, 18_000, 300_000) != null)
    }
    @Test fun no_seek_as_the_song_ends() = assertNull(JamLine(0, 0).look(99_000, 90_000, 100_000))

    @Test fun a_look_that_works_takes_away_only_its_own_failure() {
        org.junit.Assert.assertNull(JamStatus.afterList("Jam failed: offline", "Jam failed: offline"))
        org.junit.Assert.assertEquals("That Jam is over.", JamStatus.afterList("That Jam is over.", "Jam failed: offline"))
        org.junit.Assert.assertEquals("That Jam is over.", JamStatus.afterList("That Jam is over.", null))
        org.junit.Assert.assertNull(JamStatus.afterList(null, null))
    }
}
