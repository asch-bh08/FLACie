package com.ipodemu.player

import com.ipodemu.library.ListSteps
import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.background
import androidx.compose.ui.draw.alpha
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.layoutId
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.testTag
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.sp
import androidx.compose.ui.unit.dp
import com.ipodemu.App
import com.ipodemu.library.HomeShelf
import com.ipodemu.library.RadioStations
import com.ipodemu.library.Track
import com.ipodemu.library.UserPlaylist
import com.ipodemu.library.matchKey
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** What is picked at the top of Home, and the grid, kept while Home scrolls out of sight and back (as the web keeps them while the page is open). */
private object HomeTopState {
    val picked = mutableStateOf<HomeTop.Tile?>(null)
    val dial = mutableStateOf<HomeTop.Tile?>(null)
    val grid = mutableStateOf<List<HomeTop.Tile>>(emptyList())
    val arts = mutableStateOf<Map<String, String?>>(emptyMap())
    var gridFor = -1
    /** How high the half circle and its buttons are on a wide screen, in px: the column beside them ends level with them (4f0). */
    val leftHigh = androidx.compose.runtime.mutableIntStateOf(0)
    /** The songs that go with the last short pick, and which pick that was. */
    @Volatile var rest: Pair<Any, HomeTop.Rest>? = null
    /** The week's listening in one line, under the greeting. */
    val week = mutableStateOf("")
}

/** A song list worked out once, the first time it is asked for. */
private fun once(f: () -> List<Track>): () -> List<Track> { val l by lazy(f); return { l } }

/**
 * The phone Home's top (owner, 12 Dec, 0t: "…"): the dial with Playlists | Quick picks above it, the picked one in its centre, under it its
 * name between the song list and Shuffle, and its first two songs (4b1); with nothing picked the song playing and what is next. The web's Home.razor (Sel, MidView).
 */
@Composable
internal fun HomeTopDial(picks: List<InfinityItem>, lists: List<InfinityItem>, nav: PlayerNav, snap: PlayerSnap) {
    val app = LocalApp.current
    var picked by HomeTopState.picked
    var dialTile by HomeTopState.dial
    val lib = app.library
    val now = snap.track ?: app.userData.recents.firstOrNull()?.let { k -> lib.byPath()[k] ?: lib.resolve(k, app.userData.meta[k]) }
    // (with nothing playing and nothing picked, the dial's own one: it is in the centre already)
    val bare = picks.isEmpty() && lists.isEmpty()
    val m = HomeTop.middle(picked, now, if (bare) null else dialTile, if (bare) HomeTopState.grid.value.firstOrNull() else null)
    val inPlayer = snap.track != null
    val arts by HomeTopState.arts
    // the centre shows the result: the dial's own pick, else the tile or the song playing
    val centre: InfinityItem? = when (m) {
        is HomeTop.Middle.Picked -> if (m.tile.fromDial) null else InfinityItem(m.tile.key, m.tile.artKey ?: arts[m.tile.key], m.tile.title, m.tile.sub,
            play = { playTile(app, m.tile) }, rows = m.tile.songs, open = {}, first = { m.tile.songs().let { l -> l.getOrNull(HomeTop.startIndex(m.tile, l)) } })
        is HomeTop.Middle.Now -> InfinityItem("now:" + m.track.path, m.track.artKey, m.track.title, m.track.artist,
            play = { if (inPlayer) app.player.toggle() else playFrom(app, m.track) }, rows = { emptyList() }, open = {}, first = { m.track.takeIf { !inPlayer } })
        null -> null
    }
    // a song starting, or Home opened while one plays: it's the one in the middle (owner, 15 Dec: "…"); a swipe or a tap on the dial picks something else until the next song
    LaunchedEffect(snap.track?.path) { if (snap.track != null) picked = null }
    // the words, buttons and songs for what's in the middle
    val wide = androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp >= 600
    val beside = wide && !bare
    val words: @Composable (InfinityItem, Boolean) -> Unit = { cur, spins ->
        when {
            m is HomeTop.Middle.Now -> NowView(m.track, nav, snap, spins, beside)
            m is HomeTop.Middle.Picked && !m.tile.fromDial -> PickedView(m.tile, nav, snap, spins, null, beside) { picked = null }
            // the dial's pick: the one in its centre
            else -> { val t = remember(cur.key) { tileOf(cur, lists) }; PickedView(t, nav, snap, spins, cur.open, beside) { picked = null } }
        }
    }
    // on a wide screen (4e8, 4i5) its name and what to do with it stand under the half circle, as on the web; the column beside it is the greeting and its songs
    val under: @Composable (InfinityItem, Boolean) -> Unit = { cur, spins -> Column {
        when {
            m is HomeTop.Middle.Now -> { NowName(m.track, nav, snap, spins, true); NowActions(m.track, nav, snap) }
            m is HomeTop.Middle.Picked && !m.tile.fromDial -> { PickedName(m.tile, nav, snap, spins, null, true) { picked = null }; PickedActions(m.tile, nav, snap, null) { picked = null } }
            else -> { val t = remember(cur.key) { tileOf(cur, lists) }; PickedName(t, nav, snap, spins, cur.open, true) { picked = null }; PickedActions(t, nav, snap, cur.open) { picked = null } }
        }
    } }
    if (bare) { centre?.let { c -> LoneCover(c, m is HomeTop.Middle.Now && snap.playing, corners = if (PHONE_HELLO) { w, h -> CornerHello(snap.track?.path, w, h) } else null) { words(c, false) } }; return }
    // an unfolded phone or a tablet: the dial and the pick side by side, as the web's Home at that width (owner, 15 Dec: "…")
    if (wide) {
        var held by remember { mutableStateOf<Pair<InfinityItem, Boolean>?>(null) }
        Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp), verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.weight(1f).onSizeChanged { HomeTopState.leftHigh.intValue = it.height }) {
                InfinityPair(picks, lists, onChosen = { art -> app.ui.homePickArt = art },
                    centre = centre, playing = m is HomeTop.Middle.Now && snap.playing, sign = false,
                    onPick = { i -> val t = tileOf(i, lists); dialTile = t; picked = t },
                    below = { cur, spins -> SideEffect { if (held?.first?.key != cur.key || held?.second != spins) held = cur to spins }; under(cur, spins) })
            }
            // its rows know the column is half the screen (2e0: on an unfolded Fold a song name was drawn one letter wide)
            androidx.compose.foundation.layout.BoxWithConstraints(Modifier.weight(1f).padding(top = WIDE_TOP.dp)) {
                val w = maxWidth.value.toInt()
                androidx.compose.runtime.CompositionLocalProvider(LocalRowRoom provides w) {
                    LevelColumn { Hello(snap.track?.path); held?.let { (cur, spins) -> words(cur, spins) } }
                }
            }
        }
        return
    }
    InfinityPair(picks, lists, onChosen = { art -> app.ui.homePickArt = art },
        centre = centre, corners = if (PHONE_HELLO) { w, h -> CornerHello(snap.track?.path, w, h) } else null, playing = m is HomeTop.Middle.Now && snap.playing,
        onPick = { i -> val t = tileOf(i, lists); dialTile = t; picked = t },
        below = { cur, spins -> Column { words(cur, spins) } })
}

