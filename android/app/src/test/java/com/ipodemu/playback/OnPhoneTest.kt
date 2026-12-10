package com.ipodemu.playback

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OnPhoneTest {
    private val min = 60_000L
    private fun songs(vararg mins: Int) = mins.mapIndexed { i, m -> "https://jf/Audio/$i/stream" to m * min }

    @Test fun ahead_is_counted_in_minutes_of_music_not_songs() {
        // 40 minutes: 4+4+4+4+10+4+4 = 34, the next 10-minute song crosses 40 and is the last one banked
        val ups = songs(4, 4, 4, 4, 10, 4, 4, 10, 4)
        val got = AheadPlan.targets(ups, AheadPlan.BANK_MS) { true }
        assertEquals((0..7).map { "https://jf/Audio/$it/stream" }, got)
    }

    @Test fun nothing_is_banked_with_data_saver_or_while_the_song_loads() {
        assertEquals(AheadPlan.BANK_MS, AheadPlan.budgetMs(dataSaverPinned = false, playerLoading = false))
        assertEquals(0L, AheadPlan.budgetMs(dataSaverPinned = true, playerLoading = false))
        assertEquals(0L, AheadPlan.budgetMs(dataSaverPinned = false, playerLoading = true))
    }

    @Test fun the_next_original_comes_only_on_a_good_line() {
        assertTrue(AheadPlan.originalNext(online = true, dataSaverPinned = false, playerLoading = false))
        assertFalse(AheadPlan.originalNext(online = false, dataSaverPinned = false, playerLoading = false))
        assertFalse(AheadPlan.originalNext(online = true, dataSaverPinned = true, playerLoading = false))
    }

    @Test fun songs_on_the_phone_count_toward_the_minutes_without_being_fetched() {
        val ups = songs(10, 10, 10, 10)
        val got = AheadPlan.targets(ups, AheadPlan.BANK_MS) { !it.contains("/0/") }
        assertEquals("song 0 is on the phone already: 10 min in hand, songs 1-3 make 40", listOf(1, 2, 3).map { "https://jf/Audio/$it/stream" }, got)
    }

    @Test fun never_more_than_the_song_cap() {
        val ups = (0 until 40).map { "https://jf/Audio/$it/stream" to 30_000L }
        assertEquals(AheadPlan.MAX_SONGS, AheadPlan.targets(ups, AheadPlan.BANK_MS) { true }.size)
    }

    @Test fun an_unknown_length_counts_as_four_minutes() {
        val ups = (0 until 20).map { "https://jf/Audio/$it/stream" to 0L }
        assertEquals(10, AheadPlan.targets(ups, AheadPlan.BANK_MS) { true }.size)
    }

    @Test fun whole_songs_stay_on_the_phone_only_starts_and_bits_go() {
        val buffered = listOf("played-whole", "skipped-start", "next")
        val stale = KeepPlan.stale(buffered, wanted = listOf("next")) { it == "played-whole" }
        assertEquals(listOf("skipped-start"), stale)
    }

    @Test fun a_stuck_song_waits_behind_the_next_twice_then_is_skipped() {
        assertEquals(KeepPlan.GiveUp.LATER, KeepPlan.giveUp(timesPutBack = 0))
        assertEquals(KeepPlan.GiveUp.LATER, KeepPlan.giveUp(timesPutBack = 1))
        assertEquals(KeepPlan.GiveUp.SKIP, KeepPlan.giveUp(timesPutBack = 2))
    }

    @Test fun a_ready_song_is_brought_forward_and_the_stuck_one_plays_right_after() {
        // play order 4 0 2 1 3, stuck on 0, song 1 is on the phone
        val got = QueueEdit.bringForward(intArrayOf(4, 0, 2, 1, 3), stuck = 0, ready = 1)
        assertArrayEquals(intArrayOf(4, 1, 0, 2, 3), got)
    }

    @Test fun putting_a_stuck_song_back_puts_it_after_the_next() {
        val got = QueueEdit.putBack(intArrayOf(4, 0, 2, 1, 3), stuck = 0)
        assertArrayEquals(intArrayOf(4, 2, 0, 1, 3), got)
    }

    @Test fun bring_forward_leaves_a_bad_order_alone() {
        val o = intArrayOf(0, 1, 2)
        assertArrayEquals(o, QueueEdit.bringForward(o, stuck = 5, ready = 1))
        assertArrayEquals(o, QueueEdit.putBack(intArrayOf(0, 1, 2), stuck = 2))
    }

    @Test fun songs_put_in_before_the_stuck_one_play_before_it_in_shuffle_order() {
        // queue 0..4, play order 3 1 4 0 2, stuck on 1; two phone songs go in at queue index 1 (they become 1 and 2, the rest move up by two)
        val got = QueueEdit.insertBefore(intArrayOf(3, 1, 4, 0, 2), at = 1, k = 2)
        assertArrayEquals(intArrayOf(5, 1, 2, 3, 6, 0, 4), got)
        assertTrue(QueueEdit.isPermutation(got, 7))
    }

    @Test fun offline_mix_takes_phone_songs_not_already_queued_newest_first() {
        val onPhone = listOf("a", "b", "c", "d", "e")
        val got = OfflineMix.pick(onPhone, queued = setOf("b", "d"), n = 2)
        assertEquals(listOf("a", "c"), got)
    }

    @Test fun offline_mix_is_empty_when_everything_is_queued() = assertTrue(OfflineMix.pick(listOf("a"), setOf("a"), 5).isEmpty())

    @Test fun recent_list_keeps_newest_first_without_repeats_and_is_capped() {
        var r = RecentKept.add(emptyList(), "a")
        r = RecentKept.add(r, "b"); r = RecentKept.add(r, "a")
        assertEquals(listOf("a", "b"), r)
        repeat(RecentKept.MAX + 10) { r = RecentKept.add(r, "s$it") }
        assertEquals(RecentKept.MAX, r.size)
        assertFalse("a" in r)
    }

    private fun mid(original: Boolean = true, signal: SignalState = SignalState.WEAK, good: Long = 0, ahead: Long = 5_000, stalled: Boolean = false,
                    copyWhole: Boolean = true, originalWhole: Boolean = false, automatic: Boolean = true) =
        MidSwap.act(original, !original, signal, good, ahead, stalled, copyWhole, originalWhole, automatic)

    @Test fun a_streaming_original_about_to_run_dry_on_a_bad_line_goes_down_to_the_banked_copy() {
        assertEquals(MidSwap.Act.DOWN, mid())
        assertEquals(MidSwap.Act.DOWN, mid(signal = SignalState.OFFLINE, ahead = 60_000, stalled = true))
        assertEquals("plenty buffered: no need yet", MidSwap.Act.NONE, mid(ahead = 60_000))
        assertEquals("nothing banked to go to", MidSwap.Act.NONE, mid(copyWhole = false))
        assertEquals("the original is whole on the phone", MidSwap.Act.NONE, mid(originalWhole = true))
        assertEquals("a good line", MidSwap.Act.NONE, mid(signal = SignalState.ONLINE))
    }

    @Test fun the_copy_goes_back_up_once_the_line_is_steady_and_the_original_is_whole() {
        assertEquals(MidSwap.Act.UP, mid(original = false, signal = SignalState.ONLINE, good = MidSwap.STEADY_MS, originalWhole = true))
        assertEquals("not steady yet", MidSwap.Act.NONE, mid(original = false, signal = SignalState.ONLINE, good = 3_000, originalWhole = true))
        assertEquals("the original not all here yet", MidSwap.Act.NONE, mid(original = false, signal = SignalState.ONLINE, good = 60_000))
        assertEquals("quality pinned low in Settings", MidSwap.Act.NONE, mid(original = false, signal = SignalState.ONLINE, good = 60_000, originalWhole = true, automatic = false))
    }
}
