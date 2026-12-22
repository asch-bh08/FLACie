package com.ipodemu

import com.ipodemu.playback.BrowseNode
import com.ipodemu.playback.BrowseTree
import com.ipodemu.playback.CarLists
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** 3r9: the car answers a tap at once, whatever else is going on, and is told only about lists that changed. */
class CarListsTest {
    private fun row(id: String, title: String = id, offline: Boolean = false) = BrowseNode(id, title, null, false, true, null, offline = offline)

    @Test fun a_tap_is_answered_while_slow_work_is_going_on() {
        val c = CarLists(); val hold = CountDownLatch(1); val answered = CountDownLatch(1)
        c.slow.execute { hold.await() }                 // a radio starting over a bad connection
        c.answers.execute { hold.await() }              // and one list that is slow itself
        c.answers.execute { answered.countDown() }
        assertTrue(answered.await(2, TimeUnit.SECONDS)); hold.countDown(); c.close()
    }
    @Test fun a_long_list_is_made_once_for_all_its_pages() {
        var t = 0L; var made = 0; val c = CarLists { t }; val make = { made++; List(250) { row("al:$it") } }
        for (p in 0..2) BrowseTree.page(c.all(BrowseTree.ALBUMS, make), p, 100)
        assertEquals(1, made)
        t = CarLists.KEEP_MS + 1; c.all(BrowseTree.ALBUMS, make); assertEquals("too old", 2, made)
        c.changed(); c.all(BrowseTree.ALBUMS, make); assertEquals("the library changed", 3, made); c.close()
    }
    @Test fun a_list_that_changed_while_it_was_made_is_not_kept() {
        var made = 0; val c = CarLists { 0L }
        c.all(BrowseTree.RECENT) { made++; c.changed(); listOf(row("a")) }; c.all(BrowseTree.RECENT) { made++; listOf(row("b")) }
        assertEquals(2, made); c.close()
    }
    @Test fun home_and_the_radio_are_always_fresh() {
        var made = 0; val c = CarLists { 0L }
        for (id in listOf(BrowseTree.HOME, BrowseTree.QUICK, BrowseTree.RADIO)) repeat(2) { c.all(id) { made++; emptyList() } }
        assertEquals(6, made); c.close()
    }
    @Test fun the_car_is_told_only_what_changed() {
        val c = CarLists(); val a = listOf(row("1"), row("2"))
        c.gave("pl:x", a)
        assertFalse(c.differs("pl:x", listOf(row("1"), row("2"))))
        assertTrue("a song added", c.differs("pl:x", a + row("3"))); assertFalse("told already", c.differs("pl:x", a + row("3")))
        assertTrue("now on the phone", c.differs("pl:x", listOf(row("1"), row("2", offline = true), row("3"))))
        assertTrue("another order", c.differs("pl:x", listOf(row("2", offline = true), row("1"), row("3"))))
        assertTrue("never given: it may have shown No items", c.differs("al:y", emptyList())); c.close()
    }
    @Test fun pages_are_cut_as_before() {
        val all = List(250) { row("$it") }
        assertEquals(100, BrowseTree.page(all, 0, 500).size); assertEquals("200", BrowseTree.page(all, 2, 100).first().id)
        assertEquals(50, BrowseTree.page(all, 2, 100).size); assertEquals(0, BrowseTree.page(all, 9, 100).size)
    }
}
