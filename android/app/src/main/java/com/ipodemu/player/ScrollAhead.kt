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

    /** The narrowest usual card of a sideways row with its gap, in dp: a song's or an album's on Home. */
    private const val CARD = 130f

    /** How many cards of a sideways row a screen [widthDp] wide shows at once, the cut one too. Pure, unit-tested. */
    fun cards(widthDp: Int): Int = kotlin.math.ceil((widthDp - 12) / CARD).toInt().coerceIn(2, 12)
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

/** Compose's own way of getting the next item ready, but with every card a sideways row shows ([cards]) built before the row comes onto the screen. */
@OptIn(ExperimentalFoundationApi::class)
private class SideStrategy(own: LazyListPrefetchStrategy) : LazyListPrefetchStrategy by own {
    var cards = 2

    override fun NestedPrefetchScope.onNestedPrefetch(firstVisibleItemIndex: Int) {
        for (i in 0 until cards) schedulePrefetch(firstVisibleItemIndex + i)
    }
}

/**
 * The state of a row that scrolls sideways inside a page (3g0, 3g1). Compose gets two cards of such a row ready ahead and builds the rest together, often in the
 * frame the row comes into view; here each card a phone shows is got ready in a gap between frames of its own.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun rememberSideListState(): LazyListState {
    val how = remember { SideStrategy(LazyListPrefetchStrategy()) }
    // (set, not a new strategy: another one would make a new state, and a row would jump back to its start as a phone is turned or unfolded)
    how.cards = ScrollAhead.cards(androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp)
    return rememberLazyListState(prefetchStrategy = how)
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
