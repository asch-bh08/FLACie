package com.ipodemu.player

import androidx.compose.ui.layout.layout
import com.ipodemu.library.ListSteps
import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.ipodemu.App
import com.ipodemu.library.HomeShelf
import com.ipodemu.library.RadioStations
import com.ipodemu.library.Track
import com.ipodemu.library.UserPlaylist
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** What is picked at the top of Home, and the grid, kept while Home scrolls out of sight and back (as the web keeps them while the page is open). */
private object HomeTopState {
    val picked = mutableStateOf<HomeTop.Tile?>(null)
    val dial = mutableStateOf<HomeTop.Tile?>(null)
    val grid = mutableStateOf<List<HomeTop.Tile>>(emptyList())
    val arts = mutableStateOf<Map<String, String?>>(emptyMap())
    var gridFor = -1
    /** How many tiles sit side by side, from the width the grid's heading was given. */
    val cols = androidx.compose.runtime.mutableIntStateOf(2)
}

/** A song list worked out once, the first time it is asked for. */
private fun once(f: () -> List<Track>): () -> List<Track> { val l by lazy(f); return { l } }

/**
 * The phone Home's top (owner, 12 Dec, 0t: "…"): the dial with Playlists | Quick picks above it, the picked one in its centre, under it what it is with Play / Shuffle / Spin and its
 * songs, or with nothing picked the song playing and its queue. The web's Home.razor (Sel, MidView).
 */
@Composable
internal fun HomeTopDial(picks: List<InfinityItem>, lists: List<InfinityItem>, nav: PlayerNav, snap: PlayerSnap) {
    val app = LocalApp.current
    var picked by HomeTopState.picked
    var dialTile by HomeTopState.dial
    val lib = app.library
    val now = snap.track ?: app.userData.recents.firstOrNull()?.let { k -> lib.byPath()[k] ?: lib.resolve(k, app.userData.meta[k]) }
    // (with nothing playing and nothing picked, the dial's own one: it is in the centre already)
    val m = HomeTop.middle(picked, now, dialTile, null)
    val inPlayer = snap.track != null
    val arts by HomeTopState.arts
    // the centre shows the result: the dial's own pick, else the tile or the song playing
    val centre: InfinityItem? = when (m) {
        is HomeTop.Middle.Picked -> if (m.tile.fromDial) null else InfinityItem(m.tile.key, m.tile.artKey ?: arts[m.tile.key], m.tile.title, m.tile.sub,
            play = { playTile(app, m.tile) }, rows = m.tile.songs, open = {})
        is HomeTop.Middle.Now -> InfinityItem("now:" + m.track.path, m.track.artKey, m.track.title, m.track.artist,
            play = { if (inPlayer) app.player.toggle() else playFrom(app, m.track) }, rows = { emptyList() }, open = {})
        null -> null
    }
    // a song starting, or Home opened while one plays: it's the one in the middle (owner, 15 Dec: "…"); a swipe or a tap on the dial picks something else until the next song
    LaunchedEffect(snap.track?.path) { if (snap.track != null) picked = null }
    // the words, buttons and songs for what's in the middle
    val words: @Composable (InfinityItem, (() -> Unit)?, Boolean) -> Unit = { cur, spin, spinning ->
        when {
            m is HomeTop.Middle.Now -> NowView(m.track, nav, snap)
            m is HomeTop.Middle.Picked && !m.tile.fromDial -> PickedView(m.tile, nav, snap, null, false) { picked = null }
            // the dial's pick: the one in its centre, Spin with it
            else -> { val t = remember(cur.key) { tileOf(cur, lists) }; PickedView(t, nav, snap, spin, spinning) { picked = null } }
        }
    }
    // an unfolded phone or a tablet: the dial and the pick side by side, as the web's Home at that width (owner, 15 Dec: "…")
    val wide = androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp >= 600
    if (wide) {
        var held by remember { mutableStateOf<Triple<InfinityItem, (() -> Unit)?, Boolean>?>(null) }
        Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp), verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.weight(1f)) {
                InfinityPair(picks, lists, onMore = { t -> openTrackSheet(app, nav, t) }, onChosen = { art -> app.ui.homePickArt = art }, nav = nav,
                    listsFirst = true, centre = centre,
                    onPick = { i -> val t = tileOf(i, lists); dialTile = t; picked = t },
                    below = { cur, spin, spinning -> SideEffect { if (held?.first?.key != cur.key || held?.third != spinning) held = Triple(cur, spin, spinning) } })
            }
            // its rows know the column is half the screen (2e0: on an unfolded Fold a song name was drawn one letter wide)
            androidx.compose.foundation.layout.BoxWithConstraints(Modifier.weight(1f).padding(top = 24.dp)) {
                val w = maxWidth.value.toInt()
                androidx.compose.runtime.CompositionLocalProvider(LocalRowRoom provides w) {
                    Column { held?.let { (cur, spin, spinning) -> words(cur, spin, spinning) } }
                }
            }
        }
        return
    }
    InfinityPair(picks, lists, onMore = { t -> openTrackSheet(app, nav, t) }, onChosen = { art -> app.ui.homePickArt = art }, nav = nav,
        listsFirst = true, centre = centre,
        onPick = { i -> val t = tileOf(i, lists); dialTile = t; picked = t },
        below = { cur, spin, spinning ->
            // the name, buttons and list start a little up into the circle's foot (the Home mockup, owner 14 Dec: "saving space"), but clear of the
            // cover at the bottom of the ring: 64 dp put the name over it (owner, 15 Dec: "Clipping"); now 10 dp under the dial's count line
            val pull = with(androidx.compose.ui.platform.LocalDensity.current) { (-10).dp.roundToPx() }   // (12 dp up still met the dial's count line: emulator, 15 Dec)
            Column(Modifier.layout { m, c -> val pl = m.measure(c); layout(pl.width, (pl.height - pull).coerceAtLeast(0)) { pl.place(0, -pull) } }) {
                words(cur, spin, spinning)
            }
        })
}

