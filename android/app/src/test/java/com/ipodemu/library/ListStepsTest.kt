package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Lists inside a page open a bit at a time, as the web (FLACie.Core.ListSteps; owner, 14 Dec: "show more show even more show all"). */
class ListStepsTest {
    @Test fun a_short_list_shows_whole_and_a_longer_one_starts_at_three() {
        assertEquals(0, ListSteps.first(0)); assertEquals(4, ListSteps.first(4)); assertEquals(3, ListSteps.first(5)); assertEquals(3, ListSteps.first(40))
    }
    @Test fun forty_go_more_then_even_more_then_all() {
        assertEquals(6 to "Show more", ListSteps.next(3, 40))
        assertEquals(12 to "Show even more", ListSteps.next(6, 40))
        assertEquals(24 to "Show even more", ListSteps.next(12, 40))
        assertEquals(40 to "Show all 40", ListSteps.next(24, 40))
    }
    @Test fun a_longer_list_gets_more_steps() {
        var steps = 0; var shown = ListSteps.first(400)
        while (shown < 400) { shown = ListSteps.next(shown, 400).first; steps++ }
        assertTrue("$steps steps", steps > 4)
    }
    @Test fun a_step_leaving_two_or_fewer_is_show_all() = assertEquals(12 to "Show all 12", ListSteps.next(6, 12))
    @Test fun nothing_more_once_all_show() = assertNull(ListSteps.label(40, 40))
}
