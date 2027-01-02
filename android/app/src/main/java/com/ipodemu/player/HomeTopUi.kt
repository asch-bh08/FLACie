package com.ipodemu.player

import com.ipodemu.library.ListSteps
import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentWidth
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
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.statusBarsPadding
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
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** What is picked at the top of Home, and the grid, kept while Home scrolls out of sight and back (as the web keeps them while the page is open). */
private object HomeTopState {
    val picked = mutableStateOf<HomeTop.Tile?>(null)
    /** Show all is pressed: the list is whole, for whatever is picked (4y8). */
    val open = mutableStateOf(false)
    /** What the half circle holds and which one is in it, for the small row at the top; and the cover it is asked to turn to. */
    val ring = mutableStateOf<List<InfinityItem>>(emptyList())
    val at = mutableStateOf<String?>(null)
    val turnTo = mutableStateOf<String?>(null)
    val grid = mutableStateOf<List<HomeTop.Tile>>(emptyList())
    val arts = mutableStateOf<Map<String, String?>>(emptyMap())
    /** What the picks were dealt from; 0 while none were dealt since the app's start: their place is kept then, so the rows under them do not move down (5d2, 5b7). */
    var gridFor by androidx.compose.runtime.mutableIntStateOf(0)
    /** How high the half circle and its buttons are on a wide screen, in px: the column beside them ends level with them (4f0). */
    val leftHigh = androidx.compose.runtime.mutableIntStateOf(0)
    /** The songs that go with the last short pick, and which pick that was. */
    @Volatile var rest: Pair<Any, HomeTop.Rest>? = null
    /** The week's listening in one line, under the greeting. */
    val week = mutableStateOf("")
    val weekFor = HomeKept("")
    /** Whose picks [grid] holds: another account's are replaced at once, not after the half circle has turned. */
    @Volatile var gridWho = ""
}

/** A song list worked out once, the first time it is asked for. */
private fun once(f: () -> List<Track>): () -> List<Track> { val l by lazy(f); return { l } }

/**
 * The phone Home's top (0t, 4b1, 4y8): the dial with Playlists | Quick picks | Radio above it, the picked one in its centre, under it the pick's name over its
 * first songs, Shuffle and Show all, which lengthens the list in place. What plays is in the bar. The web's Home.razor is the same.
 */