private fun tileOf(i: InfinityItem, lists: List<InfinityItem>): HomeTop.Tile {
    val kind = if (lists.any { it.key == i.key }) "Playlist" else if (i.now) "Playing now" else "Quick pick"
    return HomeTop.Tile(i.key, kind, i.title, i.sub, i.artKey, i.rows, play = i.play, shuffle = i.shuffle, fromDial = true)
}

/** One song pressed: its album goes on after it, without that song's own other versions (4j7); an album's own tile plays all of it. */
private fun pressSong(app: App, list: List<Track>, i: Int, title: String, found: Boolean = false) {
    val (after, at) = com.ipodemu.library.AutoplaySpread.pressed(list, i, found)
    app.player.play(after, at, null, title, from = "home")
}
private fun playTile(app: App, tile: HomeTop.Tile) {
    tile.play?.let { it(); return }
    val l = tile.songs(); if (l.isEmpty()) return
    val i = HomeTop.startIndex(tile, l)
    if (tile.start != null) pressSong(app, l, i, tile.title) else app.player.play(l, i, null, tile.title, from = "home")
}
private fun shuffleTile(app: App, tile: HomeTop.Tile) {
    tile.shuffle?.let { it(); return }
    val l = tile.songs(); if (l.isNotEmpty()) app.player.shuffleAll(l)
}
/** A song played last, not in the player any more: its album from it. */
private fun playFrom(app: App, t: Track) {
    val al = albumOf(app, t)
    pressSong(app, al, al.indexOfFirst { it.path == t.path }.coerceAtLeast(0), t.album.ifBlank { t.title })
}
private fun albumOf(app: App, t: Track): List<Track> =
    if (t.album.isBlank()) listOf(t) else app.library.albums().firstOrNull { g -> g.tracks.firstOrNull()?.albumKey == t.albumKey }?.tracks?.takeIf { it.isNotEmpty() } ?: listOf(t)

/** Where a tile's See all goes: the album, playlist, station or artist page. */
private fun openOf(tile: HomeTop.Tile, nav: PlayerNav): (() -> Unit)? {
    val k = tile.key; val rest = k.substringAfter(':')
    return when {
        tile.fromDial -> null
        k.startsWith("album:") -> { { nav.push(Screen.Detail(DetailKind.ALBUM, rest)) } }
        k.startsWith("pl:") -> { { nav.push(Screen.Detail(DetailKind.USER, rest)) } }
        k.startsWith("radio:") -> { { nav.push(Screen.RadioStation(rest)) } }
        k.startsWith("artist:") -> { { nav.push(Screen.Detail(DetailKind.ARTIST, rest)) } }
        else -> null
    }
}

/**
 * The picked one: its name between the song list and Shuffle, then its first two songs as short lines (4b1). The list opens all of its songs, with the way to
 * its own page ([page]) and back to what is playing.
 */
@Composable
private fun PickedView(tile: HomeTop.Tile, nav: PlayerNav, snap: PlayerSnap, spins: Boolean, page: (() -> Unit)?, wide: Boolean = false, backToNow: () -> Unit) {
    val app = LocalApp.current
    val all = remember(tile.key) { try { tile.songs().let { l -> if (tile.start != null) com.ipodemu.library.AutoplaySpread.pressed(l, HomeTop.startIndex(tile, l)).first else l } } catch (_: Exception) { emptyList() } }
    val start = { i: Int -> pressSong(app, all, i, tile.title, found = !tile.key.startsWith("pl:") && !tile.fromDial) }
    if (!wide) PickedName(tile, nav, snap, spins, page, false, backToNow)
    // a song's own card starts at that song: the two lines are the ones a tap on the cover plays
    val from = HomeTop.startIndex(tile, all)
    if (wide) WideSongs(tile.key, all.getOrNull(from), all, all.size, from, { it to all[it] }, nav, snap, none = "No songs in it yet", play = start)
    else ShortSongs(HomeTop.firstTwo(all.size, from).map { it to all[it] }, nav, snap, start)
}

