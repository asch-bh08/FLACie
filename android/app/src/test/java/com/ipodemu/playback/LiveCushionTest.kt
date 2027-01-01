package com.ipodemu.playback

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.random.Random

/** 1w7: as near a station's live moment as the line allows, and never at the price of a stop (the server's LiveCushionTests). */
class LiveCushionTest {
    /** Listens over a line held up at [gaps] (ms, length), joining afresh every ten minutes; [rule] null: always the whole cushion, as before. The stops. */
    private fun stops(rule: LiveCushion?, ms: Long, gaps: List<Pair<Long, Long>>): Int {
        var hand = 0.0; var stops = 0; var g = 0; var dry = false; var nextJoin = 0L; var t = 0L
        while (t < ms) {
            while (g < gaps.size && t >= gaps[g].first + gaps[g].second) g++
            val held = g < gaps.size && t >= gaps[g].first
            if (t >= nextJoin && !held) { nextJoin = t + 600_000; hand = rule?.keep ?: LiveCushion.MOST; dry = false; rule?.rest() }
            val here = hand - if (held) (t - gaps[g].first) / 1000.0 else 0.0
            if (here <= 0) { if (!dry) { stops++; dry = true; rule?.heldUp() }; hand += 0.5 } else dry = false
            if (!held) rule?.came(t)
            t += 500
        }
        return stops
    }
    private fun gaps(seed: Int, ms: Long): List<Pair<Long, Long>> {
        val dice = Random(seed); val list = ArrayList<Pair<Long, Long>>(); var t = dice.nextLong(20_000, 150_000)
        while (t < ms) { list.add(t / 500 * 500 to dice.nextLong(3_000, 8_000)); t += dice.nextLong(20_000, 150_000) }
        return list
    }

    @Test fun a_weak_line_never_stops_more_often_than_before() {
        for (seed in 0 until 100) { val g = gaps(seed, 14_400_000); assertEquals("seed $seed", stops(null, 14_400_000, g), stops(LiveCushion(), 14_400_000, g)) }
    }

    @Test fun a_calm_line_comes_nearer_and_one_that_goes_bad_costs_a_few_stops_at_the_most() {
        var sum = 0
        for (seed in 0 until 100) {
            val c = LiveCushion(); assertEquals(0, stops(c, 3_600_000, emptyList())); assertEquals(LiveCushion.LEAST, c.keep, 0.0)
            val n = stops(c, 14_400_000, gaps(seed, 14_400_000)); sum += n; assertTrue("seed $seed: $n", n <= 3)
        }
        assertTrue("$sum in 100", sum <= 200)
    }

    @Test fun a_hold_up_now_and_then_is_learned_from() {
        assertTrue(stops(LiveCushion(), 48 * 3_600_000L, (1..71).map { it * 2_400_000L + 300_000 to 7_900L }) <= 1)
    }

    @Test fun a_pause_or_a_sleep_is_no_hold_up_and_it_is_remembered() {
        val c = LiveCushion(); var t = 0L
        fun calm(ms: Long) { val to = t + ms; while (t < to) { c.came(t); t += 500 } }
        calm(3_600_000); assertEquals(5.5, c.keep, 0.0)
        t += 30_000; c.rest(); calm(10_000); assertEquals(5.5, c.keep, 0.0)
        t += 600_000; calm(10_000); assertEquals(5.5, c.keep, 0.0)
        t += 6_000; calm(10_000); assertEquals(10.0, c.keep, 0.0)
        calm(3_600_000); assertTrue("${c.keep}", c.keep in 8.0..8.6)
        assertEquals(c.encode(), LiveCushion.decode(c.encode()).encode())
        for (bad in listOf(null, "", "x", "1 6", "5.5", "99 6", "NaN 6", "5.5 99")) assertEquals("$bad", 10.0, LiveCushion.decode(bad).keep, 0.0)
    }

    @Test fun mobile_data_keeps_the_whole_cushion() {
        assertNull(LiveCushion.ask(5.5, metered = true)); assertNull(LiveCushion.ask(10.0, metered = false)); assertEquals(5.5, LiveCushion.ask(5.5, metered = false)!!, 0.0)
    }
}
