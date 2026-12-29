package com.ipodemu.player

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.ipodemu.App
import com.ipodemu.library.Group
import com.ipodemu.library.Track
import com.ipodemu.library.UserPlaylist
import kotlin.math.max

/**
 * The Library's looks (4a3, 23 Dec, the pick between two mockups; the web's LibraryHome.razor): a real cover where the music is, Liked songs as a wide box of its own
 * covers, every row of boxes full, and the first playlist as high as the two rows of smaller ones beside it. Sizes in dp, pure Kotlin, tested in LibLookTest.
 */
object LibLook {
    /** How many boxes stand in each row: never one left alone beside a hole, the longer rows first. */
    fun rows(n: Int, most: Int): List<Int> {
        if (n <= 0) return emptyList()
        val r = (n + most - 1) / most
        return List(r) { n / r + if (it < n % r) 1 else 0 }
    }
    fun most(width: Float): Int = if (width >= 600f) 4 else 2

    const val GAP = 12f
    fun small(width: Float): Float = if (width >= 1000f) 124f else if (width >= 600f) 108f else 86f
    /** A small playlist with its two lines of words. */
    fun cell(small: Float, fontScale: Float): Float = small + 8f + 40f * fontScale.coerceAtLeast(1f)
    fun leadHeight(small: Float, fontScale: Float): Float = 2 * cell(small, fontScale) + GAP
    /** The first playlist's width: a phone shows a column and a half beside it; few playlists on a wide screen leave it their room, so the row ends where the page does. */
    fun leadWidth(width: Float, playlists: Int): Float {
        val s = small(width); val cols = playlists / 2   // (the other ones, two to a column)
        return max(if (width >= 600f) 2 * s + 60f else (width * .5f).coerceIn(160f, 204f), width - 32f - cols * (s + GAP))
    }

    /** One cover for each box, not one twice while there is another. */
    class Covers {
        private val used = HashSet<String>()
        fun next(from: Sequence<String?>): String? {
            var first: String? = null
            for (a in from.take(400)) { if (a == null) continue; if (used.add(a)) return a; if (first == null) first = a }
            return first
        }
    }
}

/** The covers on the Library's boxes. */
class LibPics(val liked: List<String>, val recent: String?, val new: String?, val mixes: String?, val artists: String?, val albums: String?, val songs: String?, val genres: String?) {
    companion object {
        // the last ones worked out: every opening of the Library went through all albums, artists and genres again before its first frame (4l1)
        @Volatile private var last: Pair<List<Any?>, LibPics>? = null
        /** [of], worked out again only when what the covers come from has changed. */
        fun kept(app: App, rev: Any): LibPics {
            val key = listOf(app, rev, app.userData.favorites.toList().takeLast(60), app.userData.recents.take(64), app.userData.downloads.size, app.library.byPath().size)
            last?.let { if (it.first == key) return it.second }
            return of(app).also { last = key to it }
        }
        fun of(app: App): LibPics {
            val lib = app.library; val ud = app.userData; val by = lib.byPath(); val c = LibLook.Covers()
            fun art(path: String): String? = (by[path] ?: lib.resolve(path, ud.meta[path]))?.artKey
            fun big(g: List<Group>) = g.asSequence().filter { it.artKey != null }.sortedByDescending { it.tracks.size }.take(24)
            val recents = ud.recents.toList()
            val liked = ud.favorites.toList().asReversed().asSequence().take(60).mapNotNull(::art).distinct().take(4).toList()
            val recent = c.next(recents.asSequence().take(30).map(::art))
            val new = c.next(ud.downloads.toList().asSequence().take(30).map { art(it.path) } + lib.songs().asReversed().asSequence().take(60).map { it.artKey })
            val mixes = c.next(recents.asSequence().drop(4).take(60).map(::art) + big(lib.artists()).drop(1).map { it.artKey })
            return LibPics(liked, recent, new, mixes, c.next(big(lib.artists()).map { it.artKey }), c.next(big(lib.albums()).map { it.artKey }),
                c.next(lib.songs().asSequence().map { it.artKey }), c.next(big(lib.genres()).flatMap { g -> g.tracks.asSequence().take(40).map { it.artKey } }))
        }
    }
}

private val onCover = Color(0xFFF6F1EA)
private val onCoverDim = Color(0xFFE9E2D8)
private val ink = Color(0xFF0B0D0E)