/** The picked one's name with the way to all of its songs beside it; on a wide screen it stands over its buttons under the half circle (4i5). */
@Composable
private fun PickedName(tile: HomeTop.Tile, nav: PlayerNav, snap: PlayerSnap, spins: Boolean, page: (() -> Unit)?, wide: Boolean, backToNow: () -> Unit) {
    val app = LocalApp.current
    val all = remember(tile.key) { try { tile.songs() } catch (_: Exception) { emptyList() } }
    val start = { i: Int -> pressSong(app, all, i, tile.title, found = !tile.key.startsWith("pl:") && !tile.fromDial) }
    val ways = buildList {
        (openOf(tile, nav) ?: page)?.let { add(Triple(Glyph.CHEVRON, "Open its page", it)) }
        if (snap.track != null) add(Triple(Glyph.WAVE, "Back to what's playing", backToNow))
    }
    NameRow(tile.title, listOf(tile.kind, tile.sub), spins, tile.key,
        list = if (all.isEmpty()) null else ({ nav.sheet = SheetSpec(tile.title, tile.sub.ifBlank { null }, emptyList(), icon = Glyph.LIST, body = { SheetWays(ways, nav); SheetSongs(all, nav, tile.key) { i -> nav.sheet = null; start(i) } }) }),
        shuffle = if (all.isEmpty()) null else ({ shuffleTile(app, tile) }), wide = wide)
}
private fun nowKind(snap: PlayerSnap) = if (snap.playing) "Playing now" else if (snap.track != null) "Paused" else "Played last"

/** Nothing picked: the song playing (or played last), and the two that are next; all of them behind the list. */
@Composable
private fun NowView(t: Track, nav: PlayerNav, snap: PlayerSnap, spins: Boolean, wide: Boolean = false) {
    val app = LocalApp.current
    if (!wide) NowName(t, nav, snap, spins, false)
    if (snap.track != null) {
        val up = remember(snap.track?.path, snap.index, snap.shuffle, snap.repeat, snap.count, snap.rev) { app.player.upNext(40) }
        if (wide) WideSongs("now:" + t.path, t, listOf(t) + up.map { it.second }, up.size, 0, { up[it] }, nav, snap) { qi -> app.player.skipTo(qi) }
        else ShortSongs(up.take(2), nav, snap) { qi -> app.player.skipTo(qi) }
    } else {
        val al = remember(t.path) { albumOf(app, t).let { l -> com.ipodemu.library.AutoplaySpread.pressed(l, l.indexOfFirst { it.path == t.path }).first } }
        val start = { i: Int -> pressSong(app, al, i, t.album.ifBlank { t.title }) }
        val from = al.indexOfFirst { it.path == t.path }.coerceAtLeast(0)
        if (wide) WideSongs("last:" + t.path, t, al, al.size, from, { it to al[it] }, nav, snap, play = start)
        else ShortSongs(HomeTop.firstTwo(al.size, from).map { it to al[it] }, nav, snap, start)
    }
}

/** Its name, with what is next (or its album) behind the list beside it. */
@Composable
private fun NowName(t: Track, nav: PlayerNav, snap: PlayerSnap, spins: Boolean, wide: Boolean) {
    val app = LocalApp.current; val live = com.ipodemu.library.LiveRadio.isLive(t); val about = listOf(nowKind(snap), t.artist)
    if (snap.track != null) NameRow(t.title, about, spins, "now:" + t.path,
        list = { nav.sheet = SheetSpec("Up next", t.title, emptyList(), icon = Glyph.LIST, body = { SheetWays(listOf(Triple(Glyph.CHEVRON, "Open the player") { nav.openFromCover("home") }), nav); SheetUpNext(nav) }) },
        shuffle = if (live) null else ({ app.player.pressShuffle() }), shuffleOn = snap.shuffle, wide = wide)
    else {
        val al = remember(t.path) { albumOf(app, t) }
        NameRow(t.title, about, spins, "last:" + t.path,
            list = { nav.sheet = SheetSpec(t.album.ifBlank { t.title }, t.artist.ifBlank { null }, emptyList(), icon = Glyph.LIST, body = { SheetSongs(al, nav, "last:" + t.path) { i -> nav.sheet = null; pressSong(app, al, i, t.album.ifBlank { t.title }) } }) },
            shuffle = { if (al.isNotEmpty()) app.player.shuffleAll(al) }, wide = wide)
    }
}

/** The column beside the half circle starts this far down, and ends this far above the foot of the buttons' box: where their words end. In dp. */
private const val WIDE_TOP = 8
private const val WIDE_FOOT = 10
/** From the line small words stand on to the foot of their box, in dp. */
private const val WORD_FOOT = 4
/** The least a row of it is high, and the most room between two of them, in dp. */
private const val WIDE_ROW = 48
private const val WIDE_GAP = 24
/** A library this big is looked through off the main thread. */
private const val SMALL_LIBRARY = 1500
/** What a child of [LevelColumn] is; the name and anything else without one stands on top. */
private enum class Part { START, OWN, HEAD, MORE, WAIT }

