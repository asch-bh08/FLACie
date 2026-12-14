package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Lists inside a page open a bit at a time, as the web (FLACie.Core.ListSteps; owner, 14 Dec: "show more show even more show all"). */
class ListStepsTest {
    @Test fun a_short_list_shows_whole_and_a_longer_one_starts_at_five() {
        assertEquals(0, ListSteps.first(0)); assertEquals(8, ListSteps.first(8)); assertEquals(5, ListSteps.first(9)); assertEquals(5, ListSteps.first(40))
    }
    @Test fun forty_go_more_then_even_more_then_all() {
        assertEquals(10 to "Show more", ListSteps.next(5, 40))
        assertEquals(20 to "Show even more", ListSteps.next(10, 40))
        assertEquals(40 to "Show all 40", ListSteps.next(20, 40))
    }
    @Test fun a_longer_list_gets_more_steps() {
        var steps = 0; var shown = ListSteps.first(400)
        while (shown < 400) { shown = ListSteps.next(shown, 400).first; steps++ }
        assertTrue("$steps steps", steps > 4)
    }
    @Test fun a_step_leaving_two_or_fewer_is_show_all() = assertEquals(12 to "Show all 12", ListSteps.next(5, 12))
    @Test fun nothing_more_once_all_show() = assertNull(ListSteps.label(40, 40))
}