/** Liked songs: a wide box of its own covers under a shade, the heart and the name on it. */
@Composable
fun LikedBand(covers: List<String>, songs: Int, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val shape = RoundedCornerShape(Kit.rCard); val src = remember { MutableInteractionSource() }; val focused by src.collectIsFocusedAsState(); val sc = LocalScheme.current
    val says = com.ipodemu.library.offline.OfflineMath.songs(songs)
    Box(modifier.lively().fillMaxWidth().height((if (LocalDensity.current.fontScale > 1.2f) 140 else 124).dp).clip(shape).border(if (focused) 3.dp else 1.dp, if (focused) sc.accent else Kit.glassRim, shape)
        .semantics(mergeDescendants = true) { contentDescription = "Liked songs"; stateDescription = says; role = Role.Button }.clickable(src, androidx.compose.foundation.LocalIndication.current, onClick = onClick)) {
        Row(Modifier.fillMaxSize()) { for (a in covers) ArtImage(a, Modifier.weight(1f).fillMaxHeight(), thumb = covers.size > 2, corner = 0.dp) }
        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(.12f to Color.Transparent, .56f to ink.copy(alpha = .62f), 1f to ink.copy(alpha = .88f))))
        Row(Modifier.align(Alignment.BottomStart).padding(14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.size(40.dp).clip(RoundedCornerShape(12.dp)).background(sc.accent), contentAlignment = Alignment.Center) { GlyphIcon(Glyph.HEART_FILLED, Modifier.size(22.dp), Color(DesignColour.readableOn(sc.accent.toArgb()))) }
            Column { SerifTitle("Liked songs", size = 26f, color = onCover); KitTxt(says, KitStyle.SMALL, ipod = 13f, color = onCoverDim) }
        }
    }
}

/** Your playlists: the first one big with its name on it, the others small in two rows beside it, the whole swiped sideways. */
@Composable
fun LeadShelf(nav: PlayerNav, lists: List<UserPlaylist>, since: Long) {
    val fs = LocalDensity.current.fontScale
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val w = maxWidth.value; val shown = lists.take(13); val s = LibLook.small(w); val cell = LibLook.cell(s, fs); val narrow = w < 1000f
        Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        // a phone or an upright tablet: the first one across the page, the others under it
        if (narrow) LeadCard(nav, shown[0], Modifier.entranceRise(since, 6).padding(horizontal = 16.dp).fillMaxWidth(), next = w >= 600f)
        if (!narrow || shown.size > 1) SideRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(LibLook.GAP.dp)) {
            if (!narrow) item(key = "lead-${shown[0].id}") { LeadCard(nav, shown[0], Modifier.entranceRise(since, 6).size(LibLook.leadWidth(w, shown.size).dp, LibLook.leadHeight(s, fs).dp), next = LibLook.leadWidth(w, shown.size) >= 560f) }
            val pairs = shown.drop(1).chunked(2)
            items(pairs.size, key = { pairs[it][0].id }) { i ->
                Column(Modifier.entranceRise(since, 7 + i), verticalArrangement = Arrangement.spacedBy(LibLook.GAP.dp)) {
                    for (pl in pairs[i]) {
                        val four = rememberListCovers(pl); val art = four.firstOrNull()
                        PlaylistPress(nav, pl, art, four, Modifier.size(s.dp, cell.dp)) { cover, src ->
                            Column {
                                ListCover(four, art, Modifier.size(s.dp).then(cover).pressLift(src), corner = 14.dp, thumb = s < 100f)
                                KitTxt(pl.name, KitStyle.SMALL, ipod = 14f, modifier = Modifier.padding(top = 6.dp), weight = FontWeight.SemiBold)
                                KitTxt(songCount(pl.paths.size), KitStyle.SMALL, ipod = 12f, color = LocalScheme.current.onBgDim)
                            }
                        }
                    }
                }
            }
        }
        }
    }
}

/** The Library's first playlist (4n5, pick A; the web's LeadPlaylist): the cover of the song it starts with, whole and square, Play and Shuffle, and with room for
 *  them ([next]) the songs after it. With Shuffle on, the cover, the songs named here and what Play starts are one and the same order. */
