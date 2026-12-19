package com.ipodemu.player

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * One download per picture (RemoteArt). Info on a DAB station crashed the phone ("FLACie hit an error", found 19 Dec on the emulator): a cover
 * that failed at once finished inside the table's own update, and taking it out of the table there threw "Recursive update".
 */
class OneFlightTest {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Unconfined)

    @Test fun a_job_that_ends_at_once_does_not_crash_and_leaves_the_table() = runBlocking {
        val f = OneFlight<String, String?>(scope)
        repeat(50) { assertNull(f.get("x") { null }) }
        assertEquals(0, f.size)
    }

    @Test fun a_job_that_throws_at_once_does_not_crash_the_table() = runBlocking {
        val f = OneFlight<String, String?>(scope)
        repeat(20) { try { f.get("x") { error("no picture") } } catch (_: IllegalStateException) { } }
        assertEquals(0, f.size)
    }

    @Test fun two_asks_for_one_key_share_one_job() = runBlocking {
        val f = OneFlight<String, Int>(CoroutineScope(SupervisorJob() + Dispatchers.Default))
        var runs = 0
        val gate = kotlinx.coroutines.CompletableDeferred<Unit>()
        val a = async(Dispatchers.Default) { f.get("k") { runs++; gate.await(); 7 } }
        kotlinx.coroutines.delay(100)
        val b = async(Dispatchers.Default) { f.get("k") { runs++; 8 } }
        kotlinx.coroutines.delay(100); gate.complete(Unit)
        assertEquals(7, a.await()); assertEquals(7, b.await()); assertEquals(1, runs)
    }
}