private fun tileOf(i: InfinityItem, lists: List<InfinityItem>): HomeTop.Tile {
    val kind = if (lists.any { it.key == i.key }) "Playlist" else if (i.now) "Playing now" else "Quick pick"
    return HomeTop.Tile(i.key, kind, i.title, i.sub, i.artKey, i.rows, play = i.play, shuffle = i.shuffle, fromDial = true)
}

private fun playTile(app: App, tile: HomeTop.Tile) {
    tile.play?.let { it(); return }
    val l = tile.songs(); if (l.isEmpty()) return
    app.player.play(l, HomeTop.startIndex(tile, l), null, tile.title, from = "home")
}
private fun shuffleTile(app: App, tile: HomeTop.Tile) {
    tile.shuffle?.let { it(); return }
    val l = tile.songs(); if (l.isNotEmpty()) app.player.shuffleAll(l)
}
/** A song played last, not in the player any more: its album from it. */
private fun playFrom(app: App, t: Track) {
    val al = albumOf(app, t)
    app.player.play(al, al.indexOfFirst { it.path == t.path }.coerceAtLeast(0), null, t.album.ifBlank { t.title }, from = "home")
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

/** The picked one: its kind, name, Play / Shuffle / Spin, and its songs as the app's song rows, more on Show more (as the dial's list was). */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PickedView(tile: HomeTop.Tile, nav: PlayerNav, snap: PlayerSnap, spin: (() -> Unit)?, spinning: Boolean, backToNow: () -> Unit) {
    val app = LocalApp.current
    Head(tile.kind, tile.title, tile.sub)
    // one row of square buttons, each with its word under it (the Home mockup, owner 14 Dec)
    FlowRow(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterHorizontally),
        verticalArrangement = Arrangement.spacedBy(8.dp)) {
        SquareAction(Glyph.PLAY, "Play", primary = true) { playTile(app, tile) }
        SquareAction(Glyph.SHUFFLE, "Shuffle") { shuffleTile(app, tile) }
        if (spin != null) SquareAction(Glyph.STAR, if (spinning) "Spinning" else "Spin", onClick = spin)
        openOf(tile, nav)?.let { SquareAction(Glyph.CHEVRON, "See all", onClick = it) }
        if (snap.track != null) SquareAction(Glyph.WAVE, "Playing now", onClick = backToNow)
    }
    val all = remember(tile.key) { try { tile.songs() } catch (_: Exception) { emptyList() } }
    Songs(all, nav, snap, tile.key) { i -> app.player.play(all, i, null, tile.title, from = "home") }
}

