package com.ipodemu.library

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Search's ask-ahead for stream links (cold tap, 9 Dec), as on the web (AheadQueueTests.cs): the same cases, the same answers. */
class AheadQueueTest {
    /** A resolver the test finishes by hand; the scope runs each ask at once on this thread, so no waiting is needed. */
    private class Fake {
        val started = mutableListOf<String>()
        val cancelled = mutableListOf<String>()
        private val waits = HashMap<String, CompletableDeferred<Unit>>()
        val run: suspend (String) -> Unit = { k ->
            started += k
            val d = CompletableDeferred<Unit>(); waits[k] = d
            try { d.await() } catch (e: CancellationException) { cancelled += k; throw e }
        }
        fun finish(k: String) { waits[k]!!.complete(Unit) }
    }
    private fun queue(f: Fake, limit: Int = 3) = AheadQueue(CoroutineScope(SupervisorJob() + Dispatchers.Unconfined), limit, f.run)

    @Test fun atMostThreeAtATimeAndTheNextStartsWhenOneEnds() {
        val f = Fake(); val q = queue(f)
        q.show(listOf("a", "b", "c", "d", "e"))
        assertEquals(listOf("a", "b", "c"), f.started)
        f.finish("b")
        assertEquals(listOf("a", "b", "c", "d"), f.started)
        assertEquals(3, q.inFlight)
    }

    @Test fun rowsThatJustCameIntoViewGoFirst() {
        val f = Fake(); val q = queue(f)
        q.show(listOf("a", "b", "c", "d", "e"))
        q.show(listOf("a", "b", "c", "d", "e", "f", "g"))
        f.finish("a"); assertEquals("f", f.started.last())
        f.finish("b"); assertEquals("g", f.started.last())
        f.finish("c"); assertEquals("d", f.started.last())
    }

    @Test fun aRowScrolledAwayIsCancelledAndNeverStartedIfWaiting() {
        val f = Fake(); val q = queue(f)
        q.show(listOf("a", "b", "c", "d"))
        q.show(listOf("c", "x"))
        assertTrue("a" in f.cancelled && "b" in f.cancelled)
        assertFalse("c" in f.cancelled)
        assertEquals(listOf("a", "b", "c", "x"), f.started)
    }

    @Test fun aFinishedRowIsNotAskedAgainButACancelledOneIsWhenItComesBack() {
        val f = Fake(); val q = queue(f)
        q.show(listOf("a", "b"))
        f.finish("a")
        q.show(listOf("c"))
        q.show(listOf("a", "b"))
        assertEquals(1, f.started.count { it == "a" })
        assertEquals(2, f.started.count { it == "b" })
    }

    @Test fun fingerDownStartsAtOncePastTheLimit() {
        val f = Fake(); val q = queue(f)
        q.show(listOf("a", "b", "c", "d", "e"))
        q.now("e")
        assertEquals(listOf("a", "b", "c", "e"), f.started)
        q.now("e"); q.now("a")
        assertEquals(4, f.started.size)
    }

    @Test fun aPressedRowIsNotCancelledByAScroll() {
        val f = Fake(); val q = queue(f)
        q.now("z")
        q.show(listOf("a"))
        assertFalse("z" in f.cancelled)
    }

    @Test fun newResultsKeepWhatTheyShareWithTheOldOnes() {
        val f = Fake(); val q = queue(f)
        q.show(listOf("a", "b", "c"))
        f.finish("a")
        q.retain(listOf("a", "b", "x"))
        assertTrue("c" in f.cancelled); assertFalse("b" in f.cancelled)
        q.show(listOf("a", "b", "x"))
        assertEquals(1, f.started.count { it == "a" })
        assertEquals(1, f.started.count { it == "b" })
        assertTrue("x" in f.started)
        q.retain(listOf("x"))
        q.show(listOf("a"))
        assertEquals(2, f.started.count { it == "a" })
    }

    @Test fun aNewSearchCancelsEverythingAndForgets() {
        val f = Fake(); val q = queue(f)
        q.show(listOf("a", "b", "c", "d"))
        f.finish("a")
        q.reset()
        assertTrue("b" in f.cancelled && "d" in f.cancelled)
        assertEquals(0, q.inFlight)
        q.show(listOf("a"))
        assertEquals(2, f.started.count { it == "a" })
    }

    @Test fun aListItemKeyCarriesItsRowsAskKey() {
        val k = aheadKey("Sia", "Chandelier")
        assertEquals(k, aheadKeyOfItem(aheadItemKey("ws3", k)))
        assertEquals(null, aheadKeyOfItem("kinds"))
        assertEquals(null, aheadKeyOfItem(42))
    }

    @Test fun aFailingResolveCountsAsDoneAndFreesItsPlace() {
        val calls = mutableListOf<String>(); val never = CompletableDeferred<Unit>()
        val q = AheadQueue(CoroutineScope(SupervisorJob() + Dispatchers.Unconfined), 1) { k -> calls += k; if (k == "a") throw IllegalStateException() else never.await() }
        q.show(listOf("a", "b"))
        assertEquals(listOf("a", "b"), calls)
        q.show(listOf("a", "b"))
        assertEquals(2, calls.size)
    }
}
