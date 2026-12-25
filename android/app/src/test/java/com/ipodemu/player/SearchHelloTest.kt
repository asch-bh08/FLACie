package com.ipodemu.player

import com.ipodemu.library.ListeningWeek
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** 4j5 (25 Dec): the phone's greeting is said inside Home's search box for a few seconds, then the week, whole or not at all. */
class SearchHelloTest {
    @Test fun it_is_said_when_the_app_opens_and_not_each_time_home_is_back() {
        assertTrue(HelloTime.due(0, "", 1_000_000, "Good morning"))
        assertFalse(HelloTime.due(1_000_000, "Good morning", 1_060_000, "Good morning"))
        assertTrue(HelloTime.due(1_000_000, "Good morning", 1_000_000 + HelloTime.AGAIN_MS, "Good morning"))
        assertTrue(HelloTime.due(1_000_000, "Good morning", 1_060_000, "Good afternoon"))
    }
    @Test fun the_biggest_letters_that_fit_then_fewer_words_never_cut() {
        val room = { px: Float -> { w: String, s: Float -> w.length * s * .5f <= px } }
        val words = listOf("Good afternoon, Alexandra", "Good afternoon")
        assertEquals("Good afternoon, Alexandra" to 22f, HelloTime.fit(words, HelloTime.HELLO_SIZES, room(300f)))
        assertEquals("Good afternoon, Alexandra" to 16f, HelloTime.fit(words, HelloTime.HELLO_SIZES, room(205f)))
        assertEquals("Good afternoon" to 20f, HelloTime.fit(words, HelloTime.HELLO_SIZES, room(150f)))
        assertNull(HelloTime.fit(words, HelloTime.HELLO_SIZES, room(60f)))
    }
    @Test fun the_week_in_one_short_line() {
        assertEquals(listOf("41 min this week, mostly Radiohead", "41 min this week"), ListeningWeek.short(ListeningWeek.words(41, "Radiohead", 3)))
        assertEquals("2 h this week, mostly Tyler, the Creator", ListeningWeek.short(ListeningWeek.words(120, "Tyler, the Creator", 2))[0])
        assertEquals(listOf("5 min this week"), ListeningWeek.short(ListeningWeek.words(5, "Radiohead", 1)))
        assertEquals(emptyList<String>(), ListeningWeek.short(ListeningWeek.words(0, null, 0)))
        assertEquals(emptyList<String>(), ListeningWeek.short(""))
    }
    @Test fun a_tabs_word_grows_as_far_as_it_stays_whole() {
        val at = { w: Float, size: Float, big: Float -> TabWord.scale((w - 16f) / 5 - 4f, "Settings".length, size, big) }
        assertEquals(1f, at(320f, 11f, 1f), .001f)                      // as it was
        for (w in listOf(320f, 360f, 412f, 480f)) for (big in listOf(1.3f, 1.5f, 2f)) { val size = if (w < 380f) 11f else 12.5f; val k = at(w, size, big)
            assertTrue("$w at $big: $k", k in 1f..big && 8 * size * k * .58f <= (w - 16f) / 5 - 4f + .1f) }
        assertTrue(at(412f, 12.5f, 2f) > 1.2f)                          // it does grow where there is room
    }
}
