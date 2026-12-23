package com.ipodemu.playback

import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger

/**
 * What the car has been told, and who tells it (3r9: the car was "sometimes really laggy"). One thread used to do everything for it: a tap on a list waited behind a radio
 * being started over the network, or behind all sixty lists it had opened being read again because one song got a heart. Now a tap has threads of its own, slow work has
 * another, a long list is made once for all its pages, and the car is only told to look again at a list that really is different.
 */
class CarLists(private val now: () -> Long = System::currentTimeMillis) {
    /** Answers to what the driver taps. */
    val answers = pool("car-answers", 3, Thread.NORM_PRIORITY)
    /** Everything nobody is waiting for: reading the opened lists again, starting a radio. */
    val slow = pool("car-slow", 1, Thread.MIN_PRIORITY + 1)
    /** Taps that must wait for the library to load first (a car that started FLACie): each on a thread of its own, or the car's first four lists held up the rest. */
    val waiting: java.util.concurrent.ExecutorService = Executors.newCachedThreadPool { r -> Thread(r, "car-waiting").also { it.isDaemon = true } }
    /** A radio the driver asked for: it stood in line behind up to sixty lists being read again. */
    val radio = pool("car-radio", 1, Thread.NORM_PRIORITY)

    private class Made(val at: Long, val nodes: List<BrowseNode>)
    private val made = ConcurrentHashMap<String, Made>()
    private val given = ConcurrentHashMap<String, Int>()
    private val round = AtomicInteger()

    /** The whole of a list, made once and kept [KEEP_MS] for its next pages. Home, quick picks and the radio change by themselves and are always made afresh. */
    fun all(id: String, make: () -> List<BrowseNode>): List<BrowseNode> {
        if (!keeps(id)) return make()
        made[id]?.let { if (now() - it.at in 0..KEEP_MS) return it.nodes }
        val r = round.get(); val nodes = make()
        // (a list that changed while this one was being made is not kept)
        if (r == round.get()) { if (made.size >= MAX) made.clear(); made[id] = Made(now(), nodes) }
        return nodes
    }

    /** The car was given this list. */
    fun gave(id: String, nodes: List<BrowseNode>) { given[id] = sign(nodes) }

    /** Whether the car has something else than [nodes] for [id]; it counts as told from now on. A list it was never given is new to it. */
    fun differs(id: String, nodes: List<BrowseNode>): Boolean { val s = sign(nodes); return given.put(id, s) != s }

    /** The library or the account's lists changed: nothing kept is trusted any more. */
    fun changed() { round.incrementAndGet(); made.clear() }

    private var changesSince = 0L
    /** How long to wait before the car is told of a change: a second after the last one, but never more than [TELL_AT_MOST_MS] after the first. A library sync
     *  changes the lists every moment for minutes, and the car heard nothing until it was over. */
    @Synchronized fun tellIn(): Long { val t = now(); if (changesSince == 0L) changesSince = t; return (changesSince + TELL_AT_MOST_MS - t).coerceIn(0L, 1000L) }
    @Synchronized fun telling() { changesSince = 0L }

    fun close() { answers.shutdown(); slow.shutdown(); waiting.shutdown(); radio.shutdown() }

    companion object {
        const val KEEP_MS = 20_000L
        const val TELL_AT_MOST_MS = 5_000L
        private const val MAX = 24
        fun keeps(id: String) = id == BrowseTree.ALBUMS || id == BrowseTree.ARTISTS || id == BrowseTree.PLAYLISTS || id == BrowseTree.FAVORITES || id == BrowseTree.RECENT ||
            id.startsWith("pl:") || id.startsWith("al:") || id.startsWith("ar:") || id.startsWith("az:") || id.startsWith("search:")
        /** All that the car draws of a list. */
        fun sign(nodes: List<BrowseNode>): Int = nodes.fold(nodes.size) { h, n -> 31 * h + arrayOf(n.id, n.title, n.subtitle, n.artKey, n.offline, n.group).contentHashCode() }
        private fun pool(name: String, n: Int, priority: Int) = Executors.newFixedThreadPool(n) { r -> Thread(r, name).also { it.isDaemon = true; it.priority = priority } }
    }
}

/**
 * Reads a list the main thread may be changing at this very moment (a song starting moves the history, a sync refills the favourites): Java then throws halfway,
 * and the car was given an error in place of the list. Read again after a moment, a few times.
 */
internal fun <T> steady(tries: Int = 5, read: () -> T): T {
    var n = 0
    while (true) try { return read() } catch (e: RuntimeException) {
        if ((e !is ConcurrentModificationException && e !is IndexOutOfBoundsException && e !is NoSuchElementException) || ++n >= tries) throw e
        Thread.sleep(10L * n)
    }
}

/** What was tapped in the car, the newest one: an earlier pick still loading is dropped (it used to be the other way round when the first one loaded in the end). */
class CarPicks {
    private val last = AtomicInteger()
    fun begin(): Int = last.incrementAndGet()
    fun newest(pick: Int) = last.get() == pick
}

/**
 * Lists from the web for the car, which must never wait for the web long: a list had before is given at once and fetched again behind it, a new one is waited for
 * [waitMs], and when it comes later than that [late] says which, so the car can be told to look again. Nothing is asked with no signal.
 */
class WebLists<T>(private val waitMs: Long, private val freshMs: Long, private val online: () -> Boolean, private val now: () -> Long = System::currentTimeMillis, private val late: (String) -> Unit = {}) {
    private class Kept<T>(val at: Long, val list: List<T>)
    private val kept = ConcurrentHashMap<String, Kept<T>>()
    private val flying = ConcurrentHashMap<String, java.util.concurrent.CompletableFuture<List<T>>>()

    /** Asks for the list if it is not here or old, without waiting; null when there is nothing to wait for. */
    fun start(key: String, fetch: () -> List<T>): java.util.concurrent.CompletableFuture<List<T>>? {
        val k = kept[key]
        if ((k != null && now() - k.at < freshMs) || !online()) return null
        return flying.computeIfAbsent(key) { java.util.concurrent.CompletableFuture.supplyAsync({
            try {
                val got = try { fetch() } catch (_: Exception) { emptyList() }
                if (got.isNotEmpty()) { if (kept.size > 200) kept.clear(); kept[key] = Kept(now(), got) }
                got
            } finally { flying.remove(key) }
        }, threads) }
    }

    fun get(key: String, fetch: () -> List<T>): List<T> {
        val had = kept[key]?.list
        val f = start(key, fetch) ?: return had ?: emptyList()
        if (had == null) try { return f.get(waitMs, java.util.concurrent.TimeUnit.MILLISECONDS) } catch (_: Exception) { }
        f.thenAccept { if (it.isNotEmpty() && it != had) late(key) }
        return had ?: emptyList()
    }

    private companion object { val threads: java.util.concurrent.ExecutorService = Executors.newCachedThreadPool { r -> Thread(r, "car-web").also { it.isDaemon = true } } }
}
