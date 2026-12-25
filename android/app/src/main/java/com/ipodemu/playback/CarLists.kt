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

    /** Who answers a list: one that may ask the web (Radio, a search) or must wait for the library gets a thread of its own, so three of them
     *  can't take every thread the other taps are answered on (3r9, 25 Dec). */
    fun lane(id: String, libraryLoaded: Boolean): java.util.concurrent.Executor = if (!libraryLoaded || asksWeb(id)) waiting else answers

    /** What the driver asked to play, in the order it was asked: words still being looked up are dropped when something else is picked meanwhile. */
    val asks = CarPicks()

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

    /** A list of the tree. A letter of the albums, or the rest behind Show more, is cut from the kept list, not from one made again for each. The cut itself
     *  is not kept: with [MAX] of them the whole cache was emptied, the albums with it, and they were sorted again (a library with most letters, 25 Dec). */
    fun tree(id: String, src: BrowseSource): List<BrowseNode> = all(id) { BrowseTree.all(id, src) { tree(it, src) } }

    private val openIds = LinkedHashSet<String>()
    /** The car asked for this list: it is among the newest from now on, also when it was opened before. */
    fun opens(id: String) { synchronized(openIds) { openIds.remove(id); openIds.add(id); if (openIds.size > OPEN_MAX) openIds.remove(openIds.first()) } }
    /** The lists the car asked for last, oldest first. */
    fun opened(): List<String> = synchronized(openIds) { openIds.toList() }

    @Volatile private var toLook: List<String> = emptyList()
    private val looking = java.util.concurrent.atomic.AtomicBoolean()
    /** Looks at [ids] again behind everything else. During a sync the next look is due before the last is over: they stood in line and the phone was still
     *  reading old changes long after; at most one waits now, and it takes the newest ids. */
    fun lookAgain(ids: List<String>, look: (String) -> Unit) {
        toLook = ids
        if (looking.compareAndSet(false, true)) slow.execute { looking.set(false); for (id in toLook) look(id) }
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
        const val OPEN_MAX = 60
        fun asksWeb(id: String) = id == BrowseTree.RADIO || id.startsWith("search:") || (id.startsWith("more:") && ":search:" in id)
        fun keeps(id: String) = id == BrowseTree.ALBUMS || id == BrowseTree.ARTISTS || id == BrowseTree.PLAYLISTS || id == BrowseTree.FAVORITES || id == BrowseTree.RECENT || id == BrowseTree.ADDED ||
            id.startsWith("pl:") || id.startsWith("al:") || id.startsWith("ar:") || id.startsWith("search:")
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
class CarPicks(private val now: () -> Long = { System.nanoTime() / 1_000_000 }) {
    private val last = AtomicInteger()
    fun begin(): Int = last.incrementAndGet()
    fun newest(pick: Int) = last.get() == pick

    // the car sends Play right behind every pick. With the songs still being found, that Play started the queue of last time: the wrong song, until the
    // picked one was there (up to 20 s when the car had just started FLACie). The pick starts by itself, so that one Play is left out (3r9, 25 Dec)
    private var loading = 0; private var since = 0L
    /** The songs of [pick] are being found. On the main thread, as the two below. */
    fun loads(pick: Int) { loading = pick; since = now() }
    /** They are in the player, or there are none. */
    fun ended(pick: Int) { if (loading == pick) loading = 0 }
    /** Whether this Play is the one that came with a pick still loading; true once for each pick, a second press is the driver's own. */
    fun takesPlay(): Boolean { val mine = loading != 0 && newest(loading) && now() - since < PLAY_FOLLOWS_MS; loading = 0; return mine }

    companion object { const val PLAY_FOLLOWS_MS = 2_000L }
}

/**
 * Media3 shows the car nothing new while a pick is unfinished, and it waited for all of them: a slow first tap kept the song of the second one off the
 * screen, up to 25 s (3r9, 25 Dec). A new pick finishes the one before it, [later], when the new one is in Media3's hands (else the old queue shows between).
 */
class CarTurns(private val later: (() -> Unit) -> Unit) {
    private var unfinished: (() -> Unit)? = null
    /** The pick's own [finish], to be called when it is over; it runs once, whoever calls it. */
    fun take(finish: () -> Unit): () -> Unit {
        var over = false
        val mine = { if (!over) { over = true; finish() } }
        val before = unfinished; unfinished = mine
        before?.let(later)
        return mine
    }
}

/**
 * Lists from the web for the car, which must never wait for the web long: a list had before is given at once and fetched again behind it, a new one is waited for
 * [waitMs] from when it was asked (lists asked at the same time are waited for together, not one after the other), and when it comes later than that [late]
 * says which, so the car can be told to look again. Nothing is asked with no signal. After a wait that ran out (the server is away, the line is weak) the next
 * lists are waited for [SHORT_MS] only, for [AWAY_MS] or until one comes: every search and every opening of Radio stood still for the whole wait again (3r9, 25 Dec).
 */
class WebLists<T>(private val waitMs: Long, private val freshMs: Long, private val online: () -> Boolean, private val now: () -> Long = System::currentTimeMillis, private val late: (String) -> Unit = {}) {
    private class Kept<T>(val at: Long, val list: List<T>)
    private val kept = ConcurrentHashMap<String, Kept<T>>()
    private class Flight<T>(val at: Long, val list: java.util.concurrent.CompletableFuture<List<T>>)
    private val flying = ConcurrentHashMap<String, Flight<T>>()
    /** When a wait last ran out; null once a list came. */
    @Volatile private var awaySince: Long? = null

    /** Asks for the list if it is not here or old, without waiting; null when there is nothing to wait for. */
    fun start(key: String, fetch: () -> List<T>): java.util.concurrent.CompletableFuture<List<T>>? {
        val k = kept[key]
        if ((k != null && now() - k.at < freshMs) || !online()) return null
        return flying.computeIfAbsent(key) { Flight(now(), java.util.concurrent.CompletableFuture.supplyAsync({
            try {
                val got = try { fetch() } catch (_: Exception) { emptyList() }
                if (got.isNotEmpty()) { awaySince = null; if (kept.size > 200) kept.clear(); kept[key] = Kept(now(), got) }
                got
            } finally { flying.remove(key) }
        }, threads)) }.list
    }

    fun get(key: String, fetch: () -> List<T>): List<T> {
        val had = kept[key]?.list
        val f = start(key, fetch) ?: return kept[key]?.list ?: emptyList()
        val most = if (awaySince?.let { now() - it in 0 until AWAY_MS } == true) minOf(SHORT_MS, waitMs) else waitMs
        val left = (most - (now() - (flying[key]?.at ?: now()))).coerceIn(0L, most)
        if (had == null) try { return f.get(left, java.util.concurrent.TimeUnit.MILLISECONDS) } catch (_: java.util.concurrent.TimeoutException) { awaySince = now() } catch (_: Exception) { }
        f.thenAccept { if (it.isNotEmpty() && it != had) late(key) }
        return had ?: emptyList()
    }

    companion object {
        const val SHORT_MS = 300L; const val AWAY_MS = 30_000L
        private val threads: java.util.concurrent.ExecutorService = Executors.newCachedThreadPool { r -> Thread(r, "car-web").also { it.isDaemon = true } }
    }
}
