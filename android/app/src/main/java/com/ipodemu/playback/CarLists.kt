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

    fun close() { answers.shutdown(); slow.shutdown() }

    companion object {
        const val KEEP_MS = 20_000L
        private const val MAX = 24
        fun keeps(id: String) = id == BrowseTree.ALBUMS || id == BrowseTree.ARTISTS || id == BrowseTree.PLAYLISTS || id == BrowseTree.FAVORITES || id == BrowseTree.RECENT ||
            id.startsWith("pl:") || id.startsWith("al:") || id.startsWith("ar:")
        /** All that the car draws of a list. */
        fun sign(nodes: List<BrowseNode>): Int = nodes.fold(nodes.size) { h, n -> 31 * h + arrayOf(n.id, n.title, n.subtitle, n.artKey, n.offline, n.group).contentHashCode() }
        private fun pool(name: String, n: Int, priority: Int) = Executors.newFixedThreadPool(n) { r -> Thread(r, name).also { it.isDaemon = true; it.priority = priority } }
    }
}
