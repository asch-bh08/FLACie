package com.ipodemu.player

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.lazy.LazyListLayoutInfo
import androidx.compose.foundation.lazy.LazyListPrefetchScope
import androidx.compose.foundation.lazy.LazyListPrefetchStrategy
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.layout.LazyLayoutPrefetchState
import androidx.compose.foundation.lazy.layout.NestedPrefetchScope
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember

/**
 * Home built ahead of the finger (owner, 20 Dec, 3g0/3f9: "…"): Home's items are few but heavy (the dial with its songs,
 * a shelf of covers each), and Compose gets only the very next one ready, once a scroll has begun, so a flick met shelves that were not built and
 * waited for them. Here the next few either way are built in the gaps between frames, from the moment Home is still.
 */
object ScrollAhead {
    /** How many items past each edge are kept ready. */
    const val ITEMS = 3

    /** The items to have ready round the visible ones, nearest first, the way the list is moving before the other. Pure, unit-tested. */
    fun wanted(first: Int, last: Int, total: Int, forward: Boolean, ahead: Int = ITEMS): List<Int> {
        if (total <= 0 || last < first) return emptyList()
        val down = (last + 1..last + ahead).filter { it < total }
        val up = (first - 1 downTo first - ahead).filter { it >= 0 }
        return if (forward) down + up else up + down
    }
}

@OptIn(ExperimentalFoundationApi::class)
private class AheadStrategy(private val nested: Int) : LazyListPrefetchStrategy {
    private val ready = HashMap<Int, LazyLayoutPrefetchState.PrefetchHandle>()
    private var forward = true
    private var total = 0

    override fun LazyListPrefetchScope.onScroll(delta: Float, layoutInfo: LazyListLayoutInfo) {
        val now = delta < 0
        if (now != forward) { forward = now; look(layoutInfo) }
    }

    override fun LazyListPrefetchScope.onVisibleItemsUpdated(layoutInfo: LazyListLayoutInfo) = look(layoutInfo)

    override fun NestedPrefetchScope.onNestedPrefetch(firstVisibleItemIndex: Int) {
        for (i in 0 until nested) schedulePrefetch(firstVisibleItemIndex + i)
    }

    private fun LazyListPrefetchScope.look(info: LazyListLayoutInfo) {
        val seen = info.visibleItemsInfo
        if (seen.isEmpty()) { drop(); return }
        // another list of items: what was got ready may be something else by now
        if (info.totalItemsCount != total) { total = info.totalItemsCount; drop() }
        val want = ScrollAhead.wanted(seen.first().index, seen.last().index, total, forward)
        ready.entries.removeAll { (i, h) -> if (i !in want) { h.cancel(); true } else false }
        for (i in want) if (i !in ready) ready[i] = schedulePrefetch(i)
    }

    private fun drop() { ready.values.forEach { it.cancel() }; ready.clear() }
}

/** The state of a list of few, heavy items: the next [ScrollAhead.ITEMS] either way are kept ready. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun rememberAheadListState(): LazyListState {
    val how = remember { AheadStrategy(nested = 2) }
    return rememberLazyListState(prefetchStrategy = how)
}

/** Keeps the list item this is in built while it is off the screen: for one heavy thing people come back to (Home's dial), never for a long list. */
@Composable
fun KeepBuilt() {
    val item = androidx.compose.ui.layout.LocalPinnableContainer.current
    DisposableEffect(item) { val held = item?.pin(); onDispose { held?.release() } }
}