@Composable
internal fun HomeTopDial(picks: List<InfinityItem>, lists: List<InfinityItem>, nav: PlayerNav, snap: PlayerSnap, page: androidx.compose.foundation.lazy.LazyListState) {
    val app = LocalApp.current
    var picked by HomeTopState.picked
    var open by HomeTopState.open
    // the radio tab (4v0): its stations in the half circle, the picked one's name under it, the list where the songs would be
    val stations = rememberHomeStations(snap); val onAir = homeStationOn(snap)
    val rItems = stations.map { s -> InfinityItem(s.key, s.dab?.favicon?.takeIf { it.isNotEmpty() }, s.short, s.kind, play = { homeStationPlay(app, stations, s, onAir) },
        rows = { emptyList() }, open = {}, now = s.id == onAir, first = { null }, station = s.name) }
    var asked by rememberSaveable { mutableStateOf(HomeTop.Tab.PLAYLISTS) }
    val tab = HomeTop.shown(asked, lists.isNotEmpty(), picks.isNotEmpty(), stations.isNotEmpty())
    val radio = tab == HomeTop.Tab.RADIO
    val bare = picks.isEmpty() && lists.isEmpty() && !radio
    // a random pick stands in the centre; else the half circle's own one is there already
    val tile = picked?.takeIf { !it.fromDial } ?: if (bare) HomeTopState.grid.value.firstOrNull() else null
    val arts by HomeTopState.arts
    val centre: InfinityItem? = tile?.let { t -> InfinityItem(t.key, t.artKey ?: arts[t.key], t.title, t.sub,
        play = { playTile(app, t) }, rows = t.songs, open = {}, first = { t.songs().let { l -> l.getOrNull(HomeTop.startIndex(t, l)) } }, four = t.four) }
    // its pick on the Radio tab: the one pressed, else the one on air, else the first; a row pressed turns the half circle to it
    var stationKey by rememberSaveable { mutableStateOf<String?>(null) }
    var turnTo by HomeTopState.turnTo
    val rPicked = stations.firstOrNull { it.key == stationKey } ?: stations.firstOrNull { it.id == onAir } ?: stations.firstOrNull()
    val pressed: (HomeStation) -> Unit = { stationKey = it.key; turnTo = it.key }
    // the words, buttons and songs for what's in the middle
    val wide = androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp >= 600
    val beside = wide && !bare
    val back = { picked = null }
    val words: @Composable (InfinityItem, Boolean) -> Unit = { cur, spins ->
        val t = tile ?: remember(cur.key, cur.title, cur.sub) { tileOf(cur, lists) }
        PickedView(t, nav, snap, spins, if (tile == null) cur.open else null, beside, open, { open = it }, if (tile != null && !bare) back else null)
    }
    // on a wide screen (4e8) what to do with it stands under the half circle, as on the web; the column beside it is the greeting, its name and its songs
    val under: @Composable (InfinityItem) -> Unit = { cur ->
        val t = tile ?: remember(cur.key, cur.title, cur.sub) { tileOf(cur, lists) }
        PickedActions(t, nav, if (tile == null) cur.open else null, if (tile != null) back else null)
    }
    SideEffect { HomeTopState.ring.value = if (bare) emptyList() else if (radio) rItems else if (tab == HomeTop.Tab.PLAYLISTS) lists else picks }
    if (bare) {
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
            if (stations.isNotEmpty()) DialChip(HomeTop.Tab.RADIO.word, false) { asked = HomeTop.Tab.RADIO }
            centre?.let { c -> LoneCover(c, false) { words(c, false) } }
        }
        return
    }
    val half: @Composable (@Composable (InfinityItem, Boolean) -> Unit) -> Unit = { below ->
        InfinityPair(picks, lists, rItems, tab, { asked = it; if (it != HomeTop.Tab.RADIO) picked = null }, onChosen = { art -> if (!radio) app.ui.homePickArt = art },
            centre = if (radio) null else centre, playing = snap.playing && (if (radio) rPicked?.id == onAir else centre == null), turnTo = turnTo, onTurned = { turnTo = null },
            // (the radio's pick is its own: what was picked on the other tabs stays)
            onPick = { i -> if (i.station != null) stationKey = i.key else picked = null }, below = { cur, spins -> SideEffect { HomeTopState.at.value = if (radio) rPicked?.key else cur.key }; below(cur, spins) })
    }
    // an unfolded phone or a tablet: the dial and the pick side by side, as the web's Home at that width (owner, 15 Dec: "…")
    if (wide) {
        var held by remember { mutableStateOf<Pair<InfinityItem, Boolean>?>(null) }
        Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp), verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.weight(if (androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp >= BIG_WIDE) DIAL_SHARE else 1f).then(if (open) Modifier.staysBeside(page) else Modifier).onSizeChanged { HomeTopState.leftHigh.intValue = it.height }) {
                half { cur, spins ->
                    if (radio) rPicked?.let { HomeRadioName(it, snap, nav, stations, pressed) }
                    else { SideEffect { if (held?.first?.key != cur.key || held?.second != spins) held = cur to spins }; under(cur) }
                }
            }
            // its rows know the column is half the screen (2e0: on an unfolded Fold a song name was drawn one letter wide)
            androidx.compose.foundation.layout.BoxWithConstraints(Modifier.weight(1f).padding(top = WIDE_TOP.dp)) {
                val w = maxWidth.value.toInt()
                androidx.compose.runtime.CompositionLocalProvider(LocalRowRoom provides w) {
                    if (radio) Column { Hello(snap.track?.path); HomeRadioList(stations, rPicked?.key, snap, nav, if (open) HomeTop.OPEN else 7, open, { open = it }, pressed) }
                    else if (open) Column { Hello(snap.track?.path); held?.let { (cur, spins) -> words(cur, spins) } }
                    else LevelColumn { Hello(snap.track?.path); held?.let { (cur, spins) -> words(cur, spins) } }
                }
            }
        }
        return
    }
    half { cur, spins -> Column {
        if (radio) { rPicked?.let { HomeRadioName(it, snap, nav, stations, pressed) }; HomeRadioList(stations, rPicked?.key, snap, nav, if (open) HomeTop.OPEN else 4, open, { open = it }, pressed) } else words(cur, spins)
    } }
}