/** Nothing picked: the song playing (or played last) with Play / Pause, and its queue under it (the web's NowView). */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun NowView(t: Track, nav: PlayerNav, snap: PlayerSnap) {
    val app = LocalApp.current
    val inPlayer = snap.track != null
    Head(if (snap.playing) "Playing now" else if (inPlayer) "Paused" else "Played last", t.title, t.artist + if (t.album.isNotBlank()) " · " + t.album else "")
    // one row of square buttons, each with its word under it (the Home mockup, owner 14 Dec)
    FlowRow(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterHorizontally),
        verticalArrangement = Arrangement.spacedBy(8.dp)) {
        SquareAction(if (snap.playing) Glyph.PAUSE else Glyph.PLAY, if (snap.playing) "Pause" else "Play", primary = true) { if (inPlayer) app.player.toggle() else playFrom(app, t) }
        if (inPlayer) SquareAction(Glyph.CHEVRON, "Open player") { nav.openFromCover("home") }
    }
    if (inPlayer) {
        val up = remember(snap.track?.path, snap.index, snap.shuffle, snap.repeat, snap.count, snap.rev) { app.player.upNext(40) }
        // a few, then Show more / Show even more / Show all (owner, 14 Dec: "…" for every list; kept on the
        // phone, 15 Dec: "no bro" to it filling and scrolling like the web's)
        // with Autoplay's own songs marked, and the ones it is still fetching under them, as the Up next page (1k1) and the web's Home
        val plan = rememberUpNextPlan(up, snap.count, snap.rev, snap.track?.path)
        if (up.isNotEmpty()) Stepped(up.size, "up", "Up next · ${up.size}") { i ->
            val (qi, u) = up[i]
            if (plan.dividerBefore == qi) AutoplayDivider()
            TrackRow(u, nav, snap, onPlay = { app.player.skipTo(qi) })
        }
        if (plan.pending.isNotEmpty() && up.size < 6) { if (plan.dividerAtEnd) AutoplayDivider(); plan.pending.forEach { PendingDrawerRow(it) } }
    } else {
        val al = remember(t.path) { albumOf(app, t) }
        if (al.size > 1) Songs(al, nav, snap, "last:" + t.path, head = "From " + t.album) { i -> app.player.play(al, i, null, t.album, from = "home") }
    }
}

@Composable
private fun Head(kind: String, title: String, sub: String) {
    val sc = LocalScheme.current
    Column(Modifier.fillMaxWidth().padding(start = 24.dp, end = 24.dp, top = 0.dp, bottom = 2.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        MonoLabel(kind, color = sc.accent, maxLines = 2)
        // whole names, wrapped, never cut (owner: no "...")
        SerifTitle(title, size = 24f, maxLines = 3, align = TextAlign.Center, italicWords = 0)
        if (sub.isNotBlank()) KitTxt(sub, KitStyle.SMALL, ipod = 12f, color = sc.onBgDim, maxLines = 2, align = TextAlign.Center)
    }
}

@Composable
private fun ListHead(text: String) {
    MonoLabel(text, Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 4.dp), maxLines = 2)
}

/** Its songs, the first few then more on Show more, doubling (owner, 8 Dec: "…"). */
@Composable
private fun Songs(all: List<Track>, nav: PlayerNav, snap: PlayerSnap, key: String, head: String? = null, play: (Int) -> Unit) {
    if (all.isEmpty()) return
    val sc = LocalScheme.current
    Stepped(all.size, key, head) { i -> TrackRow(all[i], nav, snap, onPlay = { play(i) }) }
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
 * The grid of random picks of every kind under the dial (owner, 12 Dec: "…"), two
 * columns on a phone, each labelled with its kind, the words under the cover, never on it ("…"). A tap makes it the pick in the middle; New picks deals again.
 *
 * The heading and each row of tiles are items of Home's list of their own (owner, 20 Dec, 3g0: Home's scrolling was laggy): as one item the whole
 * grid, a dozen covers and their words, was built in the one frame its first edge came into view.
 */