@Composable
private fun LeadCard(nav: PlayerNav, pl: UserPlaylist, modifier: Modifier, next: Boolean) {
    val app = LocalApp.current; val sc = LocalScheme.current; val snap = rememberSnap(app.player, app.prefs)
    val mixed = LeadMix.seeds[pl.id]
    val songs = remember(pl.id, pl.paths.size, mixed, app.userData.rev, LocalLibRev.current) {
        val by = app.library.byPath()
        app.userData.visiblePaths(pl.id).mapNotNull { by[it] ?: app.library.resolve(it, app.userData.meta[it]) }.let { if (mixed == null) it else it.shuffled(kotlin.random.Random(mixed)) }
    }
    val first = songs.firstOrNull(); val four = rememberListCovers(pl); val key = pl.jfId ?: pl.id
    val mine = snap.track != null && app.player.contextName == pl.name && app.player.contextId == key; val on = mine && snap.playing
    val start: (Int) -> Unit = { i -> app.player.play(songs.drop(i) + songs.take(i), 0, false, pl.name, contextId = key) }
    PlaylistPress(nav, pl, first?.artKey ?: four.firstOrNull(), if (first == null) four else emptyList(), modifier) { cover, src ->
        Row(Modifier.fillMaxWidth().pressLift(src).clip(RoundedCornerShape(22.dp)).background(sc.onBg.copy(alpha = .07f)).padding(12.dp), horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) {
            BoxWithConstraints(Modifier.weight(if (next) .7f else .62f)) {
                val side = maxWidth
                if (first == null) ListCover(four, four.firstOrNull(), Modifier.size(side).then(cover), corner = 14.dp, thumb = false) else ArtImage(first.artKey, Modifier.size(side).then(cover), thumb = false, corner = 14.dp)
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                SerifTitle(pl.name, size = 24f, maxLines = 3)
                KitTxt(if (first == null) "Nothing in it yet" else "Starts with ${first.title}", KitStyle.SMALL, ipod = 13f, color = sc.onBgDim, maxLines = 2)
                Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    LeadButton(if (on) Glyph.PAUSE else Glyph.PLAY, (if (on) "Pause " else "Play ") + pl.name, true, first != null) { if (mine) app.player.toggle() else start(0) }
                    LeadButton(Glyph.SHUFFLE, "Shuffle ${pl.name}, ${if (mixed != null) "on" else "off"}", false, songs.size > 1, lit = mixed != null) { if (mixed != null) LeadMix.seeds.remove(pl.id) else LeadMix.seeds[pl.id] = kotlin.random.Random.nextInt() }
                }
            }
            if (next && songs.size > 1) Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                KitTxt("Next", KitStyle.SMALL, ipod = 12f, color = sc.onBgDim)
                for (i in 1..minOf(3, songs.lastIndex)) Row(Modifier.lively().fillMaxWidth().clip(RoundedCornerShape(12.dp)).clickable { start(i) }.padding(4.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                    ArtImage(songs[i].artKey, Modifier.size(44.dp), thumb = true, corner = 9.dp)
                    Column(Modifier.weight(1f)) { KitTxt(songs[i].title, KitStyle.SMALL, ipod = 14f, weight = FontWeight.SemiBold); KitTxt(songs[i].artist, KitStyle.SMALL, ipod = 12f, color = sc.onBgDim) }
                }
            }
        }
    }
}

/** The shuffled order of a playlist's card, kept while the app runs, so coming back to the page finds the same cover. */
private object LeadMix { val seeds = androidx.compose.runtime.mutableStateMapOf<String, Int>() }

@Composable
private fun LeadButton(glyph: Glyph, says: String, main: Boolean, can: Boolean, lit: Boolean = false, onClick: () -> Unit) {
    val sc = LocalScheme.current
    Box(Modifier.lively().size(48.dp).clip(RoundedCornerShape(15.dp)).background(if (main) sc.accent else if (lit) sc.accent.copy(alpha = .22f) else sc.onBg.copy(alpha = .1f))
        .semantics { contentDescription = says; role = Role.Button }.clickable(enabled = can, onClick = onClick), contentAlignment = Alignment.Center) {
        GlyphIcon(glyph, Modifier.size(if (main) 24.dp else 20.dp), if (main) Color(DesignColour.readableOn(sc.accent.toArgb())) else if (lit) sc.accent else sc.onBg.copy(alpha = if (can) 1f else .4f))
    }
}

/** A playlist's covers, the ones its own page shows and in its order: one playlist, one cover on every page (4n1). */
@Composable
internal fun rememberListCovers(pl: UserPlaylist): List<String> {
    val app = LocalApp.current
    return remember(pl.id, pl.paths.size, app.userData.rev, LocalLibRev.current) {
        val by = app.library.byPath()
        com.ipodemu.library.SearchLayout.listCovers(app.userData.visiblePaths(pl.id).asSequence().mapNotNull { by[it] ?: app.library.resolve(it, app.userData.meta[it]) })
    }
}

/** A playlist's picture on a card: its [four] covers as one square, else its [one]. */
@Composable
internal fun ListCover(four: List<String>, one: String?, modifier: Modifier, corner: androidx.compose.ui.unit.Dp, thumb: Boolean = true) {
    if (four.size != 4) ArtImage(one, modifier, thumb = thumb, corner = corner)
    else Column(modifier.clip(RoundedCornerShape(corner))) {
        for (r in 0..1) Row(Modifier.fillMaxWidth().weight(1f)) { for (k in 0..1) ArtImage(four[r * 2 + k], Modifier.weight(1f).fillMaxHeight(), thumb = true, corner = 0.dp) }
    }
}

@Composable
private fun PlaylistPress(nav: PlayerNav, pl: UserPlaylist, art: String?, four: List<String>, modifier: Modifier, content: @Composable (Modifier, Touches) -> Unit) {
    val src = remember { Touches() }; val focused = src.focused; val spot = rememberSpot()
    Box(modifier.border(if (focused) 3.dp else 0.dp, if (focused) LocalScheme.current.accent else Color.Transparent, RoundedCornerShape(18.dp))
        .semantics(mergeDescendants = true) { contentDescription = "${pl.name}, ${songCount(pl.paths.size)}"; role = Role.Button }
        .clickable(src, null) { CoverFlights.launch(art, spot, four); nav.push(Screen.Detail(DetailKind.USER, pl.id)) }) { content(Modifier.spot(spot).coverFlightEnd(art, home = true), src) }
}