/**
 * The column beside the half circle (4f0, 23 Dec): the name, then as many whole rows as end level with the half circle's buttons. Every row is measured once
 * and the ones that do not fit are not placed ([leftOut]), so nothing is measured twice and the half circle, which gives the height, never waits for this.
 * Pages with a shared cover are laid out twice, where things are going first: the rows chosen then are the ones placed, also when the half circle's height
 * came in between (an opened fold, 23 Dec).
 */
@Composable
private fun LevelColumn(content: @Composable () -> Unit) { val first = remember { arrayOfNulls<HomeTop.Fit>(1) }; androidx.compose.ui.layout.Layout(content) { ms, c ->
    val w = c.copy(minWidth = c.maxWidth, minHeight = 0, maxHeight = androidx.compose.ui.unit.Constraints.Infinity)
    val by = ms.groupBy({ it.layoutId as? Part }, { it })
    val top = by[null].orEmpty().map { it.measure(w) }
    val own = ms.filter { it.layoutId == Part.START || it.layoutId == Part.OWN }; val from = own.indexOfFirst { it.layoutId == Part.START }.coerceAtLeast(0)
    val rows = own.map { it.measure(w) }; val head = by[Part.HEAD]?.firstOrNull()?.measure(w); val more = by[Part.MORE].orEmpty().map { it.measure(w) }
    val start = top.sumOf { it.height } + 4.dp.roundToPx()
    // the last song's words end where the buttons' words do, so what a row has under its words hangs below that line (4i0)
    val hang = (rows + more).firstOrNull()?.let { r -> r[androidx.compose.ui.layout.LastBaseline].takeIf { it != androidx.compose.ui.layout.AlignmentLine.Unspecified }?.let { (r.height - it - WORD_FOOT.dp.roundToPx()).coerceIn(0, WIDE_GAP.dp.roundToPx()) } } ?: 0
    // (while the songs that go with it are looked for, its own rows keep together: they would jump when those come)
    val now = HomeTop.fit(rows.map { it.height }, from, head?.height ?: 0, more.map { it.height }, HomeTopState.leftHigh.intValue - (WIDE_TOP + WIDE_FOOT).dp.roundToPx() - start + hang,
        if (by.containsKey(Part.WAIT)) 0 else WIDE_GAP.dp.roundToPx())
    val fit = if (isLookingAhead) now.also { first[0] = it } else first[0]?.takeIf { it.first + it.own <= rows.size && it.more <= more.size } ?: now
    val shown = rows.subList(fit.first, fit.first + fit.own) + (if (fit.more > 0) listOfNotNull(head) + more.take(fit.more) else emptyList())
    val left = leftOut(rows + listOfNotNull(head) + more, shown)
    layout(c.maxWidth, start + shown.sumOf { it.height } + fit.gap * (shown.size - 1).coerceAtLeast(0)) {
        left.forEach { it.place(0, 0) }
        var y = 0; top.forEach { it.place(0, y); y += it.height }
        y = start; shown.forEach { it.place(0, y); y += it.height + fit.gap }
    }
} }

/**
 * The rows for [LevelColumn]: the pick's own ([count] of them, [at] gives each with the number [play] wants, [from] the one a tap on the cover starts), and
 * under a pick of only a few, songs that go with it ([like]; none of [has]). Tapped, one of those plays with the rest of them after it.
 */
@Composable
private fun WideSongs(key: String, like: Track?, has: List<Track>, count: Int, from: Int, at: (Int) -> Pair<Int, Track>, nav: PlayerNav, snap: PlayerSnap, none: String? = null, play: (Int) -> Unit) {
    val app = LocalApp.current
    val high = HomeTopState.leftHigh.intValue; if (high == 0) return
    // no more than could ever fit: what is not going to show is not made
    val most = with(androidx.compose.ui.platform.LocalDensity.current) { ((high.toDp().value - WIDE_TOP - WIDE_FOOT) / WIDE_ROW).toInt() }.coerceAtLeast(2)
    val first = minOf(from, count - most).coerceAtLeast(0)
    for (i in first until minOf(count, first + most)) { val (n, t) = at(i); ShortSong(n, t, nav, snap, play, Modifier.layoutId(if (i == from) Part.START else Part.OWN)) }
    if (count == 0 && none != null) KitTxt(none, KitStyle.SMALL, ipod = 14f, color = LocalScheme.current.onBgDim, modifier = Modifier.layoutId(Part.START).padding(horizontal = 16.dp, vertical = 12.dp))
    if (count >= most) return
    val id = listOf(key, has.map { it.path }, app.library.tracks.size, LocalLibRev.current)
    val work = { HomeTop.rest(key, like, has, app.library.songs()).also { HomeTopState.rest = id to it } }
    val found = remember(id) { mutableStateOf(HomeTopState.rest?.takeIf { it.first == id }?.second ?: if (app.library.tracks.size <= SMALL_LIBRARY) work() else null) }
    if (found.value == null) LaunchedEffect(id) { found.value = withContext(Dispatchers.Default) { work() } }
    val rest = found.value ?: run { Spacer(Modifier.layoutId(Part.WAIT)); return }
    if (rest.songs.isEmpty()) return
    Box(Modifier.layoutId(Part.HEAD)) { ListHead(rest.head) }
    rest.songs.take(most - count).forEachIndexed { i, t -> ShortSong(i, t, nav, snap, { app.player.play(rest.songs, it, null, rest.head, from = "home") }, Modifier.layoutId(Part.MORE)) }
}

