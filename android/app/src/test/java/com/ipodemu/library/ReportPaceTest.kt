package com.ipodemu.library

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** 3y8, 23 Dec: "still playing" once a minute in the pocket, and the queue only when it changed. */
class ReportPaceTest {
    @Test fun every_ten_seconds_on_the_screen() { assertTrue(ReportPace.due(10_000, true, false)); assertFalse(ReportPace.due(5_000, true, false)) }
    @Test fun once_a_minute_in_the_pocket() { assertFalse(ReportPace.due(50_000, false, false)); assertTrue(ReportPace.due(60_000, false, false)) }
    @Test fun soon_after_one_with_the_queue() = assertTrue(ReportPace.due(10_000, false, true))
    @Test fun a_lost_one_is_tried_again_soon_once() { assertTrue(ReportPace.due(10_000, false, false, lost = 1)); assertFalse(ReportPace.due(10_000, false, false, lost = 2)) }
    // a call or a weak signal holds the song while Jellyfin counts on: seen at the next look, ten seconds later
    @Test fun a_song_that_stood_still() = assertTrue(ReportPace.jumped(60_000, 60_000, 10_000, false))
    // Jellyfin lets a player go after five silent minutes: three lost messages in a row must not do that
    @Test fun well_within_what_jellyfin_waits() = assertTrue(ReportPace.everyMs(false) * 4 < 5 * 60_000)
    @Test fun a_jump_in_the_song() {
        assertFalse(ReportPace.jumped(70_000, 60_000, 10_000, false)); assertTrue(ReportPace.jumped(120_000, 60_000, 10_000, false))
        assertTrue(ReportPace.jumped(10_000, 60_000, 10_000, false)); assertFalse(ReportPace.jumped(60_000, 60_000, 90_000, true)); assertTrue(ReportPace.jumped(90_000, 60_000, 5_000, true))
    }
}
