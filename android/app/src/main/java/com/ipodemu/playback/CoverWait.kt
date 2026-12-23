package com.ipodemu.playback

import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import java.io.File

/** A cover for another app (the car): the one on the phone, or fetched while it waits, up to [waitMs]. Android Auto asks once and keeps a blank square
 * when told a cover is not there, so a "not yet" must become a short wait instead. Runs on the provider's own thread, never the main one. */
object CoverWait {
    /** Waits (on a background thread) until [ready] says yes, up to [waitMs]; true when it did. The car keeps the first answer it gets for a list, so an
     * answer given while the library is still loading must wait for it instead of being empty. */
    fun until(ready: () -> Boolean, waitMs: Long, stepMs: Long = 200): Boolean {
        val end = System.currentTimeMillis() + waitMs
        while (true) { if (ready()) return true; if (System.currentTimeMillis() >= end) return false; Thread.sleep(stepMs) }
    }

    // Android gives an app about 15 threads for calls from other apps. Each cover not on the phone held one for five seconds, so a page of a hundred with no
    // signal took them all for half a minute, and the car's Play and Next waited in the same line (3r9). Most stay free, and with no signal nothing is waited for.
    const val PLACES = 8
    private val places = java.util.concurrent.Semaphore(PLACES)
    /** Runs [wait] in one of the places; null when all are taken. */
    fun <T> place(wait: () -> T): T? = if (!places.tryAcquire()) null else try { wait() } finally { places.release() }

    fun file(have: () -> File?, fetch: suspend () -> Unit, waitMs: Long, online: Boolean = true): File? {
        have()?.let { return it }
        if (!online) return null
        place { runBlocking { withTimeoutOrNull(waitMs) { try { fetch() } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) { } } } }
        return have()
    }
}