internal fun androidx.compose.foundation.lazy.LazyListScope.homePicks(shelves: List<HomeShelf>, moods: List<String>, artists: List<Pair<String, String?>>,
                                                                      playlists: List<UserPlaylist>, onPicked: () -> Unit) {
    item(key = HomePicks.KEY, contentType = HomePicks.KEY) { HomePicksHead(shelves, moods, artists, playlists) }
    val cols = HomeTopState.cols.intValue
    val rows = HomeTopState.grid.value.chunked(cols)
    items(rows.size, key = { HomePicks.rowKey(it) }, contentType = { "home-grid-row" }) { r -> HomePicksRow(rows[r], cols, r, onPicked) }
}

/** The grid's places in Home's list, for finding the dial above it again. Pure, unit-tested. */
internal object HomePicks {
    const val KEY = "home-grid"
    fun rowKey(row: Int) = "$KEY-$row"
    /** The dial's place in the list, worked out from any item of the grid that is on screen ([key] at [index]); null for another item. */
    fun dialIndex(key: Any, index: Int): Int? = when {
        key == KEY -> index - 1
        key is String && key.startsWith("$KEY-") -> key.removePrefix("$KEY-").toIntOrNull()?.let { index - it - 2 }
        else -> null
    }?.takeIf { it >= 0 }
}

/** The grid's heading with New picks; it deals the tiles too, when the library or the shelves have changed. */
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
    Row(Modifier.fillMaxWidth().layout { m, c ->
        // the tiles' room: the page less its 16 dp each side
        HomeTop.columns(c.maxWidth / density - 32f).let { if (it != HomeTopState.cols.intValue) HomeTopState.cols.intValue = it }
        val p = m.measure(c); layout(p.width, p.height) { p.place(0, 0) }
    }.padding(end = 16.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.weight(1f)) { SectionHeader("Random picks") }
        SmallButton("New picks", { deal++ })
    }
}

/** One row of the grid, 16 dp under the one before. */
@Composable
private fun HomePicksRow(row: List<HomeTop.Tile>, cols: Int, index: Int, onPicked: () -> Unit) {
    val arts by HomeTopState.arts
    var picked by HomeTopState.picked
    Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = if (index == 0) 0.dp else 16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        row.forEach { p -> PickTile(p, arts[p.key], picked?.key == p.key, Modifier.weight(1f)) { picked = p; onPicked() } }
        repeat(cols - row.size) { Spacer(Modifier.weight(1f)) }
    }
}

/** One tile: the cover, then under it its kind, its name and a line about it, wrapped, never cut. */
@Composable
private fun PickTile(p: HomeTop.Tile, art: String?, on: Boolean, modifier: Modifier, onClick: () -> Unit) {
    val sc = LocalScheme.current
    val shape = RoundedCornerShape(14.dp)
    Column(modifier.lively().clickable(onClick = onClick)
        .semantics { contentDescription = p.kind + ": " + p.title + if (p.sub.isNotBlank()) ", " + p.sub else ""; selected = on; role = Role.Button }) {
        ArtImage(art, Modifier.fillMaxWidth().aspectRatio(1f).border(if (on) 3.dp else 1.dp, if (on) sc.accent else Color.White.copy(alpha = .14f), shape).clip(shape),
            thumb = true, corner = 14.dp)
        MonoLabel(p.kind, Modifier.padding(top = 8.dp), color = sc.accent, maxLines = 2)
        KitTxt(p.title, KitStyle.BODY, ipod = 14f, weight = FontWeight.SemiBold, maxLines = 3, modifier = Modifier.padding(top = 2.dp))
        if (p.sub.isNotBlank()) KitTxt(p.sub, KitStyle.SMALL, ipod = 12f, color = sc.onBgDim, maxLines = 2)
    }
}