/** Under the half circle on a wide screen (4e8): Play in the middle, the other ways either side of it. */
@Composable
private fun PickedActions(tile: HomeTop.Tile, nav: PlayerNav, snap: PlayerSnap, page: (() -> Unit)?, backToNow: () -> Unit) {
    val app = LocalApp.current
    val all = remember(tile.key) { try { tile.songs() } catch (_: Exception) { emptyList() } }
    val none = all.isEmpty()
    Actions {
        Act(Glyph.SHUFFLE, "Shuffle", off = none) { shuffleTile(app, tile) }
        Act(Glyph.NEXT, "Play next", off = none) {
            HomeTop.playsNext(tile, all).asReversed().forEach { app.player.addNext(it) }; app.ui.say("“${tile.title}” plays next")
        }
        Act(Glyph.PLAY, "Play", primary = true, off = none) { playTile(app, tile) }
        (openOf(tile, nav) ?: page)?.let { if (all.size > 1 && HomeTop.playsNext(tile, all).size == 1) Act(Glyph.ALBUM, "Album", onClick = it) else Act(Glyph.CHEVRON, "See all", onClick = it) }
        if (snap.track != null) Act(Glyph.WAVE, "Playing", says = "Playing now", onClick = backToNow)   // (one line, as the others: two lines put its picture higher)
    }
}
@Composable
private fun NowActions(t: Track, nav: PlayerNav, snap: PlayerSnap) {
    val app = LocalApp.current; val inPlayer = snap.track != null
    Actions {
        if (!com.ipodemu.library.LiveRadio.isLive(t)) Act(Glyph.SHUFFLE, "Shuffle", on = inPlayer && snap.shuffle) { if (inPlayer) app.player.pressShuffle() else albumOf(app, t).let { if (it.isNotEmpty()) app.player.shuffleAll(it) } }
        if (inPlayer) Act(Glyph.PREV, "Previous") { app.player.prev() }
        Act(if (snap.playing) Glyph.PAUSE else Glyph.PLAY, if (snap.playing) "Pause" else "Play", primary = true) { if (inPlayer) app.player.toggle() else playFrom(app, t) }
        if (inPlayer) { Act(Glyph.NEXT, "Next") { app.player.next() }; Act(Glyph.CHEVRON, "Player", says = "Open player") { nav.openFromCover("home") } }
        else if (t.album.isNotBlank()) Act(Glyph.ALBUM, "Album") { nav.push(Screen.Detail(DetailKind.ALBUM, t.albumKey)) }
    }
}
@Composable
private fun Actions(content: @Composable androidx.compose.foundation.layout.RowScope.() -> Unit) =
    Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterHorizontally), verticalAlignment = Alignment.Bottom, content = content)
/** One of them: its picture in a rounded box, its word under it. */
@Composable
private fun androidx.compose.foundation.layout.RowScope.Act(g: Glyph, word: String, says: String = word, primary: Boolean = false, on: Boolean = false, off: Boolean = false, onClick: () -> Unit) {
    val sc = LocalScheme.current; val lit = primary || on
    Column(Modifier.weight(1f, fill = false).widthIn(max = 76.dp).fillMaxWidth().alpha(if (off) .4f else 1f).lively().clip(RoundedCornerShape(16.dp)).clickable(enabled = !off, onClick = onClick)
        .semantics(mergeDescendants = true) { role = Role.Button; if (on) selected = true }.padding(vertical = 2.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(5.dp)) {
        Box(Modifier.size(if (primary) 58.dp else 48.dp).clip(RoundedCornerShape(if (primary) 20.dp else 16.dp)).background(if (lit) sc.accent else sc.onBg.copy(alpha = .1f)), contentAlignment = Alignment.Center) {
            GlyphIcon(g, Modifier.size(if (primary) 24.dp else 20.dp), tint = if (lit) Color(0xFF111111) else sc.onBg)
        }
        KitTxt(word, KitStyle.SMALL, ipod = 11.5f, weight = FontWeight.SemiBold, color = if (lit) sc.onBg else sc.onBgDim, maxLines = 2, align = TextAlign.Center, modifier = if (says != word) Modifier.clearAndSetSemantics { contentDescription = says } else Modifier)
    }
}

/** Whether a phone says the greeting beside the half circle: off until its place is chosen (4j5, 24 Dec). A tablet and an open Fold have theirs beside the songs. */
private const val PHONE_HELLO = false

/** "Good afternoon, Sam" with the part of the day in italics. */
private fun greetingTitle(hi: String) = androidx.compose.ui.text.buildAnnotatedString {
    val end = hi.indexOf(',').let { if (it < 0) hi.length else it }; val from = hi.indexOf(' ') + 1
    append(hi); addStyle(androidx.compose.ui.text.SpanStyle(fontStyle = androidx.compose.ui.text.font.FontStyle.Italic), from, end)
}

/** The greeting and the week's listening; the week is read again as [playing] changes (a play ended). */
@Composable
private fun helloWords(playing: String?): Pair<String, String> {
    val app = LocalApp.current; val lib = app.library
    // (kept while the app is open: Home opened again has the line at once)
    var line by HomeTopState.week
    LaunchedEffect(playing, lib) {
        line = withContext(Dispatchers.Default) {
            val ud = app.userData; val log = synchronized(ud.playLog) { ud.playLog.toList() }; val now = System.currentTimeMillis()
            val keys = log.filter { it.at > now - 7 * 86_400_000L }.mapTo(HashSet()) { it.key }
            val who = HashMap<String, String>(); if (keys.isNotEmpty()) for (t in lib.songs()) { val k = t.matchKey; if (k in keys) who.putIfAbsent(k, t.artist) }
            com.ipodemu.library.ListeningWeek.line(log, now) { who[it] }
        }
    }
    val name = if (app.prefs.accountKind == "nas") "" else app.prefs.accountUserName
    return (greeting() + if (name.length in 1..16) ", $name" else "") to line
}

/** A greeting and the week's listening, as the web's (4h5, 4i5): big beside the half circle on a wide screen. */
@Composable
private fun Hello(playing: String?) {
    val sc = LocalScheme.current; val (hi, line) = helloWords(playing)
    Column(Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, bottom = 12.dp).clearAndSetSemantics { contentDescription = "$hi. $line" }) {
        SerifText(remember(hi) { greetingTitle(hi) }, size = 36f, maxLines = 2)
        KitTxt(line.ifEmpty { " " }, KitStyle.SMALL, ipod = 15f, color = sc.onBg.copy(alpha = .78f), maxLines = 2, modifier = Modifier.padding(top = 4.dp))
    }
}

