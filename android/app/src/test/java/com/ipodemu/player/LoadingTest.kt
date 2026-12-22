package com.ipodemu.player

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.concurrent.CountDownLatch

class LoadingTest {
    /** Another chart picked, or the next letter typed, while the first is still being read: the first one says nothing. */
    @Test fun aLoadThatWasReplacedIsNotAFailure() = runBlocking {
        val said = ArrayList<String>(); val started = CompletableDeferred<Unit>(); val answer = CountDownLatch(1)
        val first = launch { loading { started.complete(Unit); answer.await(); "first" }.onSuccess { said += it }.onFailure { said += "failed" } }
        started.await(); first.cancel(); answer.countDown(); first.cancelAndJoin()
        loading { "second" }.onSuccess { said += it }.onFailure { said += "failed" }
        assertEquals(listOf("second"), said)
    }

    @Test fun aRealFailureIsToldOnce() = runBlocking { assertTrue(loading<String> { throw java.io.IOException("no signal") }.exceptionOrNull() is java.io.IOException) }
}