private fun tileOf(i: InfinityItem, lists: List<InfinityItem>): HomeTop.Tile {
    val kind = if (lists.any { it.key == i.key }) "Playlist" else "Quick pick"
    return HomeTop.Tile(i.key, kind, i.title, i.sub, i.artKey, i.rows, play = i.play, shuffle = i.shuffle, fromDial = true, four = i.four)
}

/** One song pressed: its album goes on after it, without that song's own other versions (4j7); an album's own tile plays all of it. */
private fun pressSong(app: App, list: List<Track>, i: Int, title: String, found: Boolean = false) {
    val (after, at) = com.ipodemu.library.AutoplaySpread.pressed(list, i, found)
    app.player.play(after, at, null, title, from = "home", pressed = true)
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
 * The picked one (4y8): its name with what it is and how many, Shuffle and Show all over its first songs; Show all makes the list whole in place, with the way
 * to its own page ([page]) over it. [back]: only for a random pick, to what the half circle holds.
 */
@Composable
private fun PickedView(tile: HomeTop.Tile, nav: PlayerNav, snap: PlayerSnap, spins: Boolean, page: (() -> Unit)?, wide: Boolean, open: Boolean, onOpen: (Boolean) -> Unit, back: (() -> Unit)?) {
    val app = LocalApp.current
    val taken = remember(tile.key, tile.sub) { try { tile.songs().let { l -> if (tile.start != null) com.ipodemu.library.AutoplaySpread.pressed(l, HomeTop.startIndex(tile, l)).let { (songs, at) -> com.ipodemu.playback.QueueEdit.pressedFirst(songs, at) } else l } } catch (_: Exception) { emptyList() } }
    // the saved library is on screen before its covers are judged: the same songs in the same order, as the library has them now (a stand-in picture from the file stayed for good, 1 Jan)
    val all = remember(taken, LocalLibRev.current) { com.ipodemu.library.CoverVetting.fresh(taken) { t -> com.ipodemu.library.JellyfinPaths.idOf(t.path)?.let { app.library.jellyfinTrack(it) } } }
    val start = { i: Int -> pressSong(app, all, i, tile.title, found = !tile.key.startsWith("pl:") && !tile.fromDial) }
    PickedHead(tile, all, spins, wide, open, onOpen)
    // a song's own card starts at that song: the two lines are the ones a tap on the cover plays
    val from = HomeTop.startIndex(tile, all)
    if (open && all.size > 2) {
        val ways = listOfNotNull((openOf(tile, nav) ?: page)?.let { "Open its page" to it }, back?.let { "Back" to it })
        // (on a wide screen both stand under the half circle)
        if (!wide && ways.isNotEmpty()) Row(Modifier.padding(horizontal = 12.dp, vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) { ways.forEach { (w, go) -> SmallButton(w, go) } }
        AllSongs(tile.key, all, nav, snap, start)
    }
    else if (wide) WideSongs(tile.key, all.getOrNull(from), all, all.size, from, { it to all[it] }, nav, snap, none = "No songs in it yet", play = start)
    else ShortSongs(HomeTop.firstTwo(all.size, from).map { it to all[it] }, nav, snap, start)
}

/** All of its songs, a few more each frame; past [HomeTop.OPEN] a button gives the next ones. */
@Composable
private fun AllSongs(key: String, all: List<Track>, nav: PlayerNav, snap: PlayerSnap, play: (Int) -> Unit) = androidx.compose.runtime.key(key) {
    var room by rememberSaveable { androidx.compose.runtime.mutableIntStateOf(HomeTop.OPEN) }
    // (Home scrolled away and back: as long as it was, so the page stands where it stood)
    var shown by rememberSaveable { androidx.compose.runtime.mutableIntStateOf(HomeTop.A_FRAME * 2) }
    LaunchedEffect(room, all.size) { while (shown < minOf(all.size, room)) { androidx.compose.runtime.withFrameNanos { }; shown = HomeTop.grown(shown, all.size, room) } }
    Column(Modifier.fillMaxWidth().padding(top = 4.dp)) {
        for (i in 0 until minOf(shown, all.size)) ShortSong(i, all[i], nav, snap, play)
        if (all.size > room) Box(Modifier.fillMaxWidth().padding(12.dp), contentAlignment = Alignment.Center) { SmallButton("Show more", { room += HomeTop.OPEN }) }
    }
}

/** Over the list: its name, what it is and how many; Shuffle (on a wide screen that is under the half circle) and Show all. Whole names, wrapped, never cut. */
@Composable
private fun PickedHead(tile: HomeTop.Tile, all: List<Track>, spins: Boolean, wide: Boolean, open: Boolean, onOpen: (Boolean) -> Unit) {
    val sc = LocalScheme.current; val app = LocalApp.current
    var hint by remember { mutableStateOf(spins && !app.prefs.spinKnown) }
    if (hint) LaunchedEffect(Unit) { kotlinx.coroutines.delay(HINT_MS); app.prefs.spinKnown = true; hint = false }
    val name: @Composable (Modifier) -> Unit = { m -> Column(m) {
        SerifTitle(tile.title, size = if (tile.title.length > 19) 21f else 26f, maxLines = 3, align = TextAlign.Start, italicWords = 0)
        KitTxt(if (hint && !app.prefs.spinKnown) HINT else listOf(tile.kind, tile.sub).filter { it.isNotBlank() }.joinToString(" · "), KitStyle.SMALL, ipod = 14f, color = if (hint) sc.accent else sc.onBgDim, maxLines = 2)
    } }
    val does: @Composable () -> Unit = {
        if (!wide && all.isNotEmpty()) RoundButton(Glyph.SHUFFLE, "Shuffle", { shuffleTile(app, tile) })
        if (all.size > 2) SmallButton(if (open) "Show less" else "Show all ${all.size}", { onOpen(!open) })
    }
    // (big letters on a small phone: the buttons go under the name, which keeps the whole line)
    val c = androidx.compose.ui.platform.LocalConfiguration.current
    val m = Modifier.fillMaxWidth().padding(horizontal = 12.dp)
    if (!wide && c.screenWidthDp / c.fontScale < 330) Column(m) { name(Modifier.fillMaxWidth()); Row(Modifier.padding(top = 6.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) { does() } }
    else Row(m, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) { name(Modifier.weight(1f)); does() }
}

/** The half circle stays in sight beside its opened list (4y8), down to the list's foot. */
private fun Modifier.staysBeside(page: androidx.compose.foundation.lazy.LazyListState): Modifier = this.then(Modifier.offset {
    val it = page.layoutInfo.visibleItemsInfo.firstOrNull { i -> i.key == "infinity" }
    androidx.compose.ui.unit.IntOffset(0, if (it == null) 0 else (page.layoutInfo.viewportStartOffset - it.offset + STAYS.dp.roundToPx()).coerceIn(0, (it.size - HomeTopState.leftHigh.intValue).coerceAtLeast(0)))
})
/** How far under the top of the screen it stays, in dp: clear of the clock. */
private const val STAYS = 40

/** How high that small row is under the clock: its covers and the room round them, in dp. */
private const val STRIP = 68f

/** On a phone the half circle shrinks to a small row of covers over its opened list (4y8): the middle one goes back up, another turns the half circle to it. */
@Composable
internal fun HomeStrip(page: androidx.compose.foundation.lazy.LazyListState, modifier: Modifier = Modifier) {
    val conf = androidx.compose.ui.platform.LocalConfiguration.current
    if (conf.screenWidthDp >= 600 || !HomeTopState.open.value) return
    // (less the row's own height: the list's name stood right behind it after a pick in it, seen on the test phone 31 Dec)
    val dial = with(androidx.compose.ui.platform.LocalDensity.current) { (DialLayout.arc(minOf(conf.screenWidthDp.toFloat(), 440f)).height + 52f - STRIP).dp.roundToPx() }
    val foot = with(androidx.compose.ui.platform.LocalDensity.current) { 160.dp.roundToPx() }
    val there by remember(page, dial) { androidx.compose.runtime.derivedStateOf { page.layoutInfo.visibleItemsInfo.firstOrNull { it.key == "infinity" }?.let { it.offset < -dial && it.offset + it.size > foot } ?: false } }
    val all = HomeTopState.ring.value; val pick = all.indexOfFirst { it.key == HomeTopState.at.value }
    if (!there || all.isEmpty() || pick < 0) return
    val sc = LocalScheme.current; val scope = androidx.compose.runtime.rememberCoroutineScope()
    fun index() = page.layoutInfo.visibleItemsInfo.firstOrNull { it.key == "infinity" }?.index
    Row(modifier.fillMaxWidth().background(sc.top.copy(alpha = .94f)).statusBarsPadding().height(STRIP.dp), horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterHorizontally), verticalAlignment = Alignment.CenterVertically) {
        for (k in HomeTop.strip(pick, all.size)) { val i = all[k]; val on = k == pick; val shape = RoundedCornerShape(10.dp)
            DialCover(i, Modifier.lively().size(if (on) 52.dp else 44.dp).border(if (on) 2.dp else 1.dp, if (on) sc.accent else Color.White.copy(alpha = .14f), shape).clip(shape)
                .clickable { val at = index(); if (on) { if (at != null) scope.launch { page.animateScrollToItem(at) } } else { HomeTopState.turnTo.value = i.key; if (at != null) scope.launch { page.scrollToItem(at, dial + 1) } } }
                .semantics { contentDescription = if (on) "Back up to ${i.title}" else i.title; role = Role.Button; selected = on }, 10.dp, thumb = true) }
    }
}

/** The column beside the half circle starts this far down, and ends this far above the foot of the buttons' box: where their icons end (4m3). In dp. */
private const val WIDE_TOP = 8
/** On a big screen the half circle is a little smaller than the column beside it, so the row under it stays in sight (5a2, as on the web). */
private const val BIG_WIDE = 840
private const val DIAL_SHARE = 0.8f
private const val WIDE_FOOT = 21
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
    // the last song's words stand on the line the buttons' icons end on, so what a row has under its words hangs below that line (4i0)
    val hang = (rows + more).firstOrNull()?.let { r -> r[androidx.compose.ui.layout.LastBaseline].takeIf { it != androidx.compose.ui.layout.AlignmentLine.Unspecified }?.let { (r.height - it).coerceIn(0, WIDE_GAP.dp.roundToPx()) } } ?: 0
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

/** How many rows could ever fit beside the half circle: what is not going to show is not made. 0 while its height is not known. */
@Composable
private fun mostRows(): Int { val high = HomeTopState.leftHigh.intValue; return if (high == 0) 0 else with(androidx.compose.ui.platform.LocalDensity.current) { ((high.toDp().value - WIDE_TOP - WIDE_FOOT) / WIDE_ROW).toInt() }.coerceAtLeast(2) }

/**
 * The rows for [LevelColumn]: the pick's own ([count] of them, [at] gives each with the number [play] wants, [from] the one a tap on the cover starts), and
 * under a pick of only a few, songs that go with it ([like]; none of [has]). Tapped, one of those plays with the rest of them after it.
 */
@Composable
private fun WideSongs(key: String, like: Track?, has: List<Track>, count: Int, from: Int, at: (Int) -> Pair<Int, Track>, nav: PlayerNav, snap: PlayerSnap, none: String? = null, play: (Int) -> Unit) {
    val app = LocalApp.current
    val most = mostRows(); if (most == 0) return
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
    rest.songs.take(most - count).forEachIndexed { i, t -> ShortSong(i, t, nav, snap, { app.player.play(rest.songs, it, null, rest.head, from = "home", pressed = true) }, Modifier.layoutId(Part.MORE)) }
}

/** Under the half circle on a wide screen (4e8): Play is on the big cover, the other ways are quiet icons as on the playlist, album and artist pages (4m3). */
@Composable
private fun PickedActions(tile: HomeTop.Tile, nav: PlayerNav, page: (() -> Unit)?, back: (() -> Unit)?) {
    val app = LocalApp.current
    val all = remember(tile.key) { try { tile.songs() } catch (_: Exception) { emptyList() } }
    val none = all.isEmpty()
    Actions {
        Act(Glyph.SHUFFLE, "Shuffle", off = none) { shuffleTile(app, tile) }
        Act(Glyph.NEXT, "Play next", off = none) {
            app.player.addNext(HomeTop.playsNext(tile, all)); app.ui.say("“${tile.title}” plays next")
        }
        (openOf(tile, nav) ?: page)?.let { if (all.size > 1 && HomeTop.playsNext(tile, all).size == 1) Act(Glyph.ALBUM, "Album", onClick = it) else Act(Glyph.CHEVRON, "See all", onClick = it) }
        if (back != null) Act(Glyph.BACK, "Back", onClick = back)
    }
}
@Composable
private fun Actions(content: @Composable () -> Unit) =
    Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally), verticalAlignment = Alignment.CenterVertically) { content() }