/**
 * The same on a phone (4j5): in the two free corners beside the half circle's top cover, the greeting at the left and the week at the right, each [wide] by
 * [high] dp. It has no height of its own, so nothing on Home moves for it; what would not fit in its corner (very big letters) is left out, never cut.
 */
@Composable
private fun CornerHello(playing: String?, wide: Float, high: Float) {
    val sc = LocalScheme.current; val (hi, line) = helloWords(playing)
    val big = androidx.compose.ui.platform.LocalDensity.current.fontScale
    // the letters grow with the phone's text size as far as two lines (the week: three) stand in the corner
    val title = minOf(18f, high / 2.3f / big); val small = minOf(12.5f, high / 3.7f / big)
    Box(Modifier.fillMaxWidth()) {
        Box(Modifier.padding(start = 12.dp).width(wide.dp).fits(high).testTag("hello").clearAndSetSemantics { contentDescription = "$hi. $line"; testTag = "hello" }) {
            androidx.compose.foundation.text.BasicText(remember(hi) { greetingTitle(hi) }, style = TextStyle(color = sc.onBg, fontSize = title.sp, lineHeight = (title * 1.1f).sp, fontFamily = DesignFonts.serif))
        }
        val week = com.ipodemu.library.ListeningWeek.short(line)
        if (week.isNotEmpty()) Box(Modifier.align(Alignment.TopEnd).padding(end = 12.dp).width(wide.dp).fits(high).clearAndSetSemantics { testTag = "week" }) {
            androidx.compose.foundation.text.BasicText(week, Modifier.fillMaxWidth(), style = TextStyle(color = sc.onBgDim, fontSize = small.sp, lineHeight = (small * 1.2f).sp, fontFamily = DesignFonts.sans, textAlign = TextAlign.End))
        }
    }
}
/** Not drawn at all when it is higher than [high] dp. */
private fun Modifier.fits(high: Float) = layout { m, c ->
    val p = m.measure(c.copy(minHeight = 0, maxHeight = androidx.compose.ui.unit.Constraints.Infinity))
    if (p.height > high.dp.roundToPx()) layout(p.width, 0) { } else layout(p.width, p.height) { p.place(0, 0) }
}

/** The name in the middle, its songs' list at the left, Shuffle at the right where Spin was. Whole names, wrapped, never cut. */
@Composable
private fun NameRow(title: String, about: List<String>, spins: Boolean, key: String, list: (() -> Unit)?, shuffle: (() -> Unit)?, shuffleOn: Boolean = false, wide: Boolean = false) {
    val sc = LocalScheme.current; val app = LocalApp.current
    // said once, in the line that is there anyway, so nothing moves: then what it is again
    var hint by remember { mutableStateOf(spins && !app.prefs.spinKnown) }
    if (hint) LaunchedEffect(Unit) { kotlinx.coroutines.delay(HINT_MS); app.prefs.spinKnown = true; hint = false }
    // the floating DJ button stays off these two, on whichever side it is
    androidx.compose.runtime.DisposableEffect(Unit) { onDispose { DjSpot.keepClear.remove("home-list"); DjSpot.keepClear.remove("home-shuffle") } }
    val clear = { k: String -> Modifier.onGloballyPositioned { DjSpot.keepClear[k] = it.boundsInWindow() } }
    Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        if (list != null) RoundButton(Glyph.QUEUE, "Its songs", list, clear("home-list")) else Spacer(Modifier.size(FullPage.ROUND.dp))
        val side = TextAlign.Center
        Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
            SerifTitle(title, size = if (title.length > 19) 21f else 26f, maxLines = 3, align = side, italicWords = 0)
            KitTxt(if (hint && !app.prefs.spinKnown) HINT else about.filter { it.isNotBlank() }.joinToString(" · "), KitStyle.SMALL, ipod = 14f, color = if (hint) sc.accent else sc.onBgDim, maxLines = 2, align = side)
        }
        // (on a wide screen Shuffle is one of the buttons under it)
        if (shuffle != null && !wide) RoundButton(Glyph.SHUFFLE, "Shuffle", shuffle, clear("home-shuffle"), on = shuffleOn) else Spacer(Modifier.size(FullPage.ROUND.dp))
    }
}
private const val HINT = "Tap to play, tap twice to spin"
private const val HINT_MS = 7000L

