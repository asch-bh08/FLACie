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
        assertTrue(answered.await(30, TimeUnit.SECONDS)); hold.countDown(); c.close()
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

    @Test fun a_long_sync_does_not_keep_the_car_in_the_dark() {
        var t = 1000L; val c = CarLists { t }
        assertEquals(1000L, c.tellIn()); t += 900; assertEquals(1000L, c.tellIn())
        t += 3600; assertEquals("five seconds after the first change at the latest", 500L, c.tellIn())
        t += 5000; assertEquals(0L, c.tellIn()); c.telling(); assertEquals(1000L, c.tellIn()); c.close()
    }
    @Test fun lists_waiting_for_the_library_leave_the_other_taps_free() {
        val c = CarLists(); val hold = CountDownLatch(1); val answered = CountDownLatch(1)
        repeat(6) { c.waiting.execute { hold.await() } }; c.radio.execute { hold.await() }
        c.answers.execute { answered.countDown() }
        assertTrue(answered.await(30, TimeUnit.SECONDS)); hold.countDown(); c.close()
    }
    @Test fun a_search_is_made_once_for_the_count_and_the_answer() {
        var made = 0; val c = CarLists { 0L }
        repeat(2) { c.all("search:blur") { made++; listOf(row("a")) } }; assertEquals(1, made); c.close()
    }
    @Test fun a_list_that_changes_while_it_is_read_is_read_again() {
        var n = 0
        assertEquals("ok", com.ipodemu.playback.steady { if (++n < 3) throw ConcurrentModificationException() else "ok" }); assertEquals(3, n)
        try { com.ipodemu.playback.steady { throw IllegalStateException("real") }; org.junit.Assert.fail() } catch (e: IllegalStateException) { }
    }
    @Test fun the_newest_tap_wins() {
        val p = com.ipodemu.playback.CarPicks(); val a = p.begin(); assertTrue(p.newest(a)); val b = p.begin()
        assertFalse("the first one, loaded at last, does not play", p.newest(a)); assertTrue(p.newest(b))
    }

    // 25 Dec: three slow stations or searches held every thread a tap is answered on
    @Test fun radio_and_searches_waiting_for_the_web_leave_the_other_taps_free() {
        val c = CarLists(); val hold = CountDownLatch(1); val answered = CountDownLatch(1)
        for (id in listOf(BrowseTree.RADIO, "search:blur", "more:99:search:blur")) repeat(3) { c.lane(id, libraryLoaded = true).execute { hold.await() } }
        repeat(4) { c.lane(BrowseTree.ALBUMS, libraryLoaded = false).execute { hold.await() } }
        c.lane(BrowseTree.ALBUMS, libraryLoaded = true).execute { answered.countDown() }
        assertTrue(answered.await(30, TimeUnit.SECONDS)); hold.countDown(); c.close()
    }
    @Test fun a_list_opened_again_is_among_the_newest() {
        val c = CarLists(); c.opens("pl:first"); repeat(CarLists.OPEN_MAX - 1) { c.opens("al:$it") }
        c.opens("pl:first"); c.opens("al:new")
        assertEquals(CarLists.OPEN_MAX, c.opened().size); assertEquals(listOf("pl:first", "al:new"), c.opened().takeLast(2)); assertFalse("al:0" in c.opened()); c.close()
    }
    @Test fun looks_at_the_lists_do_not_pile_up_during_a_sync() {
        val c = CarLists(); val hold = CountDownLatch(1); val began = CountDownLatch(1); val over = CountDownLatch(1); val seen = java.util.Collections.synchronizedList(ArrayList<String>())
        c.lookAgain(listOf("first")) { began.countDown(); hold.await(); seen += it }
        assertTrue(began.await(30, TimeUnit.SECONDS))
        for (n in 1..5) c.lookAgain(listOf("change $n")) { seen += it }
        c.slow.execute { over.countDown() }; hold.countDown(); assertTrue(over.await(30, TimeUnit.SECONDS))
        assertEquals("one look for the five changes, at the newest lists", listOf("first", "change 5"), seen.toList()); c.close()
    }
    // the car sends Play behind every pick: it started the old queue while the picked songs were still being found
    @Test fun the_play_behind_a_pick_does_not_start_the_old_queue() {
        var t = 0L; val p = com.ipodemu.playback.CarPicks { t }
        assertFalse("nothing picked: Play is Play", p.takesPlay())
        p.loads(p.begin()); assertTrue(p.takesPlay()); assertFalse("the driver presses Play again: that one counts", p.takesPlay())
        val done = p.begin(); p.loads(done); p.ended(done); assertFalse("its songs are in: Play goes on with them", p.takesPlay())
        p.loads(p.begin()); t += com.ipodemu.playback.CarPicks.PLAY_FOLLOWS_MS; assertFalse("long after the pick", p.takesPlay())
        val old = p.begin(); p.loads(old); val new = p.begin(); p.loads(new); p.ended(old); assertTrue("the older pick ending leaves the newer one loading", p.takesPlay())
        p.loads(p.begin()); p.begin(); assertFalse("Continue picked since: its Play starts it", p.takesPlay())
    }
    @Test fun a_new_pick_finishes_the_slow_one_before_it_once() {
        val later = ArrayList<() -> Unit>(); val ends = ArrayList<String>(); val turns = com.ipodemu.playback.CarTurns { later += it }
        val a = turns.take { ends += "a" }; assertTrue(later.isEmpty())
        val b = turns.take { ends += "b" }; assertTrue("not before the new one is handed over", ends.isEmpty())
        later.forEach { it() }; assertEquals(listOf("a"), ends)
        a(); assertEquals("the slow one, loaded at last, ends nothing twice", listOf("a"), ends)
        b(); assertEquals(listOf("a", "b"), ends)
    }

    private fun <T> web(wait: Long = 150, now: () -> Long = { 0L }, online: () -> Boolean = { true }, late: (String) -> Unit = {}) = com.ipodemu.playback.WebLists<T>(wait, 1000, online, now, late)
    @Test fun a_slow_station_list_does_not_hold_the_tab_and_is_told_when_it_comes() {
        val hold = CountDownLatch(1); val told = CountDownLatch(1); val w = web<String>(late = { told.countDown() })
        val t0 = System.currentTimeMillis()
        assertEquals(emptyList<String>(), w.get("popular") { hold.await(); listOf("Radio 1") }); assertTrue(System.currentTimeMillis() - t0 < 20_000)
        hold.countDown(); assertTrue(told.await(30, TimeUnit.SECONDS))
        assertEquals(listOf("Radio 1"), w.get("popular") { error("not asked again") })
    }
    // the server away while the phone has signal: every search and every opening of Radio stood still for the whole wait again
    @Test fun a_server_that_is_away_is_waited_for_once_and_fully_again_when_it_is_back() {
        val hold = CountDownLatch(1); var t = 0L; val told = CountDownLatch(1); val w = web<String>(wait = 5000, now = { t }, late = { told.countDown() })
        fun ms(run: () -> Unit): Long { val a = System.nanoTime(); run(); return (System.nanoTime() - a) / 1_000_000 }
        val first = ms { w.get("popular") { hold.await(); listOf("Radio 1") } }
        val rest = ms { w.get("a") { hold.await(); emptyList() }; w.get("b") { hold.await(); emptyList() } }
        println("car: server away: first list $first ms, the next two $rest ms together"); assertTrue("first $first", first >= 4900); assertTrue("next two $rest ms", rest < 4900)   // (a wait of 1.2 s was too near to what a busy PC stands still for: 2.7 s, 31 Dec)
        hold.countDown(); assertTrue("it came late: the car is told", told.await(30, TimeUnit.SECONDS))
        assertEquals("back: a list that takes a moment is waited for again", listOf("c"), w.get("c") { Thread.sleep(500); listOf("c") })
        // and after a while it is given its whole time again, also when nothing came
        val never = CountDownLatch(1); w.get("d") { never.await(); emptyList() }; t += com.ipodemu.playback.WebLists.AWAY_MS
        assertEquals(listOf("e"), w.get("e") { Thread.sleep(500); listOf("e") }); never.countDown()
    }
    @Test fun lists_asked_for_together_are_waited_for_once() {
        val hold = CountDownLatch(1); val w = web<String>(wait = 600, now = { System.nanoTime() / 1_000_000 }); val keys = listOf("local", "popular", "names", "more")
        for (k in keys) w.start(k) { hold.await(); listOf(k) }
        val t0 = System.nanoTime(); for (k in keys) assertEquals(emptyList<String>(), w.get(k) { error("asked already") })
        val ms = (System.nanoTime() - t0) / 1_000_000; assertTrue("four slow lists took $ms ms, one wait is 600", ms < 1500); hold.countDown()
    }
    @Test fun an_old_list_is_given_at_once_and_fetched_behind_it() {
        var t = 0L; val told = CountDownLatch(1); val w = web<String>(now = { t }, late = { told.countDown() })
        assertEquals(listOf("a"), w.get("k") { listOf("a") }); t = 5000
        val hold = CountDownLatch(1); assertEquals(listOf("a"), w.get("k") { hold.await(); listOf("b") }); hold.countDown()
        assertTrue(told.await(30, TimeUnit.SECONDS)); assertEquals(listOf("b"), w.get("k") { error("fresh") })
    }
    @Test fun with_no_signal_the_web_is_not_asked_and_what_was_there_stays() {
        var t = 0L; var on = true; val w = web<String>(now = { t }, online = { on })
        w.get("k") { listOf("a") }; on = false; t = 5000
        assertEquals(listOf("a"), w.get("k") { error("asked") }); assertEquals(emptyList<String>(), w.get("new") { error("asked") })
    }
}