/** One of them: only its icon, [word] for a screen reader. */
@Composable
private fun Act(g: Glyph, word: String, on: Boolean = false, off: Boolean = false, onClick: () -> Unit) = BoxButton(g, word, onClick, Modifier.faintUnless(!off), on = on, enabled = !off)

/** "Good afternoon, Sam" with the part of the day in italics. */
internal fun greetingTitle(hi: String) = androidx.compose.ui.text.buildAnnotatedString {
    val end = hi.indexOf(',').let { if (it < 0) hi.length else it }; val from = hi.indexOf(' ') + 1
    append(hi); addStyle(androidx.compose.ui.text.SpanStyle(fontStyle = androidx.compose.ui.text.font.FontStyle.Italic), from, end)
}

/** The greeting and the week's listening; the week is read again as [playing] changes (a play ended). */
@Composable
internal fun helloWords(playing: String?): Pair<String, String> {
    val app = LocalApp.current; val lib = app.library
    // (kept while the app is open: Home opened again has the line at once)
    var line by HomeTopState.week
    LaunchedEffect(playing, lib) {
        val ud = app.userData; val log = synchronized(ud.playLog) { ud.playLog.toList() }; val now = System.currentTimeMillis()
        val who = HomeKept.who(app); val songs = lib.songs(); val keys = listOf(log.size, log.lastOrNull()?.at)
        if (HomeTopState.weekFor.fits(who, songs, keys, now)) return@LaunchedEffect
        if (HomeTopState.weekFor.any(who)) kotlinx.coroutines.delay(HomeKept.ARRIVED_MS)
        line = withContext(HomeKept.lane) {
            val heard = log.filter { it.at > now - 7 * 86_400_000L }.mapTo(HashSet()) { it.key }
            val by = HashMap<String, String>(); if (heard.isNotEmpty()) for (t in songs) { val k = t.matchKey; if (k in heard) by.putIfAbsent(k, t.artist) }
            com.ipodemu.library.ListeningWeek.line(log, now) { by[it] }
        }
        HomeTopState.weekFor.put(who, songs, keys, now, line)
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
    @Suppress("UNUSED_EXPRESSION") LocalLibRev.current   // (looks again when the library moves)
    var deal by remember { mutableStateOf(0) }
    // (the very list of songs, not each tick of a download; the artists came in empty at every return, so the picks were dealt twice each time: 5d2)
    val stamp = listOf(shelves.size, System.identityHashCode(lib.songs()), playlists.size, moods.size, artists.size, HomeKept.who(app)).hashCode()
    androidx.compose.runtime.LaunchedEffect(stamp, deal) {
        if (stamp == HomeTopState.gridFor && deal == 0 && HomeTopState.grid.value.isNotEmpty()) return@LaunchedEffect
        if (deal == 0 && HomeTopState.gridWho == HomeKept.who(app) && HomeTopState.grid.value.isNotEmpty()) kotlinx.coroutines.delay(HomeKept.ARRIVED_MS)
        // (New picks is a press: it does not wait for anything else)
        val (g, arts) = withContext(if (deal == 0) HomeKept.lane else Dispatchers.Default) {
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
                val g = HomeTop.grid(src, rnd).map { t ->
                    // a playlist: the four covers its own page shows (4y6)
                    if (!t.key.startsWith("pl:")) t else { val four = com.ipodemu.library.SearchLayout.listCovers(t.songs()); HomeTop.Tile(t.key, t.kind, t.title, t.sub, four.firstOrNull(), t.songs, four = four) }
                }
                // the cover of a tile with none of its own: its first song's (worked out here, off the main thread)
                g to g.associate { t -> t.key to (t.artKey ?: try { t.songs().firstNotNullOfOrNull { it.artKey } } catch (_: Exception) { null }) }
            } catch (e: Exception) { android.util.Log.w("FLACie", "Home picks failed", e); emptyList<HomeTop.Tile>() to emptyMap() }
        }
        HomeTopState.gridFor = stamp; HomeTopState.gridWho = HomeKept.who(app); HomeTopState.grid.value = g; HomeTopState.arts.value = arts
    }
    val grid by HomeTopState.grid
    if (grid.isEmpty() && HomeTopState.gridFor != 0) return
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
    if (grid.isEmpty()) { if (HomeTopState.gridFor == 0) PicksToCome(); return }
    // a new deal starts at its first tile (it kept its place by a tile of the deal before, and so began half a tile in)
    androidx.compose.runtime.key(grid) { SideRow(Modifier.fillMaxWidth(), contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {   // (8 dp, as Home's other rows: 4m6)
        items(grid.size, key = { grid[it].key }) { i -> val p = grid[i]; PickTile(p, arts[p.key], picked?.key == p.key) { picked = p; onPicked() } }
    } }
}

/** The row's place until the first picks are dealt: covers without a picture, as high as the real ones with a name of one line. */
@Composable
private fun PicksToCome() = Row(Modifier.fillMaxWidth().clip(androidx.compose.ui.graphics.RectangleShape).padding(start = 12.dp).wrapContentWidth(Alignment.Start, unbounded = true), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
    val wide = HomeTop.pickWidth(androidx.compose.ui.platform.LocalConfiguration.current.fontScale).dp
    repeat(4) { Column(Modifier.width(wide).clearAndSetSemantics { }) {
        Box(Modifier.fillMaxWidth().aspectRatio(1f).clip(RoundedCornerShape(12.dp)).background(Color.White.copy(alpha = .06f)))
        KitTxt(" ", KitStyle.SMALL, ipod = 13f, weight = FontWeight.SemiBold, modifier = Modifier.padding(top = 6.dp))
        KitTxt(" \n ", KitStyle.SMALL, ipod = 12f, maxLines = 2, modifier = Modifier.padding(top = 2.dp))
    } }
}

/** One of them: the cover, its name and what it is, whole, wrapped. */
@Composable
private fun PickTile(p: HomeTop.Tile, art: String?, on: Boolean, onClick: () -> Unit) {
    val sc = LocalScheme.current
    val shape = RoundedCornerShape(12.dp)
    Column(Modifier.lively().width(HomeTop.pickWidth(androidx.compose.ui.platform.LocalConfiguration.current.fontScale).dp).clickable(onClick = onClick)
        .semantics(mergeDescendants = true) { contentDescription = p.kind + ": " + p.title + if (p.sub.isNotBlank()) ", " + p.sub else ""; selected = on; role = Role.Button }) {
        ListCover(p.four, art, Modifier.fillMaxWidth().aspectRatio(1f).border(if (on) 3.dp else 1.dp, if (on) sc.accent else Color.White.copy(alpha = .14f), shape).clip(shape), corner = 12.dp)
        KitTxt(p.title, KitStyle.SMALL, ipod = 13f, weight = FontWeight.SemiBold, maxLines = 3, modifier = Modifier.padding(top = 6.dp))
        // what it is, right under its own name, as on the web (4m6)
        KitTxt(listOf(p.kind, p.sub).filter { it.isNotBlank() }.joinToString(" · "), KitStyle.SMALL, ipod = 12f, color = sc.onBgDim, maxLines = 3, modifier = Modifier.padding(top = 2.dp))
    }
}