/** Two songs as short lines ([songs]: each with the number [play] wants). */
@Composable
private fun ShortSongs(songs: List<Pair<Int, Track>>, nav: PlayerNav, snap: PlayerSnap, play: (Int) -> Unit) =
    Column(Modifier.fillMaxWidth().padding(top = 4.dp)) { songs.forEach { (i, t) -> ShortSong(i, t, nav, snap, play) } }

/** One of them; held, it opens the song's menu as every row does. */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
private fun ShortSong(i: Int, t: Track, nav: PlayerNav, snap: PlayerSnap, play: (Int) -> Unit, modifier: Modifier = Modifier) {
    val sc = LocalScheme.current; val app = LocalApp.current
    val on = snap.track?.path == t.path
    Row(modifier.lively().fillMaxWidth().heightIn(min = 48.dp).combinedClickable(onLongClick = { openTrackSheet(app, nav, t) }) { if (on) { if (!snap.playing) app.player.toggle(); nav.openFromCover("home") } else play(i) }
        .semantics(mergeDescendants = true) { role = Role.Button }.padding(horizontal = 16.dp, vertical = 3.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        ArtImage(t.artKey, Modifier.size(42.dp), thumb = true, corner = 8.dp)
        Column(Modifier.weight(1f)) {
            KitTxt(t.title, KitStyle.BODY, ipod = 15f, weight = FontWeight.SemiBold, color = if (on) sc.accent else sc.onBg)
            if (t.artist.isNotBlank()) KitTxt(t.artist, KitStyle.SMALL, ipod = 13f, color = sc.onBgDim)
        }
    }
}

/** The ways on from a list: a page, the player, back to what is playing. */
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
private fun SheetWays(ways: List<Triple<Glyph, String, () -> Unit>>, nav: PlayerNav) {
    if (ways.isEmpty()) return
    androidx.compose.foundation.layout.FlowRow(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        ways.forEach { (g, word, go) -> SmallButton(word, { nav.sheet = null; go() }, icon = g) }
    }
}

/** All of its songs, a bit at a time, the one playing lit. */
@Composable
private fun SheetSongs(all: List<Track>, nav: PlayerNav, key: String, play: (Int) -> Unit) {
    val app = LocalApp.current; val snap = rememberSnap(app.player, app.prefs)
    Stepped(all.size, key, null) { i -> TrackRow(all[i], nav, snap, onPlay = { play(i) }) }
}

/** What is next, with Autoplay's own songs marked and the ones it is still fetching under them, as the Up next page (1k1) and the web's Home. */
@Composable
private fun SheetUpNext(nav: PlayerNav) {
    val app = LocalApp.current; val snap = rememberSnap(app.player, app.prefs)
    val up = remember(snap.track?.path, snap.index, snap.shuffle, snap.repeat, snap.count, snap.rev) { app.player.upNext(40) }
    val plan = rememberUpNextPlan(up, snap.count, snap.rev, snap.track?.path)
    if (up.isEmpty() && plan.pending.isEmpty()) KitTxt("Nothing is next yet", KitStyle.SMALL, ipod = 14f, color = LocalScheme.current.onBgDim, modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp))
    if (up.isNotEmpty()) Stepped(up.size, "up", null) { i ->
        val (qi, u) = up[i]
        if (plan.dividerBefore == qi) AutoplayDivider()
        TrackRow(u, nav, snap, onPlay = { app.player.skipTo(qi) })
    }
    if (plan.pending.isNotEmpty() && up.size < 6) { if (plan.dividerAtEnd) AutoplayDivider(); plan.pending.forEach { PendingDrawerRow(it) } }
}

@Composable
private fun ListHead(text: String) {
    MonoLabel(text, Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 4.dp), maxLines = 2)
}

/** A list of [total] rows that opens a bit at a time: Show more, Show even more, Show all (ListSteps, the same rule as the web's). */
@Composable
private fun Stepped(total: Int, key: String, head: String?, row: @Composable (Int) -> Unit) {
    val sc = LocalScheme.current
    var picked by rememberSaveable(key) { mutableStateOf(0) }
    val shown = minOf(total, if (picked > 0) picked else ListSteps.first(total))
    Column(Modifier.fillMaxWidth().padding(vertical = 4.dp).animateContentSize()) {
        if (head != null) ListHead(head)
        for (i in 0 until shown) row(i)
        ListSteps.label(shown, total)?.let { word ->
            KitTxt(word, KitStyle.SMALL, ipod = 12f, color = sc.accent, weight = FontWeight.SemiBold,
                modifier = Modifier.align(Alignment.CenterHorizontally).lively().clip(RoundedCornerShape(12.dp)).clickable { picked = ListSteps.next(shown, total).first }
                    .padding(horizontal = 18.dp, vertical = 15.dp).semantics { role = Role.Button })
        }
    }
}

/**
 * The random picks of every kind under the dial, one row of small covers that slides sideways (4b1), each with its name under it. A tap makes it the pick in
 * the middle; New picks deals again.
 */
internal fun androidx.compose.foundation.lazy.LazyListScope.homePicks(shelves: List<HomeShelf>, moods: List<String>, artists: List<Pair<String, String?>>,
                                                                      playlists: List<UserPlaylist>, onPicked: () -> Unit) {
    item(key = HomePicks.KEY, contentType = HomePicks.KEY) { HomePicksHead(shelves, moods, artists, playlists) }
    item(key = HomePicks.ROW, contentType = HomePicks.ROW) { HomePicksRow(onPicked) }
}

