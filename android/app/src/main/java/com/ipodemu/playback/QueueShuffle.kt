package com.ipodemu.playback

/**
 * The shuffle toggle as play orders (queue indexes in the queue as it was built). Same rules as FLACie.Core's QueueShuffle on the server: on keeps everything up to
 * the current song and shuffles the rest; off goes back to the original order with the same song playing. "Shuffle all" is separate and stays as it is.
 */
object QueueShuffle {
    /** The order with the first [current]+1 songs in place and the rest shuffled ([current] -1: nothing playing, all shuffled). */
    fun on(count: Int, current: Int, random: kotlin.random.Random = kotlin.random.Random.Default, weight: ((Int) -> Double)? = null): IntArray {
        // leaning on plays and skips (ShuffleLean): the same songs, the rest in a weighted order
        if (weight != null) { val from = (current + 1).coerceIn(0, count); return ((0 until from).toList() + ShuffleLean.order((from until count).toList(), weight, random)).toIntArray() }
        val order = IntArray(count) { it }
        var i = count - 1
        while (i > current + 1) {
            val j = random.nextInt(current + 1, i + 1)
            val x = order[i]; order[i] = order[j]; order[j] = x
            i--
        }
        return order
    }

    /** A new queue started on shuffle at [first]: that song, then every other one shuffled ([first] outside the queue: all shuffled). The player's own
     *  order put [first] anywhere, so the songs before it never played and Autoplay took over early. */
    fun start(count: Int, first: Int, random: kotlin.random.Random = kotlin.random.Random.Default, weight: ((Int) -> Double)? = null): IntArray {
        fun mix(l: List<Int>) = if (weight != null) ShuffleLean.order(l, weight, random) else l.shuffled(random)
        if (first !in 0 until count) return mix((0 until count).toList()).toIntArray()
        val rest = mix((0 until count).filter { it != first })
        return (listOf(first) + rest).toIntArray()
    }

    /** The original order back, and where the song at [pos] of [order] now is (-1 when [pos] is outside it). */
    fun off(order: IntArray, pos: Int): Pair<IntArray, Int> = IntArray(order.size) { it } to (if (pos in order.indices) order[pos] else -1)

    /** The songs played on shuffle (before [pos] of [order]) that stand later in the queue than the one at [pos]: with shuffle off they go before it, so they do not
     *  come again by themselves (30 Dec, 5a1). In queue order. */
    fun playedLater(order: IntArray, pos: Int): List<Int> = if (pos !in order.indices) emptyList() else order.take(pos).filter { it > order[pos] }.sorted()
}
