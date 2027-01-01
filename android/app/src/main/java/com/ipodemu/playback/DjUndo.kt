package com.ipodemu.playback

/** Everything about the player that is one value: put back only where the DJ's answer changed it and nobody did since (the web's PlayerUndo.Dials). */
data class DjDials(
    val repeat: Int, val volume: Float, val speed: Float, val autoplay: Boolean, val level: Boolean, val privateUntil: Long, val fade: Int,
    val sleep: SleepMode, val sleepEndsAt: Long, val eq: String, val eqBands: String)

/** The queue at one moment: its songs, the [order] they play in (indices), which one plays and where in it. */
data class DjQueueWas<T>(
    val items: List<T>, val order: List<Int>, val index: Int, val atMs: Long, val playing: Boolean, val shuffle: Boolean, val station: Boolean = false,
    val context: String? = null, val contextId: String? = null) {
    val current: T? get() = items.getOrNull(index)
    val inOrder: List<T> get() = if (order.size == items.size) order.map { items[it] } else items
}

/** "Undo that" on the phone (4q8): what counts as something to undo, and what has to happen to the queue. No player in it, so it can be tested. */
object DjUndo {
    /** How many answers back it goes. */
    const val MOST = 5
    /** Looks, questions and what is on another device or page are not things to put back. */
    private val LOOKS = setOf("whatsnext", "open", "device", "jam", "savestation", "offline", "share", "undo")
    fun counts(steps: List<DjAskStep>): Boolean =
        steps.any { it.doThis != DjAskDo.NONE && it.doThis != DjAskDo.SEARCH && it.doThis != DjAskDo.ASK && !(it.doThis == DjAskDo.CONTROL && it.title in LOOKS) }

    enum class Queue {
        /** Not the DJ's doing, changed by hand since, or a station: left alone. */
        LEAVE,
        /** Nothing played before. */
        CLEAR,
        /** The same songs: only the one playing is another. */
        JUMP,
        /** The same song plays: it plays on and the songs round it are put back. */
        AROUND,
        /** Another queue: the old one starts again where it was. */
        START }

    /** What puts [before] back, when the answer left the queue as [after] and it is [now] so. [tuned]: the answer tuned in to a station (which starts a moment later). */
    fun <T> queue(before: DjQueueWas<T>, after: DjQueueWas<T>, now: DjQueueWas<T>, tuned: Boolean = false): Queue {
        if (before.station) return Queue.LEAVE
        if (now.station) return if (!tuned) Queue.LEAVE else if (before.items.isEmpty()) Queue.CLEAR else Queue.START
        val was = before.inOrder; val left = after.inOrder
        if (was == left && before.current == after.current && before.shuffle == after.shuffle) return Queue.LEAVE
        // (songs Autoplay added since do not make it another queue)
        if (now.inOrder.take(left.size) != left) return Queue.LEAVE
        return when {
            before.current == null -> Queue.CLEAR
            now.current == before.current -> Queue.AROUND
            before.items == now.items && was == now.inOrder && before.shuffle == now.shuffle -> Queue.JUMP
            else -> Queue.START
        }
    }

    /** A value the answer changed that nobody changed since. */
    fun <V> mine(were: V, left: V, now: V): Boolean = were != left && left == now
}
