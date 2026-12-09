package com.ipodemu.library

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/**
 * Search's ask-ahead for stream links (cold tap, 9 Dec: "tapping Download should start playing in a normal loading time"), the same as the web's
 * AheadQueue.cs. Every row on screen gets its link found before the tap, not only the top few; but politely, as each ask is a YouTube or SoundCloud
 * look-up behind a rate limit: at most [limit] at once, the rows that came into view last go first (they are what the eye is on), a row scrolled
 * away is dropped or its ask cancelled, and new results drop what they don't share with the old. A finger going down on a row's Download starts
 * its ask at once, past the limit, because a tap is about to wait on it.
 */
class AheadQueue(private val scope: CoroutineScope, private val limit: Int = 3, private val run: suspend (String) -> Unit) {
    private class Ask(val key: String, val pressed: Boolean) { var job: Job? = null }

    private val lock = Any()
    private val waiting = ArrayList<String>()          // front = next to start
    private val running = HashMap<String, Ask>()
    private val done = HashSet<String>()               // found (or failed) once: not asked again

    val inFlight: Int get() = synchronized(lock) { running.size }

    /** The rows on screen now, top to bottom. New ones go to the front of the line; rows gone from the screen leave it. */
    fun show(visible: List<String>) {
        val seen = visible.toHashSet()
        val drop: List<Ask>
        synchronized(lock) {
            waiting.removeAll { it !in seen }
            drop = running.values.filter { !it.pressed && it.key !in seen }
            drop.forEach { running.remove(it.key) }
            val fresh = visible.distinct().filter { it !in done && it !in running && it !in waiting }
            waiting.addAll(0, fresh)
        }
        drop.forEach { it.job?.cancel() }
        pump()
    }

    /** A finger went down on this row's Download: its ask starts now (the tap's own ask then joins it on FLACie Web). */
    fun now(key: String) {
        val a: Ask
        synchronized(lock) {
            if (key in done || key in running) return
            waiting.remove(key)
            a = Ask(key, pressed = true)
            running[key] = a
        }
        start(a)
    }

    /** New results: asks for songs in both are kept (found, or on their way), the rest cancelled and forgotten. One more letter typed often
     *  brings the same songs back, and asking again would only spend the helper's YouTube allowance. */
    fun retain(keys: Collection<String>) {
        val keep = keys.toHashSet()
        val drop: List<Ask>
        synchronized(lock) {
            drop = running.values.filter { it.key !in keep }
            drop.forEach { running.remove(it.key) }
            waiting.removeAll { it !in keep }
            done.removeAll { it !in keep }
        }
        drop.forEach { it.job?.cancel() }
        pump()
    }

    /** Leaving Search: every ask cancelled and forgotten. */
    fun reset() {
        val drop: List<Ask>
        synchronized(lock) { drop = running.values.toList(); running.clear(); waiting.clear(); done.clear() }
        drop.forEach { it.job?.cancel() }
    }

    private fun pump() {
        while (true) {
            val a: Ask
            synchronized(lock) {
                if (running.size >= limit || waiting.isEmpty()) return
                val k = waiting.removeAt(0)
                a = Ask(k, pressed = false)
                running[k] = a
            }
            start(a)
        }
    }

    private fun start(a: Ask) {
        val j = scope.launch { try { run(a.key) } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) { /* the tap asks again */ } }
        // cancelled before the job was known (a scroll while it started): it is out of running already, so stop it here
        synchronized(lock) { a.job = j; if (running[a.key] !== a && !j.isCompleted) j.cancel() }
        j.invokeOnCompletion { ended(a) }
    }

    private fun ended(a: Ask) {
        synchronized(lock) {
            // cancelled by a scroll or new results: already out of running, and not done (it may come back on screen)
            if (running[a.key] !== a) return
            running.remove(a.key)
            done += a.key
        }
        pump()
    }
}

/** The key a search row's stream ask goes by: artist, title, and the exact upload for a remix (StreamAhead.Key on the web). */
fun aheadKey(artist: String, title: String, url: String = "") = "$artist\n$title\n$url"

/** Marks where a LazyColumn item key carries its ask-ahead key, so the list's visible items tell which rows are on screen. */
const val AHEAD_MARK = '\u0001'
fun aheadItemKey(prefix: String, key: String) = prefix + AHEAD_MARK + key
fun aheadKeyOfItem(itemKey: Any): String? = (itemKey as? String)?.substringAfter(AHEAD_MARK, "")?.ifEmpty { null }
