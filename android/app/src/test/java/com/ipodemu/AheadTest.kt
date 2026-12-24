package com.ipodemu

import java.util.concurrent.CountDownLatch
import java.util.concurrent.atomic.AtomicInteger
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertSame
import org.junit.Assert.fail
import org.junit.Test

/** What the app reads on other threads as it opens (4i2). */
class AheadTest {
    @Test fun `it begins before it is asked for, on another thread, and once`() {
        val begun = CountDownLatch(1); val times = AtomicInteger(); var on: Thread? = null
        val a = Ahead { times.incrementAndGet(); on = Thread.currentThread(); begun.countDown(); "songs" }
        begun.await()
        assertEquals("songs", a.get()); assertEquals("songs", a.get())
        assertEquals(1, times.get()); assertNotEquals(Thread.currentThread(), on)
    }

    @Test fun `with every thread busy the one who asks does it, instead of standing in line`() {
        val hold = CountDownLatch(1); val busy = List(3) { Ahead { hold.await() } }
        try { val a = Ahead { Thread.currentThread() }; assertSame(Thread.currentThread(), a.get()) } finally { hold.countDown() }
        busy.forEach { it.get() }
    }

    @Test fun `a failure comes out as it was thrown`() {
        val a = Ahead<Int> { throw IllegalStateException("no file") }
        try { a.get(); fail("nothing came out") } catch (e: IllegalStateException) { assertEquals("no file", e.message) }
    }
}