/** The row's places in Home's list, for finding the dial above it again. Pure, unit-tested. */
internal object HomePicks {
    const val KEY = "home-grid"
    const val ROW = "$KEY-row"
    /** The dial's place in the list, worked out from the heading or the row ([key] at [index]); null for another item. */
    fun dialIndex(key: Any, index: Int): Int? = when (key) { KEY -> index - 1; ROW -> index - 2; else -> null }?.takeIf { it >= 0 }
}

/** The row's heading with New picks; it deals the tiles too, when the library or the shelves have changed. */
@Composable
private fun HomePicksHead(shelves: List<HomeShelf>, moods: List<String>, artists: List<Pair<String, String?>>, playlists: List<UserPlaylist>) {
    val app = LocalApp.current
    val lib = app.library
    val libRev = LocalLibRev.current
    var deal by remember { mutableStateOf(0) }
    val stamp = listOf(shelves.size, lib.tracks.size, playlists.size, moods.size, artists.size, libRev).hashCode()
    androidx.compose.runtime.LaunchedEffect(stamp, deal) {
        if (stamp == HomeTopState.gridFor && deal == 0 && HomeTopState.grid.value.isNotEmpty()) return@LaunchedEffect
        val (g, arts) = withContext(Dispatchers.Default) {
            try {
                val songs = lib.songs()
                val by = lib.byPath()
                fun res(paths: List<String>) = paths.mapNotNull { by[it] ?: lib.resolve(it, app.userData.meta[it]) }
                val rnd = kotlin.random.Random(System.nanoTime())
                val src = HomeTop.Sources(
                    quick = shelves.firstOrNull { it.id == "quick-picks" }?.tracks?.filterNot { com.ipodemu.library.HomeShelves.isNew(it) }.orEmpty(),
                    songs = songs,
                    albums = lib.albums(),
                    playlists = playlists.map { pl -> val ps = pl.paths.toList(); HomeTop.ListRef(pl.id, pl.name, ps.size, once { res(ps) }) },
                    // a station's songs: the one made for it if it is kept, else the library's own for it (RadioStationScreen)
                    radio = radioSeeds(lib.tracks).take(6).mapNotNull { (q, name, _) ->
                        val made = radioCache(app).peek(q)?.stations?.firstOrNull()?.songs
                        val list = (made ?: RadioStations.fromLibrary(q, lib.tracks, take = 40)?.songs).orEmpty().take(40).mapNotNull { lib.findSong(it.title, it.artist) }
                        if (list.isEmpty()) null else HomeTop.RadioRef(q, name) { list }
                    },
                    artists = artists,
                    mixes = shelves,
                    moods = moods.map { md -> md to once { com.ipodemu.library.HomeShelves.moodTracks(lib, md) } },
                    albumOf = { t -> albumOf(app, t) },
                )
                val g = HomeTop.grid(src, rnd)
                // the cover of a tile with none of its own: its first song's (worked out here, off the main thread)
                g to g.associate { t -> t.key to (t.artKey ?: try { t.songs().firstNotNullOfOrNull { it.artKey } } catch (_: Exception) { null }) }
            } catch (e: Exception) { android.util.Log.w("FLACie", "Home picks failed", e); emptyList<HomeTop.Tile>() to emptyMap() }
        }
        HomeTopState.gridFor = stamp; HomeTopState.grid.value = g; HomeTopState.arts.value = arts
    }
    val grid by HomeTopState.grid
    if (grid.isEmpty()) return
    Row(Modifier.fillMaxWidth().padding(end = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.weight(1f)) { SectionHeader("Random picks", 12.dp) }
        SmallButton("New picks", { deal++ })
    }
}

/** The row itself: small covers, so the half circle, two songs and these are on one screen. */
@Composable
private fun HomePicksRow(onPicked: () -> Unit) {
    // (one and the same list for how many there are and which they are: read afresh for each tile, a shorter deal that came in between
    // stopped the app while the row was being measured, 24 Dec)
    val grid = HomeTopState.grid.value; val arts by HomeTopState.arts
    var picked by HomeTopState.picked
    if (grid.isEmpty()) return
    // a new deal starts at its first tile (it kept its place by a tile of the deal before, and so began half a tile in)
    androidx.compose.runtime.key(grid) { SideRow(Modifier.fillMaxWidth(), contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 12.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        items(grid.size, key = { grid[it].key }) { i -> val p = grid[i]; PickTile(p, arts[p.key], picked?.key == p.key) { picked = p; onPicked() } }
    } }
}

/** One of them: the cover and its name, whole, wrapped; what kind it is comes with it for a screen reader, and shows in the middle once picked. */
@Composable
private fun PickTile(p: HomeTop.Tile, art: String?, on: Boolean, onClick: () -> Unit) {
    val sc = LocalScheme.current
    val shape = RoundedCornerShape(12.dp)
    Column(Modifier.lively().width(HomeTop.pickWidth(androidx.compose.ui.platform.LocalConfiguration.current.fontScale).dp).clickable(onClick = onClick)
        .semantics(mergeDescendants = true) { contentDescription = p.kind + ": " + p.title + if (p.sub.isNotBlank()) ", " + p.sub else ""; selected = on; role = Role.Button }) {
        ArtImage(art, Modifier.fillMaxWidth().aspectRatio(1f).border(if (on) 3.dp else 1.dp, if (on) sc.accent else Color.White.copy(alpha = .14f), shape).clip(shape), thumb = true, corner = 12.dp)
        KitTxt(p.title, KitStyle.SMALL, ipod = 13f, weight = FontWeight.SemiBold, maxLines = 3, modifier = Modifier.padding(top = 6.dp))
    }
}
